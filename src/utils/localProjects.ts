import {
  BoqRateConfig,
  DEFAULT_BOQ_RATES,
  DEFAULT_CLASSIFICATIONS,
  ParsedElementSpec,
  PlanSheet,
  ProjectRecord,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  CadDrawingData,
  cacheCadDrawing,
  getCachedCadDrawing,
} from './cadLoader';
import {
  cachePdfPageGeometry,
  getCachedPdfPageGeometry,
  PdfPageGeometry,
} from './pdfGridExtractor';
import {
  deleteProjectAssetsFromDb,
  loadProjectAssetsFromDb,
  makeSheetAssetKey,
  saveProjectAssetsToDb,
} from './projectAssetDb';

const STORAGE_KEY = 'feysel_cad_saved_projects_v1';

export interface LocalProjectSnapshot {
  project: ProjectRecord;
  sheets: PlanSheet[];
  activeSheetId: string | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  parsedElements: ParsedElementSpec[];
  rebarEntries: RebarEntry[];
  rates: BoqRateConfig;
}

export interface FeyselProjectBundle {
  format: 'feysel-cad-project';
  version: 2;
  exportedAt: string;
  snapshot: LocalProjectSnapshot;
  cadDrawings?: Record<string, CadDrawingData>;
  pdfGeometries?: Record<string, PdfPageGeometry>;
  etabsLibrary?: unknown;
  paymentMeta?: unknown;
  openTakeoffState?: unknown;
  cgbConfigs?: Record<string, unknown>;
  buildingLevels?: unknown;
  bimSettings?: unknown;
}

export interface LocalFileHandle {
  name: string;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

export interface ComputerSaveResult {
  saved: boolean;
  cancelled?: boolean;
  fileName: string;
  method: 'file-system-api' | 'download';
  handle?: LocalFileHandle | null;
}

export interface FeyselBundleExtras {
  etabsLibrary?: unknown;
  paymentMeta?: unknown;
  openTakeoffState?: unknown;
  buildingLevels?: unknown;
  bimSettings?: unknown;
}

function readAllSnapshots(): Record<string, LocalProjectSnapshot> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllSnapshots(map: Record<string, LocalProjectSnapshot>) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function listLocalProjects(): ProjectRecord[] {
  const all = readAllSnapshots();
  return Object.values(all)
    .map((s) => s.project)
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
}

export async function loadLocalProjectSnapshot(
  projectId: string
): Promise<LocalProjectSnapshot | null> {
  const all = readAllSnapshots();
  const snap = all[projectId];
  if (!snap) return null;

  const assetsMap = await loadProjectAssetsFromDb(projectId);
  const hydratedSheets: PlanSheet[] = (snap.sheets || []).map((sheet) => {
    const asset = assetsMap.get(makeSheetAssetKey(projectId, sheet.id));
    if (asset?.cadData) {
      cacheCadDrawing(sheet.id, { ...asset.cadData, sheetId: sheet.id });
    }
    if (asset?.pdfGeom) {
      cachePdfPageGeometry(sheet.id, asset.pdfGeom);
    }

    const resolvedImage =
      sheet.imageDataUrl && !sheet.imageDataUrl.startsWith('idb:')
        ? sheet.imageDataUrl
        : asset?.imageDataUrl || '';
    const resolvedThumb =
      sheet.thumbnailUrl && !sheet.thumbnailUrl.startsWith('idb:')
        ? sheet.thumbnailUrl
        : asset?.thumbnailUrl || resolvedImage;

    return {
      ...sheet,
      imageDataUrl: resolvedImage,
      thumbnailUrl: resolvedThumb,
    };
  });

  return {
    ...snap,
    sheets: hydratedSheets,
  };
}

export async function saveLocalProjectSnapshot(
  snapshot: LocalProjectSnapshot
): Promise<ProjectRecord> {
  const all = readAllSnapshots();
  const now = new Date().toISOString();
  const id = snapshot.project.id || `local-${Date.now()}`;
  const project: ProjectRecord = {
    id,
    name: snapshot.project.name || 'Untitled Project',
    created_at: snapshot.project.created_at || now,
    updated_at: now,
  };

  const savedToIdb = await saveProjectAssetsToDb(id, snapshot.sheets);

  const compactSheets: PlanSheet[] = savedToIdb
    ? snapshot.sheets.map((s) => ({
        ...s,
        imageDataUrl: `idb:${makeSheetAssetKey(id, s.id)}`,
        thumbnailUrl:
          s.thumbnailUrl && s.thumbnailUrl.length <= 28000
            ? s.thumbnailUrl
            : `idb:${makeSheetAssetKey(id, s.id)}`,
      }))
    : snapshot.sheets;

  all[id] = {
    ...snapshot,
    project,
    sheets: compactSheets,
  };
  writeAllSnapshots(all);
  return project;
}

export async function deleteLocalProject(projectId: string) {
  const all = readAllSnapshots();
  if (all[projectId]) {
    delete all[projectId];
    writeAllSnapshots(all);
  }
  await deleteProjectAssetsFromDb(projectId);
}

export function makeSafeProjectFileName(name: string, ext = 'feysel'): string {
  const safeName = (name || 'Feysel_CAD_Project')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${safeName || 'Feysel_CAD_Project'}.${ext}`;
}

export function buildFeyselProjectBundle(
  snapshot: LocalProjectSnapshot,
  extras?: FeyselBundleExtras
): FeyselProjectBundle {
  const cadDrawings: Record<string, CadDrawingData> = {};
  const pdfGeometries: Record<string, PdfPageGeometry> = {};

  for (const sheet of snapshot.sheets) {
    const cad = getCachedCadDrawing(sheet.id);
    if (cad) cadDrawings[sheet.id] = cad;
    const pdfGeom = getCachedPdfPageGeometry(sheet.id);
    if (pdfGeom) pdfGeometries[sheet.id] = pdfGeom;
  }

  const cgbConfigs: Record<string, unknown> = {};
  try {
    const keysToCheck = ['feysel-cgb-all', ...snapshot.sheets.map((s) => `feysel-cgb-${s.id}`)];
    for (const k of keysToCheck) {
      const raw = window.localStorage.getItem(k);
      if (raw) {
        cgbConfigs[k] = JSON.parse(raw);
      }
    }
  } catch {
    // ignore storage read error
  }

  return {
    format: 'feysel-cad-project',
    version: 2,
    exportedAt: new Date().toISOString(),
    snapshot,
    cadDrawings,
    pdfGeometries,
    etabsLibrary: extras?.etabsLibrary,
    paymentMeta: extras?.paymentMeta,
    openTakeoffState: extras?.openTakeoffState,
    buildingLevels: extras?.buildingLevels,
    bimSettings: extras?.bimSettings,
    cgbConfigs: Object.keys(cgbConfigs).length > 0 ? cgbConfigs : undefined,
  };
}

export function downloadFeyselProjectBundle(
  snapshot: LocalProjectSnapshot,
  extras?: FeyselBundleExtras
): string {
  const bundle = buildFeyselProjectBundle(snapshot, extras);
  const json = JSON.stringify(bundle);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileName = makeSafeProjectFileName(snapshot.project.name, 'feysel');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

/**
 * Save project directly to a file on the user's computer using the File System Access API
 * when available, falling back cleanly to a browser file download inside restricted iframes.
 */
export async function saveFeyselProjectToComputer(
  snapshot: LocalProjectSnapshot,
  options?: {
    extras?: FeyselBundleExtras;
    existingHandle?: LocalFileHandle | null;
    forceSaveAs?: boolean;
  }
): Promise<ComputerSaveResult> {
  const bundle = buildFeyselProjectBundle(snapshot, options?.extras);
  const json = JSON.stringify(bundle, null, 0);
  const suggestedName = makeSafeProjectFileName(snapshot.project.name, 'feysel');

  const win = window as unknown as {
    showSaveFilePicker?: (opts?: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<LocalFileHandle>;
  };

  let targetHandle: LocalFileHandle | null =
    !options?.forceSaveAs && options?.existingHandle ? options.existingHandle : null;

  try {
    if (!targetHandle && typeof win.showSaveFilePicker === 'function') {
      targetHandle = await win.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: 'FEYSEL CAD Project (.feysel)',
            accept: { 'application/json': ['.feysel', '.json'] },
          },
        ],
      });
    }

    if (targetHandle) {
      const writable = await targetHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return {
        saved: true,
        fileName: targetHandle.name || suggestedName,
        method: 'file-system-api',
        handle: targetHandle,
      };
    }
  } catch (err) {
    // User clicked Cancel inside the native Save dialog
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        saved: false,
        cancelled: true,
        fileName: suggestedName,
        method: 'file-system-api',
        handle: options?.existingHandle ?? null,
      };
    }
    // SecurityError / NotAllowedError inside iframes: fall through to standard download
  }

  const downloadedName = downloadFeyselProjectBundle(snapshot, options?.extras);
  return {
    saved: true,
    fileName: downloadedName,
    method: 'download',
    handle: null,
  };
}

export function parseFeyselProjectBundle(rawText: string): FeyselProjectBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid .feysel project file (malformed JSON).');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unrecognized project bundle structure.');
  }

  const obj = parsed as Partial<FeyselProjectBundle>;
  if (obj.format !== 'feysel-cad-project' || !obj.snapshot) {
    throw new Error('Selected JSON file is not a valid FEYSEL CAD (.feysel) project bundle.');
  }

  const snap = obj.snapshot;
  const normalized: LocalProjectSnapshot = {
    project: {
      id: snap.project?.id || `local-${Date.now()}`,
      name: snap.project?.name || 'Imported Project',
      created_at: snap.project?.created_at,
      updated_at: snap.project?.updated_at,
    },
    sheets: Array.isArray(snap.sheets) ? snap.sheets : [],
    activeSheetId: snap.activeSheetId ?? snap.sheets?.[0]?.id ?? null,
    classifications:
      Array.isArray(snap.classifications) && snap.classifications.length > 0
        ? snap.classifications
        : DEFAULT_CLASSIFICATIONS,
    items: Array.isArray(snap.items) ? snap.items : [],
    parsedElements: Array.isArray(snap.parsedElements) ? snap.parsedElements : [],
    rebarEntries: Array.isArray(snap.rebarEntries) ? snap.rebarEntries : [],
    rates: {
      ...DEFAULT_BOQ_RATES,
      ...(snap.rates || {}),
    },
  };

  if (obj.cadDrawings && typeof obj.cadDrawings === 'object') {
    for (const [sheetId, cadData] of Object.entries(obj.cadDrawings)) {
      if (cadData && Array.isArray(cadData.entities)) {
        cacheCadDrawing(sheetId, { ...cadData, sheetId });
      }
    }
  }
  if (obj.cgbConfigs && typeof obj.cgbConfigs === 'object') {
    try {
      for (const [k, val] of Object.entries(obj.cgbConfigs)) {
        if (k.startsWith('feysel-cgb-') && val && typeof val === 'object') {
          window.localStorage.setItem(k, JSON.stringify(val));
        }
      }
    } catch {
      // ignore storage write error
    }
  }
  if (obj.pdfGeometries && typeof obj.pdfGeometries === 'object') {
    for (const [sheetId, pdfGeom] of Object.entries(obj.pdfGeometries)) {
      if (pdfGeom && Array.isArray(pdfGeom.segments)) {
        cachePdfPageGeometry(sheetId, pdfGeom);
      }
    }
  }

  return {
    format: 'feysel-cad-project',
    version: 2,
    exportedAt: obj.exportedAt || new Date().toISOString(),
    snapshot: normalized,
    cadDrawings: obj.cadDrawings,
    pdfGeometries: obj.pdfGeometries,
    etabsLibrary: obj.etabsLibrary,
    paymentMeta: obj.paymentMeta,
    openTakeoffState: obj.openTakeoffState,
    buildingLevels: obj.buildingLevels,
    bimSettings: obj.bimSettings,
  };
}
