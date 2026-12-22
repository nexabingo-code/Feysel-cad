import { PlanSheet, Point } from '../types/takeoff';
import { CadDrawingData, CadNormalizedEntity, cacheCadDrawing } from './cadLoader';

export interface CadLayerInfo {
  name: string;
  color: string;
  count: number;
  hidden: boolean;
  locked: boolean;
}

export interface CadEntityMetrics {
  kind: CadNormalizedEntity['kind'];
  layer: string;
  color: string;
  center: Point;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  lengthM?: number;
  areaM2?: number;
  radiusM?: number;
  vertexCount?: number;
  closed?: boolean;
  text?: string;
}

export const CAD_QUICK_COLORS = [
  '#F8FAFC',
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#EAB308',
  '#22C55E',
  '#06B6D4',
  '#3B82F6',
  '#6366F1',
  '#A855F7',
  '#EC4899',
  '#94A3B8',
];

export function createBlankCadSheet(title = 'CAD Drawing 1'): {
  sheet: PlanSheet;
  cadData: CadDrawingData;
} {
  const id = `cad-blank-${Date.now()}`;
  const width = 2200;
  const height = 1500;
  const pixelsPerMeter = 60;

  const cadData: CadDrawingData = {
    sheetId: id,
    fileName: `${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.dxf`,
    format: 'DXF-ASCII',
    unitLabel: 'm',
    unitToMeters: 1,
    width,
    height,
    pixelsPerMeter,
    entities: [],
    layerColors: {
      '0': '#0F172A',
      'S-SLAB': '#4F46E5',
      'S-BEAM': '#0284C7',
      'S-GBEAM': '#0891B2',
      'S-COLS': '#DC2626',
      'S-FNDN': '#B45309',
      'S-SWALL': '#BE123C',
      'S-CORE': '#7E22CE',
      'S-STAIR': '#047857',
      'A-WALL': '#D97706',
      'S-GRID': '#64748B',
      'G-ANNO-TEXT': '#0F172A',
      'G-ANNO-DIM': '#0284C7',
    },
  };
  cacheCadDrawing(id, cadData);

  const sheet: PlanSheet = {
    id,
    fileName: cadData.fileName,
    pageNumber: 1,
    sheetCode: 'CAD-01',
    title,
    discipline: 'Structural',
    labelStatus: 'done',
    imageDataUrl: '',
    thumbnailUrl: '',
    width,
    height,
    pixelsPerMeter,
  };

  return { sheet, cadData };
}

export function ensureSheetCadData(sheet: PlanSheet): CadDrawingData {
  const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 60;
  return {
    sheetId: sheet.id,
    fileName: sheet.fileName || `${sheet.sheetCode || 'Sheet'}.dxf`,
    format: 'DXF-ASCII',
    unitLabel: 'm',
    unitToMeters: 1,
    width: sheet.width,
    height: sheet.height,
    pixelsPerMeter: ppm,
    entities: [],
    layerColors: {
      '0': '#0F172A',
      'S-SLAB': '#4F46E5',
      'S-BEAM': '#0284C7',
      'S-GBEAM': '#0891B2',
      'S-COLS': '#DC2626',
      'S-FNDN': '#B45309',
      'S-SWALL': '#BE123C',
      'S-CORE': '#7E22CE',
      'S-STAIR': '#047857',
      'A-WALL': '#D97706',
      'S-GRID': '#64748B',
      'G-ANNO-TEXT': '#0F172A',
      'G-ANNO-DIM': '#0284C7',
    },
  };
}

export function buildCadLayerList(
  cadData: CadDrawingData | null,
  hiddenLayers: Set<string>,
  lockedLayers: Set<string>,
  colorOverrides: Record<string, string>
): CadLayerInfo[] {
  if (!cadData) return [];
  const counts = new Map<string, number>();
  const colors = new Map<string, string>();

  for (const [name, col] of Object.entries(cadData.layerColors || {})) {
    if (!name.trim()) continue;
    counts.set(name, 0);
    colors.set(name, colorOverrides[name] || col || '#0F172A');
  }

  for (const ent of cadData.entities) {
    if (ent.kind === 'insert') continue;
    const layer = ent.layer || '0';
    counts.set(layer, (counts.get(layer) || 0) + 1);
    if (!colors.has(layer)) {
      colors.set(layer, colorOverrides[layer] || ent.color || '#0F172A');
    }
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({
      name,
      color: colorOverrides[name] || colors.get(name) || '#0F172A',
      count,
      hidden: hiddenLayers.has(name),
      locked: lockedLayers.has(name),
    }))
    .sort((a, b) => {
      if (a.name === '0') return -1;
      if (b.name === '0') return 1;
      return b.count - a.count || a.name.localeCompare(b.name);
    });
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function getCadEntityMetrics(
  ent: CadNormalizedEntity,
  pixelsPerMeter: number | null
): CadEntityMetrics | null {
  const ppm = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 1;

  if (ent.kind === 'polyline') {
    if (ent.points.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let lenPx = 0;

    for (let i = 0; i < ent.points.length; i++) {
      const p = ent.points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        lenPx += Math.hypot(p.x - ent.points[i - 1].x, p.y - ent.points[i - 1].y);
      }
    }
    if (ent.closed && ent.points.length >= 3) {
      const f = ent.points[0];
      const l = ent.points[ent.points.length - 1];
      lenPx += Math.hypot(f.x - l.x, f.y - l.y);
    }

    let areaM2: number | undefined;
    if (ent.closed && ent.points.length >= 3) {
      let sum = 0;
      for (let i = 0; i < ent.points.length; i++) {
        const a = ent.points[i];
        const b = ent.points[(i + 1) % ent.points.length];
        sum += a.x * b.y - b.x * a.y;
      }
      areaM2 = Math.abs(sum) / 2 / (ppm * ppm);
    }

    return {
      kind: 'polyline',
      layer: ent.layer,
      color: ent.color,
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
      bbox: { minX, minY, maxX, maxY },
      lengthM: pixelsPerMeter ? lenPx / ppm : undefined,
      areaM2: pixelsPerMeter ? areaM2 : undefined,
      vertexCount: ent.points.length,
      closed: ent.closed,
    };
  }

  if (ent.kind === 'circle') {
    const r = ent.radius;
    return {
      kind: 'circle',
      layer: ent.layer,
      color: ent.color,
      center: { ...ent.center },
      bbox: {
        minX: ent.center.x - r,
        minY: ent.center.y - r,
        maxX: ent.center.x + r,
        maxY: ent.center.y + r,
      },
      radiusM: pixelsPerMeter ? r / ppm : undefined,
      lengthM: pixelsPerMeter ? (2 * Math.PI * r) / ppm : undefined,
      areaM2: pixelsPerMeter ? (Math.PI * r * r) / (ppm * ppm) : undefined,
    };
  }

  if (ent.kind === 'text') {
    const approxW = Math.max(20, ent.heightPx * Math.max(2, ent.text.length * 0.58));
    const approxH = Math.max(12, ent.heightPx);
    return {
      kind: 'text',
      layer: ent.layer,
      color: ent.color,
      center: { x: ent.pos.x + approxW / 2, y: ent.pos.y - approxH / 2 },
      bbox: {
        minX: ent.pos.x,
        minY: ent.pos.y - approxH,
        maxX: ent.pos.x + approxW,
        maxY: ent.pos.y,
      },
      text: ent.text,
    };
  }

  return null;
}

export function hitTestCadEntity(
  cadData: CadDrawingData | null,
  pt: Point,
  tolerancePx: number,
  hiddenLayers: Set<string>,
  lockedLayers: Set<string>
): number | null {
  if (!cadData || cadData.entities.length === 0) return null;
  let bestIdx: number | null = null;
  let bestDist = tolerancePx;

  for (let i = cadData.entities.length - 1; i >= 0; i--) {
    const ent = cadData.entities[i];
    if (ent.kind === 'insert') continue;
    if (hiddenLayers.has(ent.layer) || lockedLayers.has(ent.layer)) continue;

    if (ent.kind === 'polyline') {
      const pts = ent.points;
      if (pts.length < 2) continue;
      const segs = ent.closed ? pts.length : pts.length - 1;
      for (let s = 0; s < segs; s++) {
        const a = pts[s];
        const b = pts[(s + 1) % pts.length];
        const d = distToSegment(pt.x, pt.y, a.x, a.y, b.x, b.y);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    } else if (ent.kind === 'circle') {
      const dc = Math.hypot(pt.x - ent.center.x, pt.y - ent.center.y);
      const d = Math.abs(dc - ent.radius);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    } else if (ent.kind === 'text') {
      const metrics = getCadEntityMetrics(ent, null);
      if (!metrics) continue;
      const { minX, minY, maxX, maxY } = metrics.bbox;
      const pad = Math.max(tolerancePx * 0.6, 4);
      if (pt.x >= minX - pad && pt.x <= maxX + pad && pt.y >= minY - pad && pt.y <= maxY + pad) {
        return i;
      }
    }
  }

  return bestIdx;
}

export function translateCadEntity(
  ent: CadNormalizedEntity,
  dx: number,
  dy: number
): CadNormalizedEntity {
  if (ent.kind === 'polyline') {
    return { ...ent, points: ent.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  }
  if (ent.kind === 'circle') {
    return { ...ent, center: { x: ent.center.x + dx, y: ent.center.y + dy } };
  }
  if (ent.kind === 'text') {
    return { ...ent, pos: { x: ent.pos.x + dx, y: ent.pos.y + dy } };
  }
  return {
    ...ent,
    center: { x: ent.center.x + dx, y: ent.center.y + dy },
    box: [ent.box[0] + dx, ent.box[1] + dy, ent.box[2] + dx, ent.box[3] + dy],
  };
}

export function rotateCadEntity(
  ent: CadNormalizedEntity,
  pivot: Point,
  angleDeg: number
): CadNormalizedEntity {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rot = (p: Point): Point => {
    const dx = p.x - pivot.x;
    const dy = p.y - pivot.y;
    return {
      x: pivot.x + dx * cos - dy * sin,
      y: pivot.y + dx * sin + dy * cos,
    };
  };

  if (ent.kind === 'polyline') {
    return { ...ent, points: ent.points.map(rot) };
  }
  if (ent.kind === 'circle') {
    return { ...ent, center: rot(ent.center) };
  }
  if (ent.kind === 'text') {
    return {
      ...ent,
      pos: rot(ent.pos),
      rotationDeg: ((ent.rotationDeg || 0) - angleDeg + 360) % 360,
    };
  }
  return ent;
}

export function scaleCadEntity(
  ent: CadNormalizedEntity,
  pivot: Point,
  factor: number
): CadNormalizedEntity {
  const f = Math.max(0.05, Math.min(20, factor));
  const sc = (p: Point): Point => ({
    x: pivot.x + (p.x - pivot.x) * f,
    y: pivot.y + (p.y - pivot.y) * f,
  });

  if (ent.kind === 'polyline') {
    return { ...ent, points: ent.points.map(sc) };
  }
  if (ent.kind === 'circle') {
    return { ...ent, center: sc(ent.center), radius: Math.max(0.5, ent.radius * f) };
  }
  if (ent.kind === 'text') {
    return { ...ent, pos: sc(ent.pos), heightPx: Math.max(4, ent.heightPx * f) };
  }
  return ent;
}

export function mirrorCadEntity(
  ent: CadNormalizedEntity,
  pivot: Point,
  axis: 'horizontal' | 'vertical'
): CadNormalizedEntity {
  const mir = (p: Point): Point =>
    axis === 'horizontal'
      ? { x: 2 * pivot.x - p.x, y: p.y }
      : { x: p.x, y: 2 * pivot.y - p.y };

  if (ent.kind === 'polyline') {
    return { ...ent, points: ent.points.map(mir) };
  }
  if (ent.kind === 'circle') {
    return { ...ent, center: mir(ent.center) };
  }
  if (ent.kind === 'text') {
    return { ...ent, pos: mir(ent.pos) };
  }
  return ent;
}

export function offsetCadEntity(
  ent: CadNormalizedEntity,
  offsetPx: number
): CadNormalizedEntity | null {
  if (ent.kind === 'circle') {
    const nr = ent.radius + offsetPx;
    if (nr <= 1) return null;
    return { ...ent, radius: nr };
  }
  if (ent.kind === 'polyline' && ent.points.length >= 2) {
    const pts = ent.points;
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[i > 0 ? i - 1 : ent.closed ? pts.length - 1 : 0];
      const curr = pts[i];
      const next = pts[i < pts.length - 1 ? i + 1 : ent.closed ? 0 : pts.length - 1];
      let nx = 0;
      let ny = 0;
      if (i > 0 || ent.closed) {
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const l = Math.hypot(dx, dy);
        if (l > 1e-4) {
          nx += -dy / l;
          ny += dx / l;
        }
      }
      if (i < pts.length - 1 || ent.closed) {
        const dx = next.x - curr.x;
        const dy = next.y - curr.y;
        const l = Math.hypot(dx, dy);
        if (l > 1e-4) {
          nx += -dy / l;
          ny += dx / l;
        }
      }
      const nl = Math.hypot(nx, ny);
      if (nl > 1e-4) {
        out.push({ x: curr.x + (nx / nl) * offsetPx, y: curr.y + (ny / nl) * offsetPx });
      } else {
        out.push({ x: curr.x + offsetPx, y: curr.y });
      }
    }
    return { ...ent, points: out };
  }
  return null;
}

export function explodePolylineEntity(ent: CadNormalizedEntity): CadNormalizedEntity[] {
  if (ent.kind !== 'polyline' || ent.points.length <= 2) return [ent];
  const segs: CadNormalizedEntity[] = [];
  const count = ent.closed ? ent.points.length : ent.points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = ent.points[i];
    const b = ent.points[(i + 1) % ent.points.length];
    segs.push({
      kind: 'polyline',
      layer: ent.layer,
      color: ent.color,
      dashed: ent.dashed,
      closed: false,
      points: [{ ...a }, { ...b }],
    });
  }
  return segs;
}

export function sampleThreePointArc(p1: Point, p2: Point, p3: Point, steps = 28): Point[] {
  const ax = p1.x;
  const ay = p1.y;
  const bx = p2.x;
  const by = p2.y;
  const cx = p3.x;
  const cy = p3.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-3) {
    return [p1, p2, p3];
  }
  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d;
  const r = Math.hypot(ax - ux, ay - uy);
  if (!Number.isFinite(r) || r <= 0.1 || r > 1e6) return [p1, p2, p3];

  const a1 = Math.atan2(ay - uy, ax - ux);
  const a2 = Math.atan2(by - uy, bx - ux);
  const a3 = Math.atan2(cy - uy, cx - ux);

  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const ccwSpan = (from: number, to: number) => norm(to - from);
  const goCCW = ccwSpan(a1, a2) < ccwSpan(a1, a3);
  const total = goCCW ? ccwSpan(a1, a3) : -ccwSpan(a3, a1);

  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const ang = a1 + (total * i) / steps;
    pts.push({ x: ux + r * Math.cos(ang), y: uy + r * Math.sin(ang) });
  }
  return pts;
}

export function transformTakeoffPoints(
  points: Point[],
  op:
    | { kind: 'move'; dx: number; dy: number }
    | { kind: 'rotate'; pivot: Point; angleDeg: number }
    | { kind: 'scale'; pivot: Point; factor: number }
    | { kind: 'mirror'; pivot: Point; axis: 'horizontal' | 'vertical' }
): Point[] {
  if (op.kind === 'move') {
    return points.map((p) => ({ x: p.x + op.dx, y: p.y + op.dy }));
  }
  if (op.kind === 'rotate') {
    const rad = (op.angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return points.map((p) => {
      const dx = p.x - op.pivot.x;
      const dy = p.y - op.pivot.y;
      return {
        x: op.pivot.x + dx * cos - dy * sin,
        y: op.pivot.y + dx * sin + dy * cos,
      };
    });
  }
  if (op.kind === 'scale') {
    const f = Math.max(0.05, Math.min(20, op.factor));
    return points.map((p) => ({
      x: op.pivot.x + (p.x - op.pivot.x) * f,
      y: op.pivot.y + (p.y - op.pivot.y) * f,
    }));
  }
  return points.map((p) =>
    op.axis === 'horizontal'
      ? { x: 2 * op.pivot.x - p.x, y: p.y }
      : { x: p.x, y: 2 * op.pivot.y - p.y }
  );
}
