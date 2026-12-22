import {
  BIM_LEVEL_COLORS,
  BimClashIssue,
  BimDiscipline,
  BimElementMetadata,
  BimPhase,
  BuildingLevel,
  ClashSeverity,
  componentTypeToDefaultPhase,
  componentTypeToDiscipline,
  componentTypeToIfcClass,
  componentTypeToOmniClass,
  IfcEntityClass,
} from '../types/bim';
import {
  isBeamComponentType,
  PlanSheet,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics } from './geometry';
import { resolveItemComponentType } from './rebarDetailing';

const IFC_GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/**
 * Deterministic 22-character IFC4 Base64 GlobalId derived from an element ID.
 */
export function generateIfcGlobalId(seed: string): string {
  const safe = seed || 'element';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < safe.length; i++) {
    const c = safe.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 31), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 17 + i), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c + 131 * (i + 1)), 0x27d4eb2f) >>> 0;
  }
  const bytes = new Uint32Array([h1, h2, h3, h4]);
  let out = '';
  for (let i = 0; i < 22; i++) {
    const word = bytes[i % 4];
    const shift = (i * 5) % 26;
    const idx = ((word >>> shift) ^ (i * 7)) & 63;
    out += IFC_GUID_CHARS[idx];
  }
  // Ensure IFC GUID starts with 0..3 as required by spec
  const first = String((h1 & 3));
  return first + out.slice(1);
}

/**
 * Resolves full BIM metadata for a TakeoffItem with smart defaults derived from its type.
 */
export function resolveItemBimMetadata(
  item: TakeoffItem,
  cls: TakeoffClassification | undefined,
  levels: BuildingLevel[]
): Required<
  Pick<
    BimElementMetadata,
    'ifcClass' | 'ifcGlobalId' | 'discipline' | 'lod' | 'phase' | 'levelId' | 'omniClass' | 'status'
  >
> &
  BimElementMetadata {
  const mType = resolveItemComponentType(item, cls);
  const existing = item.bim || {};
  const level =
    levels.find((l) => l.id === existing.levelId) ||
    levels.find((l) => l.sheetId === item.sheetId) ||
    levels[0];

  return {
    ...existing,
    ifcClass: existing.ifcClass || componentTypeToIfcClass(mType),
    ifcGlobalId: existing.ifcGlobalId || generateIfcGlobalId(item.id),
    discipline: existing.discipline || componentTypeToDiscipline(mType),
    lod: existing.lod || '300',
    phase: existing.phase || componentTypeToDefaultPhase(mType, item.label),
    levelId: level?.id || 'lvl-gf',
    omniClass: existing.omniClass || componentTypeToOmniClass(mType),
    status: existing.status || 'Design',
    fireRating: existing.fireRating || (mType === 'shear-wall' || mType === 'lift-core' ? 'REI 120' : mType === 'column' || isBeamComponentType(mType) ? 'REI 90' : ''),
    zone: existing.zone || '',
  };
}

/**
 * Synchronizes BuildingLevels with the project's sheets so every sheet is mapped cleanly
 * to a level, while preserving user-defined elevation/height/visibility edits.
 */
export function reconcileBuildingLevelsWithSheets(
  existingLevels: BuildingLevel[],
  sheets: PlanSheet[]
): BuildingLevel[] {
  const next: BuildingLevel[] = existingLevels.map((l) => ({ ...l }));

  // Clear stale sheetId pointers to deleted sheets
  const sheetIds = new Set(sheets.map((s) => s.id));
  for (const lvl of next) {
    if (lvl.sheetId && !sheetIds.has(lvl.sheetId)) {
      lvl.sheetId = undefined;
    }
  }

  // Ensure every sheet is linked to a level
  const assignedSheetIds = new Set(next.map((l) => l.sheetId).filter(Boolean));
  for (const sheet of sheets) {
    if (assignedSheetIds.has(sheet.id)) continue;

    // Try matching by name hint (foundation / ground / roof / level N)
    const low = `${sheet.title} ${sheet.sheetCode}`.toLowerCase();
    let matched: BuildingLevel | undefined;

    if (/(foundation|footing|substruct|plinth|basement)/.test(low)) {
      matched = next.find((l) => l.isFoundation && !l.sheetId);
    } else if (/(ground|gf|level\s*0|plan\s*0)/.test(low)) {
      matched = next.find((l) => Math.abs(l.elevationM) < 0.01 && !l.sheetId);
    } else if (/(first|1st|level\s*1|l1|typ)/.test(low)) {
      matched = next.find((l) => l.code === 'L1' && !l.sheetId);
    } else if (/(second|2nd|level\s*2|l2)/.test(low)) {
      matched = next.find((l) => l.code === 'L2' && !l.sheetId);
    } else if (/(roof|terrace)/.test(low)) {
      matched = next.find((l) => /roof|rf/i.test(`${l.name} ${l.code}`) && !l.sheetId);
    }

    if (matched) {
      matched.sheetId = sheet.id;
      assignedSheetIds.add(sheet.id);
      continue;
    }

    // Otherwise reuse first empty non-foundation level or append a new storey above highest
    const freeLvl = next.find((l) => !l.sheetId && !l.isFoundation);
    if (freeLvl) {
      freeLvl.sheetId = sheet.id;
      assignedSheetIds.add(sheet.id);
    } else {
      const sorted = [...next].sort((a, b) => a.elevationM - b.elevationM);
      const highest = sorted[sorted.length - 1];
      const nextElev = highest ? highest.elevationM + highest.storeyHeightM : 0;
      const lvlNum = next.filter((l) => !l.isFoundation).length;
      const newLevel: BuildingLevel = {
        id: `lvl-${sheet.id.slice(-8)}-${lvlNum}`,
        name: sheet.title || `Level ${lvlNum}`,
        code: lvlNum === 0 ? 'GF' : `L${lvlNum}`,
        elevationM: Number(nextElev.toFixed(2)),
        storeyHeightM: 3.2,
        visible: true,
        sheetId: sheet.id,
        color: BIM_LEVEL_COLORS[next.length % BIM_LEVEL_COLORS.length],
      };
      next.push(newLevel);
      assignedSheetIds.add(sheet.id);
    }
  }

  return next.sort((a, b) => a.elevationM - b.elevationM);
}

export function createDefaultBuildingLevels(sheets: PlanSheet[] = []): BuildingLevel[] {
  const defaults: BuildingLevel[] = [
    {
      id: 'lvl-fnd',
      name: 'Foundation Level',
      code: 'FND',
      elevationM: -1.5,
      storeyHeightM: 1.5,
      visible: true,
      isFoundation: true,
      color: '#B45309',
    },
    {
      id: 'lvl-gf',
      name: 'Ground Floor',
      code: 'GF',
      elevationM: 0.0,
      storeyHeightM: 3.2,
      visible: true,
      sheetId: sheets[0]?.id,
      color: '#2563EB',
    },
    {
      id: 'lvl-l1',
      name: 'First Floor',
      code: 'L1',
      elevationM: 3.2,
      storeyHeightM: 3.2,
      visible: true,
      sheetId: sheets[1]?.id,
      color: '#0891B2',
    },
    {
      id: 'lvl-rf',
      name: 'Roof Level',
      code: 'RF',
      elevationM: 6.4,
      storeyHeightM: 2.8,
      visible: true,
      sheetId: sheets[2]?.id,
      color: '#059669',
    },
  ];
  return reconcileBuildingLevelsWithSheets(defaults, sheets);
}

export interface BimScheduleRow {
  item: TakeoffItem;
  sheet: PlanSheet | undefined;
  level: BuildingLevel | undefined;
  componentType: StructuralComponentType;
  ifcClass: IfcEntityClass;
  ifcGlobalId: string;
  discipline: BimDiscipline;
  phase: BimPhase;
  lod: string;
  fireRating: string;
  zone: string;
  omniClass: string;
  volumeM3: number;
  areaM2: number;
  lengthM: number;
  formworkM2: number;
  timesing: number;
  dimensionsText: string;
}

export function buildBimScheduleRows(
  sheets: PlanSheet[],
  classifications: TakeoffClassification[],
  items: TakeoffItem[],
  levels: BuildingLevel[]
): BimScheduleRow[] {
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));
  const clsMap = new Map(classifications.map((c) => [c.id, c]));
  const levelMap = new Map(levels.map((l) => [l.id, l]));

  return items.map((item) => {
    const cls = clsMap.get(item.classificationId);
    const sheet = sheetMap.get(item.sheetId);
    const componentType = resolveItemComponentType(item, cls);
    const bim = resolveItemBimMetadata(item, cls, levels);
    const level = levelMap.get(bim.levelId);
    const metrics = computeItemMetrics(
      item,
      sheet?.pixelsPerMeter ?? null,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );
    const dims = item.dimensions || {};
    let dimensionsText = '-';
    if (componentType === 'column') {
      dimensionsText = `${dims.widthMm ?? 300}×${dims.thicknessMm ?? 300}×H${dims.depthMm ?? 3000}mm`;
    } else if (componentType === 'footing') {
      dimensionsText = `${dims.widthMm ?? 1500}×${dims.depthMm ?? 1500}×${dims.thicknessMm ?? 450}mm`;
    } else if (isBeamComponentType(componentType)) {
      dimensionsText = `${dims.widthMm ?? 250}×${dims.depthMm ?? 450}mm`;
    } else if (componentType === 'slab') {
      dimensionsText = `t=${dims.thicknessMm ?? 150}mm`;
    } else if (componentType === 'hcb-wall') {
      dimensionsText = `${dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20}cm · H=${(dims.memberDepthM ?? cls?.wallHeightMeters ?? 2.8).toFixed(2)}m`;
    } else if (componentType === 'door' || componentType === 'window') {
      const ow = dims.openingWidthM ? Math.round(dims.openingWidthM * 1000) : dims.widthMm ?? 900;
      const oh = dims.openingHeightM ? Math.round(dims.openingHeightM * 1000) : dims.depthMm ?? 2100;
      dimensionsText =
        componentType === 'window'
          ? `${ow}×${oh}mm (Sill ${(dims.sillHeightM ?? 0.9).toFixed(2)}m)`
          : `${ow}×${oh}mm @ FFL`;
    }

    return {
      item,
      sheet,
      level,
      componentType,
      ifcClass: bim.ifcClass,
      ifcGlobalId: bim.ifcGlobalId,
      discipline: bim.discipline,
      phase: bim.phase,
      lod: bim.lod,
      fireRating: bim.fireRating || '',
      zone: bim.zone || '',
      omniClass: bim.omniClass,
      volumeM3: metrics.volumeM3,
      areaM2:
        componentType === 'hcb-wall' || componentType === 'room-finish'
          ? metrics.wallAreaM2
          : componentType === 'door' || componentType === 'window'
          ? metrics.openingAreaM2
          : metrics.areaM2,
      lengthM: metrics.perimeterM,
      formworkM2: metrics.formworkM2,
      timesing: metrics.timesing,
      dimensionsText,
    };
  });
}

interface Box3D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function boxesOverlap(a: Box3D, b: Box3D, tol = 0.02): {
  overlap: boolean;
  dx: number;
  dy: number;
  dz: number;
  vol: number;
} {
  const dx = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const dy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const dz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  if (dx > tol && dy > tol && dz > tol) {
    return { overlap: true, dx, dy, dz, vol: dx * dy * dz };
  }
  return { overlap: false, dx: 0, dy: 0, dz: 0, vol: 0 };
}

function buildItemWorldBox(
  item: TakeoffItem,
  sheet: PlanSheet | undefined,
  cls: TakeoffClassification | undefined,
  levelElevM: number,
  storeyH: number
): Box3D | null {
  if (!sheet || !item.points || item.points.length === 0) return null;
  const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 50;
  const mType = resolveItemComponentType(item, cls);
  const dims = item.dimensions || {};
  const originX = sheet.width / 2;
  const originZ = sheet.height / 2;

  const wPts = item.points.map((p) => ({
    x: (p.x - originX) / ppm,
    z: (p.y - originZ) / ppm,
  }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of wPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  let padX = 0;
  let padZ = 0;
  let minY = levelElevM;
  let maxY = levelElevM + storeyH;

  if (mType === 'column') {
    padX = Math.max(0.1, (dims.widthMm ?? 300) / 2000);
    padZ = Math.max(0.1, (dims.thicknessMm ?? dims.widthMm ?? 300) / 2000);
    const h = dims.depthMm && dims.depthMm > 1000 ? dims.depthMm / 1000 : dims.memberDepthM ?? storeyH;
    minY = levelElevM;
    maxY = levelElevM + h;
  } else if (mType === 'footing') {
    padX = Math.max(0.2, (dims.widthMm ?? 1500) / 2000);
    padZ = Math.max(0.2, (dims.depthMm ?? 1500) / 2000);
    const t = dims.thicknessMm ? dims.thicknessMm / 1000 : dims.memberDepthM ?? 0.45;
    minY = levelElevM - t;
    maxY = levelElevM;
  } else if (isBeamComponentType(mType)) {
    const bw = Math.max(0.1, (dims.widthMm ?? 250) / 2000);
    const bd = Math.max(0.2, (dims.depthMm ?? 450) / 1000);
    padX = bw;
    padZ = bw;
    const isGb = mType === 'grade-beam';
    minY = isGb ? levelElevM - bd : levelElevM + storeyH - bd;
    maxY = isGb ? levelElevM : levelElevM + storeyH;
  } else if (mType === 'hcb-wall' || mType === 'shear-wall' || mType === 'lift-core') {
    const wt =
      mType === 'hcb-wall'
        ? (dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 200
        : (dims.thicknessMm ?? dims.widthMm ?? 200) / 2000;
    const wh = dims.memberDepthM ?? cls?.wallHeightMeters ?? storeyH;
    padX = wt;
    padZ = wt;
    minY = levelElevM;
    maxY = levelElevM + wh;
  } else if (mType === 'door' || mType === 'window') {
    const isDoor = mType === 'door';
    padX = isDoor ? 0.12 : 0.12;
    padZ = isDoor ? 0.12 : 0.12;
    const oh = dims.openingHeightM ?? (dims.depthMm ? dims.depthMm / 1000 : isDoor ? 2.1 : 1.2);
    const sill = isDoor ? 0 : dims.sillHeightM ?? 0.9;
    minY = levelElevM + sill;
    maxY = levelElevM + sill + oh;
  } else if (mType === 'plumbing' || mType === 'electrical') {
    padX = 0.25;
    padZ = 0.25;
    minY = levelElevM + (mType === 'electrical' ? 1.0 : 0.0);
    maxY = levelElevM + (mType === 'electrical' ? 2.1 : 1.2);
  } else if (mType === 'slab') {
    const t = dims.thicknessMm ? dims.thicknessMm / 1000 : dims.memberDepthM ?? 0.15;
    minY = levelElevM + storeyH - t;
    maxY = levelElevM + storeyH;
  } else {
    return null;
  }

  return {
    minX: minX - padX,
    maxX: maxX + padX,
    minY,
    maxY,
    minZ: minZ - padZ,
    maxZ: maxZ + padZ,
  };
}

/**
 * Runs real spatial BIM clash detection & model QA checks across all levels/sheets.
 */
export function runBimClashDetection(
  sheets: PlanSheet[],
  classifications: TakeoffClassification[],
  items: TakeoffItem[],
  levels: BuildingLevel[]
): BimClashIssue[] {
  const issues: BimClashIssue[] = [];
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));
  const clsMap = new Map(classifications.map((c) => [c.id, c]));
  const levelMap = new Map(levels.map((l) => [l.id, l]));
  let idx = 1;

  // 1. Model QA checks (uncalibrated sheets, missing marks)
  for (const sheet of sheets) {
    if (!sheet.pixelsPerMeter || sheet.pixelsPerMeter <= 0) {
      issues.push({
        id: `qa-cal-${sheet.id}`,
        code: `QA-${String(idx++).padStart(3, '0')}`,
        severity: 'warning',
        category: 'Model QA',
        title: `Uncalibrated Sheet: ${sheet.sheetCode || sheet.title}`,
        description:
          'This drawing sheet does not have a calibrated pixel-to-meter scale. 3D geometry and IFC quantities use a 50 px/m fallback.',
        recommendation: 'Run the Calibrate tool on a known dimension before issuing BIM/IFC schedules.',
        sheetId: sheet.id,
        itemIds: [],
      });
    }
  }

  // Group spatial boxes by sheet/level for geometric intersection checks
  interface SpatialEntry {
    item: TakeoffItem;
    type: StructuralComponentType;
    discipline: BimDiscipline;
    levelId: string;
    levelElevM: number;
    box: Box3D;
    mark: string;
  }

  const spatialEntries: SpatialEntry[] = [];
  for (const item of items) {
    const cls = clsMap.get(item.classificationId);
    const sheet = sheetMap.get(item.sheetId);
    const type = resolveItemComponentType(item, cls);
    const bim = resolveItemBimMetadata(item, cls, levels);
    const level = levelMap.get(bim.levelId);
    const elev = level?.elevationM ?? 0;
    const storeyH = level?.storeyHeightM ?? 3.2;

    if (!item.memberMark || !item.memberMark.trim()) {
      issues.push({
        id: `qa-mark-${item.id}`,
        code: `QA-${String(idx++).padStart(3, '0')}`,
        severity: 'info',
        category: 'Model QA',
        title: `Missing Member Mark on ${item.label}`,
        description: `Element "${item.label}" (${bim.ifcClass}) has no unique BIM/structural mark assigned.`,
        recommendation: 'Assign a clear mark (e.g., C1, GB1, S1, D1) in Properties for clean schedules & IFC tags.',
        levelId: bim.levelId,
        sheetId: item.sheetId,
        itemIds: [item.id],
      });
    }

    const box = buildItemWorldBox(item, sheet, cls, elev, storeyH);
    if (box) {
      spatialEntries.push({
        item,
        type,
        discipline: bim.discipline,
        levelId: bim.levelId,
        levelElevM: elev,
        box,
        mark: item.memberMark || item.label,
      });
    }
  }

  // Pairwise 3D spatial checks within overlapping vertical bands
  const wallsBySheet = new Map<string, SpatialEntry[]>();
  for (const e of spatialEntries) {
    if (e.type === 'hcb-wall' || e.type === 'shear-wall' || e.type === 'lift-core') {
      const list = wallsBySheet.get(e.item.sheetId) || [];
      list.push(e);
      wallsBySheet.set(e.item.sheetId, list);
    }
  }

  // Check openings have host walls
  for (const e of spatialEntries) {
    if (e.type !== 'door' && e.type !== 'window') continue;
    const hostCandidates = wallsBySheet.get(e.item.sheetId) || [];
    const hosted = hostCandidates.some((w) => {
      const expanded: Box3D = {
        minX: w.box.minX - 0.35,
        maxX: w.box.maxX + 0.35,
        minY: w.box.minY - 0.1,
        maxY: w.box.maxY + 0.1,
        minZ: w.box.minZ - 0.35,
        maxZ: w.box.maxZ + 0.35,
      };
      return boxesOverlap(e.box, expanded, 0.01).overlap;
    });
    if (!hosted && hostCandidates.length > 0) {
      issues.push({
        id: `host-${e.item.id}`,
        code: `CL-${String(idx++).padStart(3, '0')}`,
        severity: 'warning',
        category: 'Opening Host',
        title: `Un-hosted ${e.type === 'door' ? 'Door' : 'Window'}: ${e.mark}`,
        description: `${e.mark} is not connected to any wall segment on its sheet, so no masonry opening cut is generated.`,
        recommendation: 'Move or redraw the opening line directly along its host HCB wall or shear wall.',
        levelId: e.levelId,
        sheetId: e.item.sheetId,
        itemIds: [e.item.id],
        location: {
          xM: (e.box.minX + e.box.maxX) / 2,
          yM: (e.box.minY + e.box.maxY) / 2,
          zM: (e.box.minZ + e.box.maxZ) / 2,
        },
      });
    }
  }

  // Check pairwise hard clashes
  for (let i = 0; i < spatialEntries.length; i++) {
    const a = spatialEntries[i];
    for (let j = i + 1; j < spatialEntries.length; j++) {
      const b = spatialEntries[j];
      if (a.item.id === b.item.id) continue;
      // Skip unrelated levels with huge separation
      if (a.box.maxY <= b.box.minY + 0.02 || b.box.maxY <= a.box.minY + 0.02) continue;

      const pair = [a.type, b.type].sort().join('+');
      let check = false;
      let severity: ClashSeverity = 'hard';
      let category: BimClashIssue['category'] = 'STR × STR';
      let title = '';
      let rec = '';

      if (a.type === 'column' && b.type === 'column') {
        const res = boxesOverlap(a.box, b.box, 0.05);
        if (res.overlap && res.vol > 0.04) {
          check = true;
          severity = 'hard';
          category = 'STR × STR';
          title = `Overlapping Columns: ${a.mark} ↔ ${b.mark}`;
          rec = 'Remove duplicate column or adjust column centers to clear clash.';
        }
      } else if (a.type === 'footing' && b.type === 'footing') {
        const res = boxesOverlap(a.box, b.box, 0.04);
        if (res.overlap && res.vol > 0.05) {
          check = true;
          severity = 'warning';
          category = 'STR × STR';
          title = `Overlapping Footings: ${a.mark} ↔ ${b.mark}`;
          rec = 'Convert overlapping pad footings into a combined footing or adjust spacing.';
        }
      } else if (
        (a.discipline === 'MEP' && (b.type === 'column' || b.type === 'footing' || isBeamComponentType(b.type))) ||
        (b.discipline === 'MEP' && (a.type === 'column' || a.type === 'footing' || isBeamComponentType(a.type)))
      ) {
        const res = boxesOverlap(a.box, b.box, 0.02);
        if (res.overlap) {
          check = true;
          severity = 'hard';
          category = 'STR × MEP';
          title = `MEP / Structural Clash: ${a.mark} ↔ ${b.mark}`;
          rec = 'Reroute MEP riser/panel away from the primary RC structural member or coordinate a sleeve.';
        }
      } else if (
        ((a.type === 'door' || a.type === 'window') && b.type === 'column') ||
        ((b.type === 'door' || b.type === 'window') && a.type === 'column')
      ) {
        const res = boxesOverlap(a.box, b.box, 0.03);
        if (res.overlap) {
          check = true;
          severity = 'hard';
          category = 'STR × ARC';
          title = `Opening Cuts Column: ${a.mark} ↔ ${b.mark}`;
          rec = 'Shift door/window opening clear of the RC column face.';
        }
      } else if (
        ((a.type === 'door' || a.type === 'window') && isBeamComponentType(b.type) && b.type !== 'grade-beam') ||
        ((b.type === 'door' || b.type === 'window') && isBeamComponentType(a.type) && a.type !== 'grade-beam')
      ) {
        const res = boxesOverlap(a.box, b.box, 0.03);
        if (res.overlap) {
          check = true;
          severity = 'warning';
          category = 'STR × ARC';
          title = `Opening Head Meets Beam: ${a.mark} ↔ ${b.mark}`;
          rec = 'Lower opening head height or raise beam soffit so frame clears structural depth.';
        }
      } else if (
        (a.discipline === 'MEP' && (b.type === 'door' || b.type === 'window')) ||
        (b.discipline === 'MEP' && (a.type === 'door' || a.type === 'window'))
      ) {
        const res = boxesOverlap(a.box, b.box, 0.02);
        if (res.overlap) {
          check = true;
          severity = 'hard';
          category = 'ARC × MEP';
          title = `MEP Fixture Blocks Opening: ${a.mark} ↔ ${b.mark}`;
          rec = 'Relocate plumbing/electrical fixture away from door/window clear zone.';
        }
      }

      if (check) {
        const res = boxesOverlap(a.box, b.box, 0.01);
        issues.push({
          id: `clash-${a.item.id}-${b.item.id}`,
          code: `CL-${String(idx++).padStart(3, '0')}`,
          severity,
          category,
          title,
          description: `Detected ${res.vol.toFixed(3)} m³ geometric intersection (${pair.replace('+', ' vs ')}) at elevation ${a.levelElevM.toFixed(2)} m.`,
          recommendation: rec,
          levelId: a.levelId,
          sheetId: a.item.sheetId,
          itemIds: [a.item.id, b.item.id],
          location: {
            xM: (Math.max(a.box.minX, b.box.minX) + Math.min(a.box.maxX, b.box.maxX)) / 2,
            yM: (Math.max(a.box.minY, b.box.minY) + Math.min(a.box.maxY, b.box.maxY)) / 2,
            zM: (Math.max(a.box.minZ, b.box.minZ) + Math.min(a.box.maxZ, b.box.maxZ)) / 2,
          },
          overlapVolumeM3: res.vol,
        });
      }
    }
  }

  // Sort: hard clashes first, then warnings, then QA info
  const rank = { hard: 0, warning: 1, info: 2 };
  return issues.sort((x, y) => rank[x.severity] - rank[y.severity]);
}

/**
 * Exports the BIM Element Schedule as a clean CSV spreadsheet.
 */
export function exportBimScheduleCsv(projectName: string, rows: BimScheduleRow[]) {
  const headers = [
    'IFC Class',
    'GlobalId',
    'Level',
    'Elevation (m)',
    'Discipline',
    'Phase',
    'LOD',
    'Mark',
    'Label',
    'Dimensions',
    'Timesing',
    'Concrete Vol (m3)',
    'Area (m2)',
    'Length (m)',
    'Formwork (m2)',
    'Fire Rating',
    'OmniClass',
    'Zone',
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.ifcClass,
        r.ifcGlobalId,
        r.level?.name || 'Unassigned',
        (r.level?.elevationM ?? 0).toFixed(2),
        r.discipline,
        r.phase,
        `LOD ${r.lod}`,
        r.item.memberMark || '',
        r.item.label,
        r.dimensionsText,
        r.timesing,
        r.volumeM3.toFixed(3),
        r.areaM2.toFixed(2),
        r.lengthM.toFixed(2),
        r.formworkM2.toFixed(2),
        r.fireRating,
        r.omniClass,
        r.zone,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (projectName || 'Feysel_BIM').replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `${safeName}_BIM_Schedule.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
