import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  BoqDivision,
  BoqRateConfig,
  DEFAULT_BOQ_RATES,
  ParsedElementSpec,
  PlanSheet,
  ProjectRecord,
  RebarEntry,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { normalizedPointsToPixelPoints, pixelPointsToNormalized } from './geometry';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseUrl.startsWith('http') && supabaseAnonKey
);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey);
  }
  return client;
}

export const SUPABASE_SETUP_SQL = `-- 1. Projects Table
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Untitled Takeoff Project',
  boq_rates JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Sheets Table
CREATE TABLE IF NOT EXISTS public.sheets (
  id TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  sheet_number INTEGER NOT NULL DEFAULT 1,
  sheet_code TEXT NOT NULL DEFAULT 'A1.01',
  title TEXT NOT NULL,
  discipline TEXT DEFAULT 'Architectural',
  file_name TEXT NOT NULL,
  file_url TEXT,
  storage_path TEXT,
  width INTEGER NOT NULL DEFAULT 1600,
  height INTEGER NOT NULL DEFAULT 1120,
  pixels_per_meter DOUBLE PRECISION,
  calibration_data JSONB DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Takeoff Items Table
CREATE TABLE IF NOT EXISTS public.takeoff_items (
  id TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  sheet_id TEXT REFERENCES public.sheets(id) ON DELETE CASCADE,
  classification TEXT NOT NULL,
  boq_division TEXT NOT NULL,
  label TEXT NOT NULL,
  category TEXT,
  geometry_type TEXT NOT NULL,
  polygon_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  dimensions JSONB NOT NULL DEFAULT '{}'::jsonb,
  rebar_data JSONB DEFAULT NULL,
  box JSONB DEFAULT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Enable Row Level Security (adjust policies for production auth as needed)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.takeoff_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon full access projects" ON public.projects FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon full access sheets" ON public.sheets FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon full access takeoff_items" ON public.takeoff_items FOR ALL USING (true) WITH CHECK (true);

-- 5. Storage Bucket for Drawing PDFs & Images
INSERT INTO storage.buckets (id, name, public)
VALUES ('drawings', 'drawings', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Allow public read drawings" ON storage.objects FOR SELECT USING (bucket_id = 'drawings');
CREATE POLICY "Allow anon upload drawings" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'drawings');
CREATE POLICY "Allow anon update drawings" ON storage.objects FOR UPDATE USING (bucket_id = 'drawings');
CREATE POLICY "Allow anon delete drawings" ON storage.objects FOR DELETE USING (bucket_id = 'drawings');`;

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('projects')
    .select('id, name, created_at, updated_at')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function createRemoteProject(name: string): Promise<ProjectRecord> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');
  const { data, error } = await sb
    .from('projects')
    .insert({ name })
    .select('id, name, created_at, updated_at')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function uploadSheetDrawingToStorage(
  projectId: string,
  sheet: PlanSheet
): Promise<{ storagePath: string; storageUrl: string } | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  if (sheet.storageUrl) {
    return { storagePath: sheet.storagePath || '', storageUrl: sheet.storageUrl };
  }

  const blob = dataUrlToBlob(sheet.imageDataUrl);
  const path = `${projectId}/${sheet.id}.png`;
  const { error } = await sb.storage.from('drawings').upload(path, blob, {
    contentType: 'image/png',
    upsert: true,
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  const { data: pub } = sb.storage.from('drawings').getPublicUrl(path);
  return { storagePath: path, storageUrl: pub.publicUrl };
}

export async function saveProjectSnapshot(params: {
  projectId: string;
  projectName: string;
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  parsedElements?: ParsedElementSpec[];
  rates?: BoqRateConfig;
}): Promise<PlanSheet[]> {
  const sb = getSupabaseClient();
  if (!sb) return params.sheets;

  const {
    projectId,
    projectName,
    sheets,
    classifications,
    items,
    rebarEntries,
    parsedElements,
    rates,
  } = params;
  const clsMap = new Map(classifications.map((c) => [c.id, c]));

  // 1. Update project timestamp, name, and persisted metadata (rates, classifications, parsedElements)
  const { error: projErr } = await sb.from('projects').upsert({
    id: projectId,
    name: projectName,
    boq_rates: {
      rates: rates ?? DEFAULT_BOQ_RATES,
      classifications,
      parsedElements: parsedElements ?? [],
    },
    updated_at: new Date().toISOString(),
  });
  if (projErr) throw new Error(projErr.message);

  // 2. Upload any new sheet images to Storage 'drawings' bucket
  const updatedSheets: PlanSheet[] = [];
  for (const s of sheets) {
    let storagePath = s.storagePath;
    let storageUrl = s.storageUrl;
    if (!storageUrl) {
      const uploaded = await uploadSheetDrawingToStorage(projectId, s);
      if (uploaded) {
        storagePath = uploaded.storagePath;
        storageUrl = uploaded.storageUrl;
      }
    }
    updatedSheets.push({ ...s, storagePath, storageUrl });
  }

  // 3. Upsert sheets & remove deleted sheets
  const sheetIds = updatedSheets.map((s) => s.id);
  if (updatedSheets.length > 0) {
    const sheetRows = updatedSheets.map((s) => ({
      id: s.id,
      project_id: projectId,
      sheet_number: s.pageNumber,
      sheet_code: s.sheetCode,
      title: s.title,
      discipline: s.discipline,
      file_name: s.fileName,
      file_url: s.storageUrl || null,
      storage_path: s.storagePath || null,
      width: s.width,
      height: s.height,
      pixels_per_meter: s.pixelsPerMeter,
      calibration_data:
        s.calibrationPoints || s.structuralGrid
          ? {
              points: s.calibrationPoints || null,
              distanceMeters: s.calibrationDistanceMeters ?? null,
              structuralGrid: s.structuralGrid || null,
            }
          : null,
    }));
    const { error: sheetErr } = await sb.from('sheets').upsert(sheetRows);
    if (sheetErr) throw new Error(sheetErr.message);
  }

  // Clean up removed sheets
  const { data: existingSheets } = await sb
    .from('sheets')
    .select('id')
    .eq('project_id', projectId);
  const toDeleteSheetIds = (existingSheets || [])
    .map((r) => r.id as string)
    .filter((id) => !sheetIds.includes(id));
  if (toDeleteSheetIds.length > 0) {
    await sb.from('sheets').delete().in('id', toDeleteSheetIds);
  }

  // 4. Sync takeoff_items (both geometry items & rebar schedule items with rebar_data JSONB)
  const sheetMap = new Map(updatedSheets.map((s) => [s.id, s]));
  const itemRows = items.map((it) => {
    const sheet = sheetMap.get(it.sheetId);
    const cls = clsMap.get(it.classificationId);
    const normalizedPoly = sheet
      ? pixelPointsToNormalized(it.points, sheet.width, sheet.height)
      : it.points;

    return {
      id: it.id,
      project_id: projectId,
      sheet_id: it.sheetId,
      classification: it.classificationId,
      boq_division: it.boqDivision || cls?.boqDivision || 'Finishing',
      label: it.label,
      category: it.category || null,
      geometry_type: it.geometryType,
      polygon_points: normalizedPoly,
      dimensions: {
        ...(it.dimensions || {}),
        ...(it.componentType ? { _componentType: it.componentType } : {}),
        ...(it.memberMark ? { _memberMark: it.memberMark } : {}),
        ...(it.reinforcementSummary ? { _reinforcementSummary: it.reinforcementSummary } : {}),
        ...(it.linkedElementId ? { _linkedElementId: it.linkedElementId } : {}),
      },
      rebar_data: null,
      box: it.box || null,
      source: it.source,
    };
  });

  const rebarRows = rebarEntries.map((r) => ({
    id: r.id,
    project_id: projectId,
    sheet_id: r.sheetId && sheetMap.has(r.sheetId) ? r.sheetId : null,
    classification: 'cls-rebar',
    boq_division: 'Reinforcement Steel',
    label: `${r.member} (${r.barMark})`,
    category: 'Bar Bending Schedule',
    geometry_type: 'rebar',
    polygon_points: [],
    dimensions: {},
    rebar_data: r,
    box: null,
    source: 'manual',
  }));

  const allRows = [...itemRows, ...rebarRows];
  if (allRows.length > 0) {
    const { error: itemErr } = await sb.from('takeoff_items').upsert(allRows);
    if (itemErr) throw new Error(itemErr.message);
  }

  const allRowIds = allRows.map((r) => r.id);
  const { data: existingItems } = await sb
    .from('takeoff_items')
    .select('id')
    .eq('project_id', projectId);
  const toDeleteItemIds = (existingItems || [])
    .map((r) => r.id as string)
    .filter((id) => !allRowIds.includes(id));
  if (toDeleteItemIds.length > 0) {
    await sb.from('takeoff_items').delete().in('id', toDeleteItemIds);
  }

  return updatedSheets;
}

export async function loadProjectSnapshot(projectId: string): Promise<{
  project: ProjectRecord;
  sheets: PlanSheet[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  classifications?: TakeoffClassification[];
  parsedElements?: ParsedElementSpec[];
  rates?: BoqRateConfig;
}> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: project, error: projErr } = await sb
    .from('projects')
    .select('id, name, boq_rates, created_at, updated_at')
    .eq('id', projectId)
    .single();
  if (projErr) throw new Error(projErr.message);

  const meta = (project as { boq_rates?: unknown }).boq_rates as
    | {
        rates?: BoqRateConfig;
        classifications?: TakeoffClassification[];
        parsedElements?: ParsedElementSpec[];
        concreteRateEtb?: number;
      }
    | undefined;
  const restoredRates: BoqRateConfig | undefined = meta?.rates
    ? { ...DEFAULT_BOQ_RATES, ...meta.rates }
    : typeof meta?.concreteRateEtb === 'number'
    ? { ...DEFAULT_BOQ_RATES, ...(meta as Partial<BoqRateConfig>) }
    : undefined;
  const restoredClassifications = Array.isArray(meta?.classifications) && meta.classifications.length > 0
    ? meta.classifications
    : undefined;
  const restoredParsedElements = Array.isArray(meta?.parsedElements)
    ? meta.parsedElements
    : undefined;

  const { data: sheetRows, error: sheetErr } = await sb
    .from('sheets')
    .select('*')
    .eq('project_id', projectId)
    .order('sheet_number', { ascending: true });
  if (sheetErr) throw new Error(sheetErr.message);

  const sheets: PlanSheet[] = (sheetRows || []).map((row) => ({
    id: row.id,
    fileName: row.file_name,
    pageNumber: row.sheet_number,
    sheetCode: row.sheet_code || `P-${row.sheet_number}`,
    title: row.title,
    discipline: row.discipline || 'Architectural',
    labelStatus: 'done',
    imageDataUrl: row.file_url || '',
    thumbnailUrl: row.file_url || '',
    storagePath: row.storage_path || undefined,
    storageUrl: row.file_url || undefined,
    width: row.width || 1600,
    height: row.height || 1120,
    pixelsPerMeter: row.pixels_per_meter ?? null,
    calibrationPoints: row.calibration_data?.points || undefined,
    calibrationDistanceMeters: row.calibration_data?.distanceMeters ?? undefined,
    structuralGrid: row.calibration_data?.structuralGrid || undefined,
  }));

  const sheetMap = new Map(sheets.map((s) => [s.id, s]));

  const { data: itemRows, error: itemErr } = await sb
    .from('takeoff_items')
    .select('*')
    .eq('project_id', projectId);
  if (itemErr) throw new Error(itemErr.message);

  const items: TakeoffItem[] = [];
  const rebarEntries: RebarEntry[] = [];

  for (const row of itemRows || []) {
    if (row.geometry_type === 'rebar' && row.rebar_data) {
      rebarEntries.push(row.rebar_data as RebarEntry);
    } else {
      const sheet = sheetMap.get(row.sheet_id);
      const rawPts = Array.isArray(row.polygon_points) ? row.polygon_points : [];
      const pixelPts = sheet
        ? normalizedPointsToPixelPoints(rawPts, sheet.width, sheet.height)
        : rawPts;
      const rawDims = (row.dimensions || {}) as Record<string, unknown>;
      const {
        _componentType,
        _memberMark,
        _reinforcementSummary,
        _linkedElementId,
        ...cleanDims
      } = rawDims;
      items.push({
        id: row.id,
        sheetId: row.sheet_id,
        classificationId: row.classification,
        boqDivision: row.boq_division as BoqDivision,
        componentType:
          typeof _componentType === 'string'
            ? (_componentType as StructuralComponentType)
            : undefined,
        memberMark: typeof _memberMark === 'string' ? _memberMark : undefined,
        reinforcementSummary:
          typeof _reinforcementSummary === 'string' ? _reinforcementSummary : undefined,
        linkedElementId:
          typeof _linkedElementId === 'string' ? _linkedElementId : undefined,
        label: row.label,
        category: row.category || undefined,
        geometryType: row.geometry_type as 'polygon' | 'linear' | 'count',
        points: pixelPts,
        box: row.box || undefined,
        dimensions: cleanDims,
        source: row.source || 'manual',
      });
    }
  }

  return {
    project: {
      id: project.id,
      name: project.name,
      created_at: project.created_at,
      updated_at: project.updated_at,
    },
    sheets,
    items,
    rebarEntries,
    classifications: restoredClassifications,
    parsedElements: restoredParsedElements,
    rates: restoredRates,
  };
}
