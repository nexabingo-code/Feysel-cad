import DxfParser from 'dxf-parser';
import { DwgDatabase, Dwg_File_Type, LibreDwg } from '@mlightcad/libredwg-web';
import {
  COMPONENT_PRESETS,
  PlanSheet,
  Point,
  StructuralComponentType,
  StructuralGridConfig,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  buildGridConfigFromDetectedAxes,
  cachePdfPageGeometry,
  extractAxesFromPdfGeometry,
  PdfTextToken,
  PdfVectorSegment,
} from './pdfGridExtractor';
import { createCirclePolygonPoints } from './geometry';

export type CadFileFormat = 'DWG' | 'DXF-ASCII' | 'DXF-BINARY' | 'BIN-CAD';

export type CadNormalizedEntity =
  | {
      kind: 'polyline';
      layer: string;
      color: string;
      dashed: boolean;
      closed: boolean;
      points: Point[];
      blockName?: string;
    }
  | {
      kind: 'circle';
      layer: string;
      color: string;
      dashed: boolean;
      center: Point;
      radius: number;
      blockName?: string;
    }
  | {
      kind: 'text';
      layer: string;
      color: string;
      text: string;
      pos: Point;
      heightPx: number;
      rotationDeg: number;
      blockName?: string;
    }
  | {
      kind: 'insert';
      layer: string;
      color: string;
      blockName: string;
      center: Point;
      box: [number, number, number, number];
    };

export interface CadDrawingData {
  sheetId: string;
  fileName: string;
  format: CadFileFormat;
  unitLabel: string;
  unitToMeters: number;
  width: number;
  height: number;
  pixelsPerMeter: number;
  entities: CadNormalizedEntity[];
  layerColors: Record<string, string>;
  removedDuplicates?: number;
}

export interface CadLayerSummary {
  layer: string;
  color: string;
  totalEntities: number;
  openLinesCount: number;
  closedPolysCount: number;
  circlesCount: number;
  insertsCount: number;
  totalLengthM: number;
  totalAreaM2: number;
  suggestedComponent: StructuralComponentType;
}

export interface CadLayerEstimateMapping {
  layer: string;
  enabled: boolean;
  componentType: StructuralComponentType;
  importMode: 'auto' | 'linear' | 'polygon' | 'count';
}

const cadDrawingCache = new Map<string, CadDrawingData>();

export function cacheCadDrawing(sheetId: string, data: CadDrawingData) {
  cadDrawingCache.set(sheetId, data);
}

export function getCachedCadDrawing(sheetId: string): CadDrawingData | null {
  return cadDrawingCache.get(sheetId) || null;
}

export function transferCadDrawingCache(oldId: string, newId: string) {
  const existing = cadDrawingCache.get(oldId);
  if (existing) {
    cadDrawingCache.set(newId, { ...existing, sheetId: newId });
  }
}

export function isCadFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.dwg') || lower.endsWith('.dxf') || lower.endsWith('.bin');
}

// AutoCAD Color Index (1..255 -> 0xRRGGBB); 0=ByBlock, 7=Foreground(dark ink on light paper), 256=ByLayer
const ACI_RGB: number[] = [
  0x0f172a, 0xdc2626, 0xb45309, 0x15803d, 0x0e7490, 0x1d4ed8, 0xa21caf, 0x0f172a, 0x475569, 0x64748b,
  0xef4444, 0xf87171, 0xb91c1c, 0xdc2626, 0x991b1b, 0xb91c1c, 0x7f1d1d, 0x991b1b, 0x450a0a, 0x7f1d1d,
  0xf97316, 0xfb923c, 0xc2410c, 0xea580c, 0x9a3412, 0xc2410c, 0x7c2d12, 0x9a3412, 0x431407, 0x7c2d12,
  0xf59e0b, 0xfbbf24, 0xb45309, 0xd97706, 0x92400e, 0xb45309, 0x78350f, 0x92400e, 0x451a03, 0x78350f,
  0xeab308, 0xfacc15, 0xa16207, 0xca8a04, 0x854d0e, 0xa16207, 0x713f12, 0x854d0e, 0x422006, 0x713f12,
  0x84cc16, 0xa3e635, 0x4d7c0f, 0x65a30d, 0x3f6212, 0x4d7c0f, 0x365314, 0x3f6212, 0x1a2e05, 0x365314,
  0x22c55e, 0x4ade80, 0x15803d, 0x16a34a, 0x166534, 0x15803d, 0x14532d, 0x166534, 0x052e16, 0x14532d,
  0x10b981, 0x34d399, 0x047857, 0x059669, 0x065f46, 0x047857, 0x064e3b, 0x065f46, 0x022c22, 0x064e3b,
  0x14b8a6, 0x2dd4bf, 0x0f766e, 0x0d9488, 0x115e59, 0x0f766e, 0x134e4a, 0x115e59, 0x042f2e, 0x134e4a,
  0x06b6d4, 0x22d3ee, 0x0e7490, 0x0891b2, 0x155e75, 0x0e7490, 0x164e63, 0x155e75, 0x083344, 0x164e63,
  0x0ea5e9, 0x38bdf8, 0x0369a1, 0x0284c7, 0x075985, 0x0369a1, 0x0c4a6e, 0x075985, 0x082f49, 0x0c4a6e,
  0x3b82f6, 0x60a5fa, 0x1d4ed8, 0x2563eb, 0x1e40af, 0x1d4ed8, 0x1e3a8a, 0x1e40af, 0x172554, 0x1e3a8a,
  0x6366f1, 0x818cf8, 0x4338ca, 0x4f46e5, 0x3730a3, 0x4338ca, 0x312e81, 0x3730a3, 0x1e1b4b, 0x312e81,
  0x8b5cf6, 0xa78bfa, 0x6d28d9, 0x7c3aed, 0x5b21b6, 0x6d28d9, 0x4c1d95, 0x5b21b6, 0x2e1065, 0x4c1d95,
  0xa855f7, 0xc084fc, 0x7e22ce, 0x9333ea, 0x6b21a8, 0x7e22ce, 0x581c87, 0x6b21a8, 0x3b0764, 0x581c87,
  0xd946ef, 0xe879f9, 0xa21caf, 0xc026d3, 0x86198f, 0xa21caf, 0x701a75, 0x86198f, 0x4a044e, 0x701a75,
  0xec4899, 0xf472b6, 0xbe185d, 0xdb2777, 0x9d174d, 0xbe185d, 0x831843, 0x9d174d, 0x500724, 0x831843,
  0xf43f5e, 0xfb7185, 0xbe123c, 0xe11d48, 0x9f1239, 0xbe123c, 0x881337, 0x9f1239, 0x4c0519, 0x881337,
];

function toHexColor(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) | (cr << 16) | (cg << 8) | cb).toString(16).slice(1)}`;
}

function ensureLightSheetContrast(r: number, g: number, b: number): string {
  // White or near-white CAD ink maps cleanly to deep slate ink on white sheets
  if (r > 205 && g > 205 && b > 205) {
    return '#0F172A';
  }
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum > 148) {
    const factor = 135 / lum;
    return toHexColor(r * factor, g * factor, b * factor);
  }
  return toHexColor(r, g, b);
}

export function adaptCadColorForDarkMode(hexColor: string): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (!m) return '#F1F5F9';
  const val = parseInt(m[1], 16);
  const r = (val >> 16) & 255;
  const g = (val >> 8) & 255;
  const b = val & 255;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  // Dark neutral ink -> crisp AutoCAD white
  if (lum < 60 && maxC - minC < 32) {
    return '#F1F5F9';
  }
  if (lum < 168) {
    const boost = Math.min(2.6, 175 / Math.max(24, lum));
    return toHexColor(r * boost, g * boost, b * boost);
  }
  return hexColor;
}

function intColorToContrastCss(rgbInt: number | undefined | null): string {
  if (rgbInt == null || !Number.isFinite(rgbInt)) return '#0F172A';
  const r = (rgbInt >> 16) & 255;
  const g = (rgbInt >> 8) & 255;
  const b = rgbInt & 255;
  return ensureLightSheetContrast(r, g, b);
}

function aciToCssColor(colorIndex: number | undefined | null, trueColor?: number | null): string {
  if (trueColor != null && Number.isFinite(trueColor) && trueColor > 0) {
    return intColorToContrastCss(trueColor);
  }
  if (colorIndex == null || !Number.isFinite(colorIndex)) return '#0F172A';
  const idx = Math.abs(Math.round(colorIndex));
  if (idx === 0 || idx === 7 || idx >= 255) return '#0F172A';
  const rawRgb =
    idx < ACI_RGB.length
      ? ACI_RGB[idx]
      : ACI_RGB[((idx - 10) % (ACI_RGB.length - 10)) + 10];
  return ensureLightSheetContrast((rawRgb >> 16) & 255, (rawRgb >> 8) & 255, rawRgb & 255);
}

let libreDwgPromise: Promise<LibreDwg> | null = null;

async function getLibreDwg(): Promise<LibreDwg> {
  if (!libreDwgPromise) {
    libreDwgPromise = LibreDwg.create('/wasm').catch((err) => {
      libreDwgPromise = null;
      throw err;
    });
  }
  return libreDwgPromise;
}

interface RawPoint {
  x: number;
  y: number;
  bulge?: number;
}

type RawPrimitive =
  | {
      kind: 'polyline';
      layer: string;
      color: string;
      dashed: boolean;
      closed: boolean;
      points: Point[];
      blockName?: string;
    }
  | {
      kind: 'circle';
      layer: string;
      color: string;
      dashed: boolean;
      center: Point;
      radius: number;
      blockName?: string;
    }
  | {
      kind: 'text';
      layer: string;
      color: string;
      text: string;
      pos: Point;
      height: number;
      rotationDeg: number;
      blockName?: string;
    }
  | {
      kind: 'insert';
      layer: string;
      color: string;
      blockName: string;
      center: Point;
      radiusHint: number;
    };

function cleanCadText(raw: string): string {
  return String(raw || '')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\P/g, ' ')
    .replace(/\\[LOlo]/g, '')
    .replace(/\\[Ff][^;\\]*?(?:\|[^;\\]*)*;/g, '')
    .replace(/\\[KkCcHhWwTtAa][^;\\]*;?/g, '')
    .replace(/\\[a-zA-Z]+;?/g, '')
    .replace(/%%(d|p|c|%)/gi, '')
    .replace(/\\\\/g, '\\')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function interpolateBulgePoints(vertices: RawPoint[], closed: boolean): Point[] {
  if (vertices.length === 0) return [];
  const out: Point[] = [];
  const segCount = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < segCount; i++) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % vertices.length];
    out.push({ x: p1.x, y: p1.y });
    const bulge = p1.bulge || 0;
    if (Math.abs(bulge) > 1e-4) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const chord = Math.hypot(dx, dy);
      if (chord > 1e-6) {
        const theta = 4 * Math.atan(Math.abs(bulge));
        const r = chord / (2 * Math.sin(theta / 2));
        const sagitta = (Math.abs(bulge) * chord) / 2;
        const h = r - sagitta;
        const sign = bulge >= 0 ? 1 : -1;
        const nx = (-dy / chord) * sign;
        const ny = (dx / chord) * sign;
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const cx = midX + nx * h;
        const cy = midY + ny * h;
        const a1 = Math.atan2(p1.y - cy, p1.x - cx);
        let delta = theta * sign;
        const steps = Math.max(4, Math.min(24, Math.ceil((theta * 180) / Math.PI / 10)));
        for (let s = 1; s < steps; s++) {
          const ang = a1 + (delta * s) / steps;
          out.push({
            x: cx + r * Math.cos(ang),
            y: cy + r * Math.sin(ang),
          });
        }
      }
    }
  }
  if (!closed && vertices.length > 0) {
    const last = vertices[vertices.length - 1];
    out.push({ x: last.x, y: last.y });
  }
  return out;
}

function sampleArcPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad: number,
  startAngle: number,
  endAngle: number
): Point[] {
  let sa = startAngle;
  let ea = endAngle;
  while (ea <= sa) ea += Math.PI * 2;
  const span = Math.min(Math.PI * 2, ea - sa);
  const steps = Math.max(8, Math.min(48, Math.ceil((span / (Math.PI * 2)) * 36)));
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = sa + (span * i) / steps;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }
  return pts;
}

function sampleBSplinePoints(
  controlPoints: Point[],
  degree = 3,
  knots?: number[],
  weights?: number[]
): Point[] {
  if (controlPoints.length < 2) return controlPoints;
  if (!knots || knots.length < controlPoints.length + degree + 1) {
    return controlPoints;
  }
  const n = controlPoints.length - 1;
  const d = Math.max(1, Math.min(degree, n));
  const uMin = knots[d];
  const uMax = knots[n + 1];
  if (!Number.isFinite(uMin) || !Number.isFinite(uMax) || uMax <= uMin) {
    return controlPoints;
  }
  const samples = Math.min(84, Math.max(16, controlPoints.length * 6));
  const out: Point[] = [];

  const basis = (i: number, k: number, u: number): number => {
    if (k === 0) {
      return (u >= knots[i] && u < knots[i + 1]) || (u === uMax && knots[i + 1] === uMax) ? 1 : 0;
    }
    const d1 = knots[i + k] - knots[i];
    const d2 = knots[i + k + 1] - knots[i + 1];
    const a = d1 > 1e-9 ? ((u - knots[i]) / d1) * basis(i, k - 1, u) : 0;
    const b = d2 > 1e-9 ? ((knots[i + k + 1] - u) / d2) * basis(i + 1, k - 1, u) : 0;
    return a + b;
  };

  for (let s = 0; s <= samples; s++) {
    const u = uMin + ((uMax - uMin) * s) / samples;
    let x = 0;
    let y = 0;
    let wSum = 0;
    for (let i = 0; i <= n; i++) {
      const b = basis(i, d, u) * (weights && Number.isFinite(weights[i]) ? weights[i] : 1);
      if (b > 0) {
        x += controlPoints[i].x * b;
        y += controlPoints[i].y * b;
        wSum += b;
      }
    }
    if (wSum > 1e-9) {
      out.push({ x: x / wSum, y: y / wSum });
    }
  }
  return out.length >= 2 ? out : controlPoints;
}

interface Matrix2D {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

const IDENTITY_MATRIX: Matrix2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
const FLIP_X_MATRIX: Matrix2D = { a: -1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

function mulMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
    ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
  };
}

function applyMatrix(m: Matrix2D, pt: Point): Point {
  return {
    x: m.a * pt.x + m.c * pt.y + m.tx,
    y: m.b * pt.x + m.d * pt.y + m.ty,
  };
}

function hasNegativeZExtrusion(ent: Record<string, unknown>): boolean {
  const ezDirect = ent.extrusionDirectionZ;
  if (typeof ezDirect === 'number' && ezDirect < -0.5) return true;
  const ed = ent.extrusionDirection as { z?: number } | undefined;
  if (ed && typeof ed.z === 'number' && ed.z < -0.5) return true;
  return false;
}

function withOcsFlip(mat: Matrix2D, ent: Record<string, unknown>): Matrix2D {
  return hasNegativeZExtrusion(ent) ? mulMatrix(mat, FLIP_X_MATRIX) : mat;
}

function makeInsertMatrix(
  insX: number,
  insY: number,
  sx: number,
  sy: number,
  rotRad: number,
  baseX = 0,
  baseY = 0
): Matrix2D {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const tIns: Matrix2D = {
    a: cos * sx,
    b: sin * sx,
    c: -sin * sy,
    d: cos * sy,
    tx: insX,
    ty: insY,
  };
  if (baseX === 0 && baseY === 0) return tIns;
  return mulMatrix(tIns, { a: 1, b: 0, c: 0, d: 1, tx: -baseX, ty: -baseY });
}

function resolveInsUnitsToMeters(insUnits: number | undefined, span: number): {
  unitToMeters: number;
  unitLabel: string;
} {
  switch (insUnits) {
    case 1:
      return { unitToMeters: 0.0254, unitLabel: 'in' };
    case 2:
      return { unitToMeters: 0.3048, unitLabel: 'ft' };
    case 4:
      return { unitToMeters: 0.001, unitLabel: 'mm' };
    case 5:
      return { unitToMeters: 0.01, unitLabel: 'cm' };
    case 6:
      return { unitToMeters: 1.0, unitLabel: 'm' };
    default: {
      // Heuristic when $INSUNITS is 0 (Unitless) or omitted
      if (span > 2500) return { unitToMeters: 0.001, unitLabel: 'mm (auto)' };
      if (span > 250) return { unitToMeters: 0.01, unitLabel: 'cm (auto)' };
      return { unitToMeters: 1.0, unitLabel: 'm (auto)' };
    }
  }
}

function isDashedLtype(lineType?: string): boolean {
  if (!lineType) return false;
  return /dash|center|hidden|phantom|grid|axis|dot/i.test(lineType);
}

interface ParsedCadIntermediate {
  format: CadFileFormat;
  insUnits?: number;
  primitives: RawPrimitive[];
  layerColors: Record<string, string>;
}

function parseDxfAsciiToIntermediate(text: string): ParsedCadIntermediate {
  const parser = new DxfParser();
  const dxf = parser.parseSync(text);
  if (!dxf) {
    throw new Error('Could not parse DXF content.');
  }

  const layerColors: Record<string, string> = {};
  const layerFrozen = new Set<string>();
  const layerRecords = dxf.tables?.layer?.layers || {};
  for (const [name, layerObj] of Object.entries(layerRecords)) {
    const l = layerObj as { colorIndex?: number; color?: number; visible?: boolean; frozen?: boolean };
    if (l.frozen || l.visible === false) {
      layerFrozen.add(name);
    }
    layerColors[name] = aciToCssColor(l.colorIndex, l.color);
  }

  const blockMap = new Map<string, { entities: unknown[]; basePoint: Point }>();
  if (dxf.blocks) {
    for (const [bName, blk] of Object.entries(dxf.blocks)) {
      const b = blk as { entities?: unknown[]; position?: { x?: number; y?: number } };
      blockMap.set(bName, {
        entities: Array.isArray(b.entities) ? b.entities : [],
        basePoint: { x: Number(b.position?.x || 0), y: Number(b.position?.y || 0) },
      });
    }
  }

  const primitives: RawPrimitive[] = [];

  const resolveColor = (ent: Record<string, unknown>, layer: string, parentColor: string): string => {
    const ci = typeof ent.colorIndex === 'number' ? ent.colorIndex : undefined;
    const tc = typeof ent.color === 'number' ? ent.color : undefined;
    if (ci === 0) return parentColor;
    if (ci === 256 || ci == null) {
      if (tc != null && tc > 0) return intColorToContrastCss(tc);
      return layerColors[layer] || '#0F172A';
    }
    return aciToCssColor(ci, tc);
  };

  const emitEntity = (
    rawEnt: unknown,
    mat: Matrix2D,
    parentLayer: string | null,
    parentColor: string,
    depth: number,
    blockTag?: string
  ) => {
    if (!rawEnt || typeof rawEnt !== 'object') return;
    const ent = rawEnt as Record<string, unknown>;
    if (ent.inPaperSpace === true || ent.isInPaperSpace === true || ent.visible === false) return;
    const type = String(ent.type || '').toUpperCase();
    if (type === 'VIEWPORT' || type === 'RAY' || type === 'XLINE') return;
    const rawLayer = typeof ent.layer === 'string' && ent.layer.trim() ? ent.layer.trim() : parentLayer || '0';
    const layer = rawLayer === '0' && parentLayer ? parentLayer : rawLayer;
    if (layerFrozen.has(layer)) return;
    const color = resolveColor(ent, layer, parentColor);
    const dashed = isDashedLtype(typeof ent.lineType === 'string' ? ent.lineType : undefined);

    if (type === 'LINE') {
      const verts = ent.vertices as Array<{ x: number; y: number }> | undefined;
      if (Array.isArray(verts) && verts.length >= 2) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: false,
          points: [applyMatrix(mat, verts[0]), applyMatrix(mat, verts[1])],
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
      const verts = ent.vertices as Array<{ x: number; y: number; bulge?: number }> | undefined;
      if (!Array.isArray(verts) || verts.length < 2) return;
      const ocsMat = withOcsFlip(mat, ent);
      const closed = Boolean(ent.shape);
      const pts = interpolateBulgePoints(verts, closed).map((p) => applyMatrix(ocsMat, p));
      if (pts.length >= 2) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed,
          points: pts,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'LEADER') {
      const verts = ent.vertices as Array<{ x: number; y: number }> | undefined;
      if (Array.isArray(verts) && verts.length >= 2) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: false,
          points: verts.map((p) => applyMatrix(mat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'CIRCLE') {
      const center = ent.center as { x: number; y: number } | undefined;
      const radius = Number(ent.radius || 0);
      if (center && radius > 0) {
        const ocsMat = withOcsFlip(mat, ent);
        const scaleApprox = (Math.hypot(ocsMat.a, ocsMat.b) + Math.hypot(ocsMat.c, ocsMat.d)) / 2;
        primitives.push({
          kind: 'circle',
          layer,
          color,
          dashed,
          center: applyMatrix(ocsMat, center),
          radius: radius * scaleApprox,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'ARC') {
      const center = ent.center as { x: number; y: number } | undefined;
      const radius = Number(ent.radius || 0);
      if (center && radius > 0) {
        const ocsMat = withOcsFlip(mat, ent);
        // dxf-parser already converts ARC angles to radians
        const sa = Number(ent.startAngle || 0);
        const ea = Number(ent.endAngle || Math.PI * 2);
        const pts = sampleArcPoints(center.x, center.y, radius, radius, 0, sa, ea).map((p) =>
          applyMatrix(ocsMat, p)
        );
        if (pts.length >= 2) {
          primitives.push({
            kind: 'polyline',
            layer,
            color,
            dashed,
            closed: false,
            points: pts,
            blockName: blockTag,
          });
        }
      }
      return;
    }

    if (type === 'ELLIPSE') {
      const center = ent.center as { x: number; y: number } | undefined;
      const maj = ent.majorAxisEndPoint as { x: number; y: number } | undefined;
      const axisRatio = Number(ent.axisRatio || 1);
      if (center && maj) {
        const ocsMat = withOcsFlip(mat, ent);
        const rx = Math.hypot(maj.x, maj.y);
        const ry = rx * axisRatio;
        const rot = Math.atan2(maj.y, maj.x);
        const sa = Number(ent.startAngle ?? 0);
        const ea = Number(ent.endAngle ?? Math.PI * 2);
        const closed = Math.abs(ea - sa - Math.PI * 2) < 1e-4 || Math.abs(ea - sa) < 1e-4;
        const pts = sampleArcPoints(center.x, center.y, rx, ry, rot, sa, ea).map((p) =>
          applyMatrix(ocsMat, p)
        );
        if (pts.length >= 2) {
          primitives.push({
            kind: 'polyline',
            layer,
            color,
            dashed,
            closed,
            points: pts,
            blockName: blockTag,
          });
        }
      }
      return;
    }

    if (type === 'SPLINE') {
      const ctrl = (ent.controlPoints as Array<{ x: number; y: number }> | undefined) || [];
      const fit = (ent.fitPoints as Array<{ x: number; y: number }> | undefined) || [];
      const basePts = ctrl.length >= 2 ? ctrl : fit;
      if (basePts.length >= 2) {
        const knots = Array.isArray(ent.knotValues) ? (ent.knotValues as number[]) : undefined;
        const weights = Array.isArray(ent.weights) ? (ent.weights as number[]) : undefined;
        const degree = Number(ent.degreeOfSplineCurve || 3);
        const sampled =
          ctrl.length >= 2 ? sampleBSplinePoints(ctrl, degree, knots, weights) : basePts;
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: Boolean(ent.closed),
          points: sampled.map((p) => applyMatrix(mat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'SOLID' || type === '3DFACE') {
      const ptsRaw = ent.points as Array<{ x: number; y: number }> | undefined;
      if (Array.isArray(ptsRaw) && ptsRaw.length >= 3) {
        const ocsMat = type === 'SOLID' ? withOcsFlip(mat, ent) : mat;
        const ordered =
          type === 'SOLID' && ptsRaw.length >= 4
            ? [ptsRaw[0], ptsRaw[1], ptsRaw[3], ptsRaw[2]]
            : ptsRaw;
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: true,
          points: ordered.map((p) => applyMatrix(ocsMat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'TEXT' || type === 'MTEXT' || type === 'ATTDEF' || type === 'ATTRIB') {
      if (type === 'ATTDEF' && depth > 0) return;
      const rawTxt = cleanCadText(String(ent.text || ''));
      const sp = ent.startPoint as { x: number; y: number } | undefined;
      const ep = ent.endPoint as { x: number; y: number } | undefined;
      const posFallback = ent.position as { x: number; y: number } | undefined;
      const halign = Number(ent.halign || 0);
      const valign = Number(ent.valign || 0);
      const spAtOrigin = !sp || (Math.abs(sp.x) < 1e-6 && Math.abs(sp.y) < 1e-6);
      const pt =
        (halign !== 0 || valign !== 0 || spAtOrigin) && ep && (Math.abs(ep.x) > 1e-6 || Math.abs(ep.y) > 1e-6)
          ? ep
          : sp || posFallback || ep;
      if (rawTxt && pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        const ocsMat = withOcsFlip(mat, ent);
        const h = Number(ent.textHeight || ent.height || 2.5);
        const scaleApprox = (Math.hypot(ocsMat.a, ocsMat.b) + Math.hypot(ocsMat.c, ocsMat.d)) / 2;
        const dirVec = ent.directionVector as { x?: number; y?: number } | undefined;
        let rotDeg = Number(ent.rotation || 0);
        if (type === 'MTEXT') {
          if (dirVec && (dirVec.x || dirVec.y)) {
            rotDeg = (Math.atan2(Number(dirVec.y || 0), Number(dirVec.x || 0)) * 180) / Math.PI;
          } else if (Math.abs(rotDeg) <= Math.PI * 2 + 0.01) {
            rotDeg = (rotDeg * 180) / Math.PI;
          }
        }
        primitives.push({
          kind: 'text',
          layer,
          color,
          text: rawTxt,
          pos: applyMatrix(ocsMat, pt),
          height: h * scaleApprox,
          rotationDeg: rotDeg,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'DIMENSION') {
      const bName = typeof ent.name === 'string' ? ent.name : '';
      const blk = bName ? blockMap.get(bName) : undefined;
      if (blk && depth < 4) {
        for (const sub of blk.entities) {
          emitEntity(sub, mat, layer, color, depth + 1, blockTag);
        }
      }
      return;
    }

    if (type === 'INSERT') {
      const bName = typeof ent.name === 'string' ? ent.name : '';
      const upperName = bName.toUpperCase();
      if (upperName.startsWith('*MODEL_SPACE') || upperName.startsWith('*PAPER_SPACE')) return;
      const blk = bName ? blockMap.get(bName) : undefined;
      const pos = (ent.position as { x: number; y: number } | undefined) || { x: 0, y: 0 };
      const sx = Number(ent.xScale ?? 1) || 1;
      const sy = Number(ent.yScale ?? 1) || 1;
      const rotRad = (Number(ent.rotation || 0) * Math.PI) / 180; // dxf-parser rotation is in degrees
      const cols = Math.max(1, Math.min(20, Number(ent.columnCount || 1)));
      const rows = Math.max(1, Math.min(20, Number(ent.rowCount || 1)));
      const colSp = Number(ent.columnSpacing || 0);
      const rowSp = Number(ent.rowSpacing || 0);
      const ocsMat = withOcsFlip(mat, ent);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const insX = pos.x + c * colSp;
          const insY = pos.y + r * rowSp;
          const center = applyMatrix(ocsMat, { x: insX, y: insY });
          if (depth === 0 && bName && !bName.startsWith('*') && ent.position) {
            primitives.push({
              kind: 'insert',
              layer,
              color,
              blockName: bName,
              center,
              radiusHint: Math.max(Math.abs(sx), Math.abs(sy)),
            });
          }
          if (blk && depth < 4) {
            const subMat = mulMatrix(
              ocsMat,
              makeInsertMatrix(insX, insY, sx, sy, rotRad, blk.basePoint.x, blk.basePoint.y)
            );
            for (const sub of blk.entities) {
              emitEntity(sub, subMat, layer, color, depth + 1, bName);
            }
          }
        }
      }
    }
  };

  const entities = Array.isArray(dxf.entities) ? dxf.entities : [];
  for (const ent of entities) {
    emitEntity(ent, IDENTITY_MATRIX, null, '#0F172A', 0);
  }

  const insUnitsRaw = dxf.header?.$INSUNITS;
  const insUnits = typeof insUnitsRaw === 'number' ? insUnitsRaw : undefined;

  return {
    format: 'DXF-ASCII',
    insUnits,
    primitives,
    layerColors,
  };
}

function parseDwgDatabaseToIntermediate(
  db: DwgDatabase,
  format: CadFileFormat
): ParsedCadIntermediate {
  const layerColors: Record<string, string> = {};
  const layerHidden = new Set<string>();
  const layers = db.tables?.LAYER?.entries || [];
  for (const l of layers) {
    if (l.frozen || l.off) {
      layerHidden.add(l.name);
    }
    layerColors[l.name] = aciToCssColor(l.colorIndex, l.color);
  }

  const blockMap = new Map<string, { entities: unknown[]; basePoint: Point }>();
  const blocks = db.tables?.BLOCK_RECORD?.entries || [];
  for (const blk of blocks) {
    blockMap.set(blk.name, {
      entities: Array.isArray(blk.entities) ? blk.entities : [],
      basePoint: {
        x: Number(blk.basePoint?.x || 0),
        y: Number(blk.basePoint?.y || 0),
      },
    });
  }

  const primitives: RawPrimitive[] = [];

  const resolveColor = (ent: Record<string, unknown>, layer: string, parentColor: string): string => {
    const ci = typeof ent.colorIndex === 'number' ? ent.colorIndex : undefined;
    const tc = typeof ent.color === 'number' ? ent.color : undefined;
    if (ci === 0) return parentColor;
    if (ci === 256 || ci == null) {
      if (tc != null && tc > 0) return intColorToContrastCss(tc);
      return layerColors[layer] || '#0F172A';
    }
    return aciToCssColor(ci, tc);
  };

  const emitEntity = (
    rawEnt: unknown,
    mat: Matrix2D,
    parentLayer: string | null,
    parentColor: string,
    depth: number,
    blockTag?: string
  ) => {
    if (!rawEnt || typeof rawEnt !== 'object') return;
    const ent = rawEnt as Record<string, unknown>;
    if (ent.isVisible === false || ent.inPaperSpace === true || ent.isInPaperSpace === true) return;
    const type = String(ent.type || '').toUpperCase();
    if (type === 'VIEWPORT' || type === 'RAY' || type === 'XLINE') return;
    const rawLayer = typeof ent.layer === 'string' && ent.layer.trim() ? ent.layer.trim() : parentLayer || '0';
    const layer = rawLayer === '0' && parentLayer ? parentLayer : rawLayer;
    if (layerHidden.has(layer)) return;
    const color = resolveColor(ent, layer, parentColor);
    const dashed = isDashedLtype(typeof ent.lineType === 'string' ? ent.lineType : undefined);

    if (type === 'LINE') {
      const sp = ent.startPoint as { x: number; y: number } | undefined;
      const ep = ent.endPoint as { x: number; y: number } | undefined;
      if (sp && ep) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: false,
          points: [applyMatrix(mat, sp), applyMatrix(mat, ep)],
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'LWPOLYLINE' || type === 'POLYLINE' || type === 'POLYLINE2D' || type === 'POLYLINE3D') {
      const verts = ent.vertices as Array<{ x: number; y: number; bulge?: number }> | undefined;
      if (!Array.isArray(verts) || verts.length < 2) return;
      const ocsMat = type === 'POLYLINE3D' ? mat : withOcsFlip(mat, ent);
      const flag = Number(ent.flag || 0);
      const closed =
        type === 'LWPOLYLINE' ? Boolean((flag & 0x200) || (flag & 0x1)) : Boolean(flag & 0x1);
      const pts = interpolateBulgePoints(verts, closed).map((p) => applyMatrix(ocsMat, p));
      if (pts.length >= 2) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed,
          points: pts,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'LEADER') {
      const verts = ent.vertices as Array<{ x: number; y: number }> | undefined;
      if (Array.isArray(verts) && verts.length >= 2) {
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: false,
          points: verts.map((p) => applyMatrix(mat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'MLINE') {
      const verts = ent.vertices as Array<{ vertex?: { x: number; y: number } }> | undefined;
      if (Array.isArray(verts) && verts.length >= 2) {
        const pts = verts
          .map((v) => v.vertex)
          .filter((p): p is { x: number; y: number } => Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y)));
        if (pts.length >= 2) {
          primitives.push({
            kind: 'polyline',
            layer,
            color,
            dashed,
            closed: Boolean(Number(ent.flags || 0) & 2),
            points: pts.map((p) => applyMatrix(mat, p)),
            blockName: blockTag,
          });
        }
      }
      return;
    }

    if (type === 'CIRCLE') {
      const center = ent.center as { x: number; y: number } | undefined;
      const radius = Number(ent.radius || 0);
      if (center && radius > 0) {
        const ocsMat = withOcsFlip(mat, ent);
        const scaleApprox = (Math.hypot(ocsMat.a, ocsMat.b) + Math.hypot(ocsMat.c, ocsMat.d)) / 2;
        primitives.push({
          kind: 'circle',
          layer,
          color,
          dashed,
          center: applyMatrix(ocsMat, center),
          radius: radius * scaleApprox,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'ARC') {
      const center = ent.center as { x: number; y: number } | undefined;
      const radius = Number(ent.radius || 0);
      if (center && radius > 0) {
        const ocsMat = withOcsFlip(mat, ent);
        const sa = Number(ent.startAngle || 0);
        const ea = Number(ent.endAngle || Math.PI * 2);
        const pts = sampleArcPoints(center.x, center.y, radius, radius, 0, sa, ea).map((p) =>
          applyMatrix(ocsMat, p)
        );
        if (pts.length >= 2) {
          primitives.push({
            kind: 'polyline',
            layer,
            color,
            dashed,
            closed: false,
            points: pts,
            blockName: blockTag,
          });
        }
      }
      return;
    }

    if (type === 'ELLIPSE') {
      const center = ent.center as { x: number; y: number } | undefined;
      const maj = ent.majorAxisEndPoint as { x: number; y: number } | undefined;
      const axisRatio = Number(ent.axisRatio || 1);
      if (center && maj) {
        const ocsMat = withOcsFlip(mat, ent);
        const rx = Math.hypot(maj.x, maj.y);
        const ry = rx * axisRatio;
        const rot = Math.atan2(maj.y, maj.x);
        const sa = Number(ent.startAngle ?? 0);
        const ea = Number(ent.endAngle ?? Math.PI * 2);
        const closed = Math.abs(ea - sa - Math.PI * 2) < 1e-4 || Math.abs(ea - sa) < 1e-4;
        const pts = sampleArcPoints(center.x, center.y, rx, ry, rot, sa, ea).map((p) =>
          applyMatrix(ocsMat, p)
        );
        if (pts.length >= 2) {
          primitives.push({
            kind: 'polyline',
            layer,
            color,
            dashed,
            closed,
            points: pts,
            blockName: blockTag,
          });
        }
      }
      return;
    }

    if (type === 'SPLINE') {
      const ctrl = (ent.controlPoints as Array<{ x: number; y: number }> | undefined) || [];
      const fit = (ent.fitPoints as Array<{ x: number; y: number }> | undefined) || [];
      const basePts = ctrl.length >= 2 ? ctrl : fit;
      if (basePts.length >= 2) {
        const knots = Array.isArray(ent.knots) ? (ent.knots as number[]) : undefined;
        const weights = Array.isArray(ent.weights) ? (ent.weights as number[]) : undefined;
        const degree = Number(ent.degree || 3);
        const sampled = ctrl.length >= 2 ? sampleBSplinePoints(ctrl, degree, knots, weights) : basePts;
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: Boolean(Number(ent.flag || 0) & 1),
          points: sampled.map((p) => applyMatrix(mat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'SOLID' || type === '3DFACE' || type === 'TRACE') {
      const c1 = ent.corner1 as { x: number; y: number } | undefined;
      const c2 = ent.corner2 as { x: number; y: number } | undefined;
      const c3 = ent.corner3 as { x: number; y: number } | undefined;
      const c4 = ent.corner4 as { x: number; y: number } | undefined;
      if (c1 && c2 && c3) {
        const ocsMat = type === '3DFACE' ? mat : withOcsFlip(mat, ent);
        const pts = c4 ? [c1, c2, c4, c3] : [c1, c2, c3];
        primitives.push({
          kind: 'polyline',
          layer,
          color,
          dashed,
          closed: true,
          points: pts.map((p) => applyMatrix(ocsMat, p)),
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'TEXT' || type === 'MTEXT' || type === 'ATTDEF' || type === 'ATTRIB') {
      if (type === 'ATTDEF' && depth > 0) return;
      const nestedTextObj =
        typeof ent.text === 'object' && ent.text !== null
          ? (ent.text as Record<string, unknown>)
          : ent;
      const rawTxt = cleanCadText(String(nestedTextObj.text || ''));
      const sp = nestedTextObj.startPoint as { x: number; y: number } | undefined;
      const ap =
        (ent.alignmentPoint as { x: number; y: number } | undefined) ||
        (nestedTextObj.endPoint as { x: number; y: number } | undefined);
      const ins = ent.insertionPoint as { x: number; y: number } | undefined;
      const halign = Number(nestedTextObj.halign || nestedTextObj.horizontalMode || 0);
      const valign = Number(nestedTextObj.valign || nestedTextObj.verticalMode || 0);
      const spAtOrigin = !sp || (Math.abs(sp.x) < 1e-6 && Math.abs(sp.y) < 1e-6);
      const pt =
        (halign !== 0 || valign !== 0 || spAtOrigin) && ap && (Math.abs(ap.x) > 1e-6 || Math.abs(ap.y) > 1e-6)
          ? ap
          : sp || ins || ap;
      if (rawTxt && pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        const ocsMat = withOcsFlip(mat, nestedTextObj);
        const h = Number(nestedTextObj.textHeight || ent.textHeight || 2.5);
        const scaleApprox = (Math.hypot(ocsMat.a, ocsMat.b) + Math.hypot(ocsMat.c, ocsMat.d)) / 2;
        const mtextDir = ent.direction as { x?: number; y?: number } | undefined;
        const rotDeg =
          type === 'MTEXT' && mtextDir && (mtextDir.x || mtextDir.y)
            ? (Math.atan2(Number(mtextDir.y || 0), Number(mtextDir.x || 0)) * 180) / Math.PI
            : (Number(nestedTextObj.rotation || 0) * 180) / Math.PI;
        primitives.push({
          kind: 'text',
          layer,
          color,
          text: rawTxt,
          pos: applyMatrix(ocsMat, pt),
          height: h * scaleApprox,
          rotationDeg: rotDeg,
          blockName: blockTag,
        });
      }
      return;
    }

    if (type === 'DIMENSION') {
      const bName = typeof ent.name === 'string' ? ent.name : '';
      const blk = bName ? blockMap.get(bName) : undefined;
      if (blk && depth < 4) {
        for (const sub of blk.entities) {
          emitEntity(sub, mat, layer, color, depth + 1, blockTag);
        }
      }
      return;
    }

    if (type === 'INSERT') {
      const bName = typeof ent.name === 'string' ? ent.name : '';
      const upperName = bName.toUpperCase();
      if (upperName.startsWith('*MODEL_SPACE') || upperName.startsWith('*PAPER_SPACE')) return;
      const blk = bName ? blockMap.get(bName) : undefined;
      const pos = (ent.insertionPoint as { x: number; y: number } | undefined) || { x: 0, y: 0 };
      const sx = Number(ent.xScale ?? 1) || 1;
      const sy = Number(ent.yScale ?? 1) || 1;
      const rotRad = Number(ent.rotation || 0); // LibreDWG insert.rotation is in radians
      const cols = Math.max(1, Math.min(20, Number(ent.columnCount || 1)));
      const rows = Math.max(1, Math.min(20, Number(ent.rowCount || 1)));
      const colSp = Number(ent.columnSpacing || 0);
      const rowSp = Number(ent.rowSpacing || 0);
      const ocsMat = withOcsFlip(mat, ent);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const insX = pos.x + c * colSp;
          const insY = pos.y + r * rowSp;
          const center = applyMatrix(ocsMat, { x: insX, y: insY });
          if (depth === 0 && bName && !bName.startsWith('*') && ent.insertionPoint) {
            primitives.push({
              kind: 'insert',
              layer,
              color,
              blockName: bName,
              center,
              radiusHint: Math.max(Math.abs(sx), Math.abs(sy)),
            });
          }
          if (blk && depth < 4) {
            const subMat = mulMatrix(
              ocsMat,
              makeInsertMatrix(insX, insY, sx, sy, rotRad, blk.basePoint.x, blk.basePoint.y)
            );
            for (const sub of blk.entities) {
              emitEntity(sub, subMat, layer, color, depth + 1, bName);
            }
          }
        }
      }
    }
  };

  // Prefer *Model_Space block entities directly because LibreDWG mixes *Paper_Space into db.entities
  const modelSpaceBlock = blocks.find(
    (b) => String(b.name || '').toUpperCase() === '*MODEL_SPACE'
  );
  const paperHandles = new Set(
    blocks
      .filter((b) => String(b.name || '').toUpperCase().startsWith('*PAPER_SPACE'))
      .map((b) => String((b as { handle?: string }).handle || '').toUpperCase())
      .filter(Boolean)
  );
  const topEntities =
    modelSpaceBlock && Array.isArray(modelSpaceBlock.entities) && modelSpaceBlock.entities.length > 0
      ? modelSpaceBlock.entities
      : (db.entities || []).filter((e) => {
          const owner = String(
            (e as { ownerBlockRecordSoftId?: string }).ownerBlockRecordSoftId || ''
          ).toUpperCase();
          return !owner || !paperHandles.has(owner);
        });

  for (const ent of topEntities) {
    emitEntity(ent, IDENTITY_MATRIX, null, '#0F172A', 0);
  }

  return {
    format,
    insUnits: typeof db.header?.INSUNITS === 'number' ? db.header.INSUNITS : undefined,
    primitives,
    layerColors,
  };
}

async function gunzipIfNeeded(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Gzip decompression is not supported in this browser.');
    }
    const ds = new DecompressionStream('gzip');
    const copyBuf = new Uint8Array(bytes.byteLength);
    copyBuf.set(bytes);
    const stream = new Blob([copyBuf]).stream().pipeThrough(ds);
    const outBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(outBuf);
  }
  return bytes;
}

function makeThumbnailFromCanvas(sourceCanvas: HTMLCanvasElement, targetWidth = 240): string {
  const ratio = sourceCanvas.height / Math.max(1, sourceCanvas.width);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = targetWidth;
  thumbCanvas.height = Math.max(1, Math.round(targetWidth * ratio));
  const ctx = thumbCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    ctx.drawImage(sourceCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  return thumbCanvas.toDataURL('image/png');
}

function cleanPolylinePoints(points: Point[], closed: boolean): Point[] {
  const out: Point[] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    if (out.length > 0) {
      const prev = out[out.length - 1];
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.15) continue;
    }
    out.push(pt);
  }
  if (closed && out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) < 0.15) {
      out.pop();
    }
  }
  return out;
}

function polylineTotalLengthPx(points: Point[], closed: boolean): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  if (closed && points.length >= 3) {
    const first = points[0];
    const last = points[points.length - 1];
    total += Math.hypot(first.x - last.x, first.y - last.y);
  }
  return total;
}

interface IndexedLineSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ux: number;
  uy: number;
}

function cadEntityPriority(ent: CadNormalizedEntity): number {
  const upperLayer = (ent.layer || '0').toUpperCase();
  let score = 0;
  if (upperLayer !== 'DEFPOINTS') score += 20;
  if (upperLayer !== '0') score += 10;
  if (ent.kind === 'polyline' || ent.kind === 'circle') {
    if (!ent.dashed) score += 5;
  }
  if (ent.kind === 'polyline' && ent.closed) score += 4;
  return score;
}

function quantizePolyKey(points: Point[], closed: boolean): string {
  const q = (v: number) => Math.round(v / 0.35);
  const tokens = points.map((p) => `${q(p.x)},${q(p.y)}`);
  if (closed && tokens.length >= 3) {
    let bestFwd = tokens;
    for (let start = 1; start < tokens.length; start++) {
      const rot = [...tokens.slice(start), ...tokens.slice(0, start)];
      if (rot.join(';') < bestFwd.join(';')) bestFwd = rot;
    }
    const revTokens = [...tokens].reverse();
    let bestRev = revTokens;
    for (let start = 1; start < revTokens.length; start++) {
      const rot = [...revTokens.slice(start), ...revTokens.slice(0, start)];
      if (rot.join(';') < bestRev.join(';')) bestRev = rot;
    }
    const fStr = bestFwd.join(';');
    const rStr = bestRev.join(';');
    return `C:${fStr < rStr ? fStr : rStr}`;
  }
  const fStr = tokens.join(';');
  const rStr = [...tokens].reverse().join(';');
  return `O:${fStr < rStr ? fStr : rStr}`;
}

function deduplicateCadEntities(entities: CadNormalizedEntity[]): {
  entities: CadNormalizedEntity[];
  removedDuplicates: number;
} {
  let removedDuplicates = 0;

  // Sort high-priority entities first so solid/named-layer geometry wins over DEFPOINTS/layer-0/dashed dupes
  const indexed = entities.map((ent, origIdx) => {
    const len = ent.kind === 'polyline' ? polylineTotalLengthPx(ent.points, ent.closed) : 0;
    return { ent, origIdx, priority: cadEntityPriority(ent), len };
  });

  indexed.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.len !== a.len) return b.len - a.len;
    return a.origIdx - b.origIdx;
  });

  // Pass 1: exact & reversed duplicate elimination
  const seenPolys = new Set<string>();
  const seenCircles = new Set<string>();
  const seenTexts = new Set<string>();
  const seenInserts = new Set<string>();

  const multiPolys: Array<{ ent: Extract<CadNormalizedEntity, { kind: 'polyline' }>; origIdx: number }> = [];
  const twoPtSegments: Array<{
    ent: Extract<CadNormalizedEntity, { kind: 'polyline' }>;
    origIdx: number;
    priority: number;
    len: number;
  }> = [];
  const otherEntities: Array<{ ent: CadNormalizedEntity; origIdx: number }> = [];

  const q035 = (v: number) => Math.round(v / 0.35);

  for (const item of indexed) {
    const ent = item.ent;
    if (ent.kind === 'polyline') {
      const key = quantizePolyKey(ent.points, ent.closed);
      if (seenPolys.has(key)) {
        removedDuplicates++;
        continue;
      }
      seenPolys.add(key);

      if (ent.points.length === 2 && !ent.closed) {
        twoPtSegments.push({
          ent,
          origIdx: item.origIdx,
          priority: item.priority,
          len: item.len,
        });
      } else {
        multiPolys.push({ ent, origIdx: item.origIdx });
      }
    } else if (ent.kind === 'circle') {
      const key = `${q035(ent.center.x)},${q035(ent.center.y)},${q035(ent.radius)}`;
      if (seenCircles.has(key)) {
        removedDuplicates++;
        continue;
      }
      seenCircles.add(key);
      otherEntities.push({ ent, origIdx: item.origIdx });
    } else if (ent.kind === 'text') {
      const key = `${Math.round(ent.pos.x)},${Math.round(ent.pos.y)}:${ent.text.trim().toUpperCase()}`;
      if (seenTexts.has(key)) {
        removedDuplicates++;
        continue;
      }
      seenTexts.add(key);
      otherEntities.push({ ent, origIdx: item.origIdx });
    } else if (ent.kind === 'insert') {
      const key = `${Math.round(ent.center.x * 2)},${Math.round(ent.center.y * 2)}:${ent.blockName.toUpperCase()}`;
      if (seenInserts.has(key)) {
        removedDuplicates++;
        continue;
      }
      seenInserts.add(key);
      otherEntities.push({ ent, origIdx: item.origIdx });
    }
  }

  // Pass 2: Collinear overlapping segment removal (CAD OVERKILL)
  const ANGLE_STEP = 0.008;
  const DIST_STEP = 0.45;
  const PERP_TOL = 0.45;
  const PARALLEL_COS = 0.99995; // ~0.57 deg tolerance
  const OVERLAP_PAD = 0.15;
  const MIN_KEEP_LEN = 0.6;

  const lineBuckets = new Map<string, IndexedLineSegment[]>();

  const computeCanonicalLine = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return null;
    let ux = dx / len;
    let uy = dy / len;
    if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) {
      ux = -ux;
      uy = -uy;
    }
    const theta = Math.atan2(uy, ux); // (-pi/2, pi/2]
    const d = ax * -uy + ay * ux;
    const angleBin = Math.round(theta / ANGLE_STEP);
    const dBin = Math.round(d / DIST_STEP);
    return { ux, uy, theta, angleBin, dBin, len };
  };

  const addSegmentToBuckets = (ax: number, ay: number, bx: number, by: number) => {
    const info = computeCanonicalLine(ax, ay, bx, by);
    if (!info) return;
    const seg: IndexedLineSegment = { ax, ay, bx, by, ux: info.ux, uy: info.uy };
    const key = `${info.angleBin}:${info.dBin}`;
    let list = lineBuckets.get(key);
    if (!list) {
      list = [];
      lineBuckets.set(key, list);
    }
    list.push(seg);
  };

  const collectCandidateSegments = (angleBin: number, dBin: number, theta: number): IndexedLineSegment[] => {
    const out: IndexedLineSegment[] = [];
    for (let da = -1; da <= 1; da++) {
      for (let dd = -1; dd <= 1; dd++) {
        const list = lineBuckets.get(`${angleBin + da}:${dBin + dd}`);
        if (list) out.push(...list);
      }
    }
    // Handle ±pi/2 wraparound for near-vertical lines where ux flips sign across 0
    if (Math.abs(theta) > Math.PI / 2 - 0.03) {
      const mirrorAngleBin = -angleBin;
      const mirrorDBin = -dBin;
      for (let da = -1; da <= 1; da++) {
        for (let dd = -1; dd <= 1; dd++) {
          const list = lineBuckets.get(`${mirrorAngleBin + da}:${mirrorDBin + dd}`);
          if (list) out.push(...list);
        }
      }
    }
    return out;
  };

  const subtractInterval = (
    intervals: Array<[number, number]>,
    cutStart: number,
    cutEnd: number
  ): Array<[number, number]> => {
    const next: Array<[number, number]> = [];
    for (const [a, b] of intervals) {
      if (cutEnd <= a || cutStart >= b) {
        next.push([a, b]);
      } else {
        if (cutStart > a) next.push([a, cutStart]);
        if (cutEnd < b) next.push([cutEnd, b]);
      }
    }
    return next;
  };

  // Register all edges of surviving multi-point polylines so standalone LINEs on top of them get cleaned
  for (const { ent } of multiPolys) {
    const pts = ent.points;
    for (let i = 1; i < pts.length; i++) {
      addSegmentToBuckets(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    }
    if (ent.closed && pts.length >= 3) {
      addSegmentToBuckets(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y);
    }
  }

  const keptTwoPtSegments: Array<{ ent: CadNormalizedEntity; origIdx: number }> = [];

  for (const item of twoPtSegments) {
    const [p0, p1] = item.ent.points;
    const info = computeCanonicalLine(p0.x, p0.y, p1.x, p1.y);
    if (!info) {
      removedDuplicates++;
      continue;
    }

    const { ux, uy, theta, angleBin, dBin } = info;
    const rawT0 = p0.x * ux + p0.y * uy;
    const rawT1 = p1.x * ux + p1.y * uy;
    const tMin = Math.min(rawT0, rawT1);
    const tMax = Math.max(rawT0, rawT1);

    let remaining: Array<[number, number]> = [[tMin, tMax]];
    const candidates = collectCandidateSegments(angleBin, dBin, theta);

    for (const cand of candidates) {
      const dot = Math.abs(ux * cand.ux + uy * cand.uy);
      if (dot < PARALLEL_COS) continue;

      const nx = -cand.uy;
      const ny = cand.ux;
      const perp0 = Math.abs((p0.x - cand.ax) * nx + (p0.y - cand.ay) * ny);
      if (perp0 > PERP_TOL) continue;
      const perp1 = Math.abs((p1.x - cand.ax) * nx + (p1.y - cand.ay) * ny);
      if (perp1 > PERP_TOL) continue;

      const cT0 = cand.ax * ux + cand.ay * uy;
      const cT1 = cand.bx * ux + cand.by * uy;
      const cMin = Math.min(cT0, cT1) - OVERLAP_PAD;
      const cMax = Math.max(cT0, cT1) + OVERLAP_PAD;

      if (cMax <= tMin || cMin >= tMax) continue;
      remaining = subtractInterval(remaining, cMin, cMax);
      if (remaining.length === 0) break;
    }

    const validSpans = remaining.filter(([a, b]) => b - a >= MIN_KEEP_LEN);
    if (validSpans.length === 0) {
      removedDuplicates++;
      continue;
    }

    const wasUntouched =
      validSpans.length === 1 &&
      Math.abs(validSpans[0][0] - tMin) < 0.2 &&
      Math.abs(validSpans[0][1] - tMax) < 0.2;

    if (wasUntouched) {
      addSegmentToBuckets(p0.x, p0.y, p1.x, p1.y);
      keptTwoPtSegments.push({ ent: item.ent, origIdx: item.origIdx });
    } else {
      // Partially trimmed collinear overlap: emit uncovered sub-segments
      removedDuplicates++;
      const originX = p0.x - rawT0 * ux;
      const originY = p0.y - rawT0 * uy;
      for (const [sa, sb] of validSpans) {
        const na = { x: originX + sa * ux, y: originY + sa * uy };
        const nb = { x: originX + sb * ux, y: originY + sb * uy };
        addSegmentToBuckets(na.x, na.y, nb.x, nb.y);
        keptTwoPtSegments.push({
          ent: {
            ...item.ent,
            points: [na, nb],
          },
          origIdx: item.origIdx,
        });
      }
    }
  }

  const combined = [
    ...multiPolys.map((m) => ({ ent: m.ent as CadNormalizedEntity, origIdx: m.origIdx })),
    ...keptTwoPtSegments,
    ...otherEntities,
  ];
  combined.sort((a, b) => a.origIdx - b.origIdx);

  return {
    entities: combined.map((c) => c.ent),
    removedDuplicates,
  };
}

function getPrimitiveBox(p: RawPrimitive): [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e12 || Math.abs(y) > 1e12) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  if (p.kind === 'polyline') {
    for (const pt of p.points) expand(pt.x, pt.y);
  } else if (p.kind === 'circle') {
    if (!Number.isFinite(p.radius) || Math.abs(p.radius) > 1e12) return null;
    expand(p.center.x - p.radius, p.center.y - p.radius);
    expand(p.center.x + p.radius, p.center.y + p.radius);
  } else if (p.kind === 'text') {
    expand(p.pos.x, p.pos.y);
  } else if (p.kind === 'insert') {
    expand(p.center.x, p.center.y);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return [minX, minY, maxX, maxY];
}

function normalizeAndRenderCad(
  parsed: ParsedCadIntermediate,
  fileName: string
): PlanSheet {
  const { primitives, insUnits, format, layerColors } = parsed;

  if (primitives.length === 0) {
    throw new Error(`"${fileName}" contains no readable 2D CAD entities in Model Space.`);
  }

  // Compute robust bounding box with outlier protection (guards against stray (0,0) or datum points)
  const validEntries: Array<{ prim: RawPrimitive; box: [number, number, number, number] }> = [];
  const centerXs: number[] = [];
  const centerYs: number[] = [];

  for (const p of primitives) {
    const box = getPrimitiveBox(p);
    if (!box) continue;
    validEntries.push({ prim: p, box });
    centerXs.push((box[0] + box[2]) / 2);
    centerYs.push((box[1] + box[3]) / 2);
  }

  if (validEntries.length === 0) {
    throw new Error(`"${fileName}" has invalid coordinate extents.`);
  }

  let activeEntries = validEntries;
  if (validEntries.length >= 12) {
    centerXs.sort((a, b) => a - b);
    centerYs.sort((a, b) => a - b);
    const loIdx = Math.floor(centerXs.length * 0.02);
    const hiIdx = Math.min(centerXs.length - 1, Math.ceil(centerXs.length * 0.98));
    const coreMinX = centerXs[loIdx];
    const coreMaxX = centerXs[hiIdx];
    const coreMinY = centerYs[loIdx];
    const coreMaxY = centerYs[hiIdx];
    const coreSpanX = Math.max(1e-3, coreMaxX - coreMinX);
    const coreSpanY = Math.max(1e-3, coreMaxY - coreMinY);
    const fullMinX = centerXs[0];
    const fullMaxX = centerXs[centerXs.length - 1];
    const fullMinY = centerYs[0];
    const fullMaxY = centerYs[centerYs.length - 1];

    if (
      fullMaxX - fullMinX > coreSpanX * 3.5 ||
      fullMaxY - fullMinY > coreSpanY * 3.5
    ) {
      const padX = Math.max(coreSpanX, coreSpanY) * 1.25;
      const padY = Math.max(coreSpanX, coreSpanY) * 1.25;
      const winMinX = coreMinX - padX;
      const winMaxX = coreMaxX + padX;
      const winMinY = coreMinY - padY;
      const winMaxY = coreMaxY + padY;
      const filtered = validEntries.filter(
        ({ box }) =>
          box[2] >= winMinX &&
          box[0] <= winMaxX &&
          box[3] >= winMinY &&
          box[1] <= winMaxY
      );
      if (filtered.length >= Math.max(6, Math.floor(validEntries.length * 0.72))) {
        activeEntries = filtered;
      }
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { box } of activeEntries) {
    if (box[0] < minX) minX = box[0];
    if (box[1] < minY) minY = box[1];
    if (box[2] > maxX) maxX = box[2];
    if (box[3] > maxY) maxY = box[3];
  }

  const worldW = Math.max(1e-3, maxX - minX);
  const worldH = Math.max(1e-3, maxY - minY);
  const maxWorldSpan = Math.max(worldW, worldH);

  const { unitToMeters, unitLabel } = resolveInsUnitsToMeters(insUnits, maxWorldSpan);

  // Target 3200px on longest side with 4% architectural margin for crisp fallback snapshots
  const TARGET_MAX_PX = 3200;
  const MARGIN_RATIO = 0.04;
  const usableRatio = 1 - MARGIN_RATIO * 2;
  const rawAspect = worldW / worldH;

  let canvasW: number;
  let canvasH: number;
  if (rawAspect >= 1) {
    canvasW = TARGET_MAX_PX;
    canvasH = Math.max(800, Math.min(3200, Math.round(TARGET_MAX_PX / Math.max(0.25, rawAspect))));
  } else {
    canvasH = TARGET_MAX_PX;
    canvasW = Math.max(800, Math.min(3200, Math.round(TARGET_MAX_PX * Math.max(0.25, rawAspect))));
  }

  const scaleX = (canvasW * usableRatio) / worldW;
  const scaleY = (canvasH * usableRatio) / worldH;
  const cadToPx = Math.min(scaleX, scaleY);

  const drawnW = worldW * cadToPx;
  const drawnH = worldH * cadToPx;
  const offsetX = (canvasW - drawnW) / 2;
  const offsetY = (canvasH - drawnH) / 2;

  const toCanvas = (pt: Point): Point => ({
    x: offsetX + (pt.x - minX) * cadToPx,
    y: canvasH - offsetY - (pt.y - minY) * cadToPx,
  });

  const pixelsPerMeter = Number((cadToPx / unitToMeters).toFixed(3));

  // 1. Transform raw primitives into normalized sheet pixels
  const rawTransformed: CadNormalizedEntity[] = [];

  for (const { prim: p } of activeEntries) {
    if (p.kind === 'polyline') {
      const mapped = p.points.map(toCanvas);
      const cleaned = cleanPolylinePoints(mapped, p.closed);
      if (cleaned.length < 2) continue;
      const finalClosed = p.closed && cleaned.length >= 3;
      if (polylineTotalLengthPx(cleaned, finalClosed) < 0.45) continue;

      rawTransformed.push({
        kind: 'polyline',
        layer: p.layer,
        color: p.color,
        dashed: p.dashed,
        closed: finalClosed,
        points: cleaned,
        blockName: p.blockName,
      });
    } else if (p.kind === 'circle') {
      const center = toCanvas(p.center);
      const radius = p.radius * cadToPx;
      if (radius < 0.4) continue;

      rawTransformed.push({
        kind: 'circle',
        layer: p.layer,
        color: p.color,
        dashed: p.dashed,
        center,
        radius,
        blockName: p.blockName,
      });
    } else if (p.kind === 'text') {
      const pos = toCanvas(p.pos);
      const heightPx = Math.max(1.2, Math.min(90, p.height * cadToPx));

      rawTransformed.push({
        kind: 'text',
        layer: p.layer,
        color: p.color,
        text: p.text,
        pos,
        heightPx,
        rotationDeg: p.rotationDeg,
        blockName: p.blockName,
      });
    } else if (p.kind === 'insert') {
      const center = toCanvas(p.center);
      const half = Math.max(8, Math.min(36, (p.radiusHint * cadToPx) / 2 || 14));
      rawTransformed.push({
        kind: 'insert',
        layer: p.layer,
        color: p.color,
        blockName: p.blockName,
        center,
        box: [center.x - half, center.y - half, center.x + half, center.y + half],
      });
    }
  }

  // 2. Process geometry: remove exact/reversed duplicates and trim overlapping collinear lines
  const { entities: normalizedEntities, removedDuplicates } =
    deduplicateCadEntities(rawTransformed);

  // 3. Render clean deduplicated geometry to backup raster canvas + extract axis geometry
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const pdfSegments: PdfVectorSegment[] = [];
  const pdfTextTokens: PdfTextToken[] = [];

  for (const ent of normalizedEntities) {
    if (ent.kind === 'polyline') {
      const pts = ent.points;
      const segLimit = Math.min(pts.length - 1, 64);
      for (let i = 0; i < segLimit; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (Math.hypot(b.x - a.x, b.y - a.y) >= 2) {
          pdfSegments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, dashed: ent.dashed });
        }
      }
      if (ent.closed && pts.length >= 3) {
        const a = pts[pts.length - 1];
        const b = pts[0];
        if (Math.hypot(b.x - a.x, b.y - a.y) >= 2) {
          pdfSegments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, dashed: ent.dashed });
        }
      }

      ctx.save();
      ctx.strokeStyle = ent.color;
      ctx.lineWidth = ent.dashed ? 1.3 : 1.7;
      if (ent.dashed) ctx.setLineDash([12, 6]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (ent.closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    } else if (ent.kind === 'circle') {
      ctx.save();
      ctx.strokeStyle = ent.color;
      ctx.lineWidth = 1.65;
      if (ent.dashed) ctx.setLineDash([10, 5]);
      ctx.beginPath();
      ctx.arc(ent.center.x, ent.center.y, ent.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (ent.kind === 'text') {
      pdfTextTokens.push({
        text: ent.text,
        x: ent.pos.x,
        y: ent.pos.y,
        height: ent.heightPx,
      });

      if (ent.heightPx >= 4) {
        ctx.save();
        ctx.translate(ent.pos.x, ent.pos.y);
        if (ent.rotationDeg) {
          ctx.rotate((-ent.rotationDeg * Math.PI) / 180);
        }
        ctx.fillStyle = ent.color;
        ctx.font = `600 ${Math.round(ent.heightPx)}px Inter, system-ui, sans-serif`;
        ctx.textBaseline = 'bottom';
        ctx.fillText(ent.text, 0, 0);
        ctx.restore();
      }
    }
  }

  const sheetId = `sheet-cad-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  cacheCadDrawing(sheetId, {
    sheetId,
    fileName,
    format,
    unitLabel,
    unitToMeters,
    width: canvasW,
    height: canvasH,
    pixelsPerMeter,
    entities: normalizedEntities,
    layerColors,
    removedDuplicates,
  });

  const pdfGeom = {
    width: canvasW,
    height: canvasH,
    segments: pdfSegments,
    textTokens: pdfTextTokens,
  };
  cachePdfPageGeometry(sheetId, pdfGeom);

  let autoGrid: StructuralGridConfig | undefined;
  if (pdfSegments.length >= 6) {
    const detected = extractAxesFromPdfGeometry(pdfGeom, {
      sensitivity: 'balanced',
      minSpanRatio: 0.35,
      minGapPx: 40,
      preferDashed: true,
      swapXYLabels: false,
      yUpward: false,
    });
    if (detected.xAxes.length >= 2 && detected.yAxes.length >= 2) {
      const built = buildGridConfigFromDetectedAxes(detected, pixelsPerMeter, {
        yUpward: false,
      });
      if (built) autoGrid = built.grid;
    }
  }

  const ext = fileName.split('.').pop()?.toUpperCase() || 'CAD';
  const imageDataUrl = canvas.toDataURL('image/png');
  const thumbnailUrl = makeThumbnailFromCanvas(canvas, 240);

  return {
    id: sheetId,
    fileName,
    pageNumber: 1,
    sheetCode: `CAD-${ext}`,
    title: `${fileName.replace(/\.[^.]+$/, '')} [${unitLabel}]`,
    discipline: `CAD (${format})`,
    labelStatus: 'done',
    imageDataUrl,
    thumbnailUrl,
    width: canvasW,
    height: canvasH,
    pixelsPerMeter,
    structuralGrid: autoGrid,
  };
}

export async function loadCadFile(file: File): Promise<PlanSheet[]> {
  const rawBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(rawBuffer);
  const bytes = await gunzipIfNeeded(rawBytes);

  const headerAscii = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(256, bytes.length)));
  const trimmedHead = headerAscii.trimStart();

  // 1. AutoCAD DWG binary header ("AC1012", "AC1015", "AC1018", "AC1021", "AC1024", "AC1027", "AC1032", etc.)
  if (/^AC10\d\d/.test(headerAscii)) {
    const libredwg = await getLibreDwg();
    const copyBuf = new Uint8Array(bytes.byteLength);
    copyBuf.set(bytes);
    const dwgPtr = libredwg.dwg_read_data(copyBuf.buffer, Dwg_File_Type.DWG);
    if (!dwgPtr) {
      throw new Error(`Unable to read DWG file "${file.name}". Verify it is a valid AutoCAD R13–R2018 DWG.`);
    }
    try {
      const db = libredwg.convert(dwgPtr);
      const intermediate = parseDwgDatabaseToIntermediate(db, 'DWG');
      return [normalizeAndRenderCad(intermediate, file.name)];
    } finally {
      libredwg.dwg_free(dwgPtr);
    }
  }

  // 2. AutoCAD Binary DXF header ("AutoCAD Binary DXF\r\n\x1a\x00")
  if (headerAscii.startsWith('AutoCAD Binary DXF')) {
    const libredwg = await getLibreDwg();
    const copyBuf = new Uint8Array(bytes.byteLength);
    copyBuf.set(bytes);
    const dwgPtr = libredwg.dwg_read_data(copyBuf.buffer, Dwg_File_Type.DXF);
    if (!dwgPtr) {
      throw new Error(`Unable to decode binary DXF file "${file.name}".`);
    }
    try {
      const db = libredwg.convert(dwgPtr);
      const intermediate = parseDwgDatabaseToIntermediate(db, 'DXF-BINARY');
      return [normalizeAndRenderCad(intermediate, file.name)];
    } finally {
      libredwg.dwg_free(dwgPtr);
    }
  }

  // 3. UTF-8 Text Inspection (ASCII DXF or JSON CAD / FEYSEL .bin package)
  const textContent = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const sampleUpper = textContent.slice(0, 8192).toUpperCase();

  if (
    (sampleUpper.includes('SECTION') &&
      (sampleUpper.includes('ENTITIES') || sampleUpper.includes('HEADER') || sampleUpper.includes('BLOCKS'))) ||
    file.name.toLowerCase().endsWith('.dxf')
  ) {
    try {
      const intermediate = parseDxfAsciiToIntermediate(textContent);
      if (intermediate.primitives.length > 0) {
        return [normalizeAndRenderCad(intermediate, file.name)];
      }
    } catch {
      // Fallback to LibreDWG WASM DXF reader if dxf-parser fails on dialect quirks
    }

    const libredwg = await getLibreDwg();
    const dwgPtr = libredwg.dwg_read_data(textContent, Dwg_File_Type.DXF);
    if (!dwgPtr) {
      throw new Error(`Failed to parse DXF file "${file.name}".`);
    }
    try {
      const db = libredwg.convert(dwgPtr);
      const intermediate = parseDwgDatabaseToIntermediate(db, 'DXF-ASCII');
      return [normalizeAndRenderCad(intermediate, file.name)];
    } finally {
      libredwg.dwg_free(dwgPtr);
    }
  }

  // 4. .BIN JSON CAD export or FEYSEL project binary snapshot
  if (trimmedHead.startsWith('{') || trimmedHead.startsWith('[')) {
    try {
      const parsedJson = JSON.parse(textContent);
      if (parsedJson && Array.isArray(parsedJson.sheets) && parsedJson.sheets.length > 0) {
        // Re-wrap sheets with new unique IDs to prevent collisions on import
        return (parsedJson.sheets as PlanSheet[]).map((s, idx) => ({
          ...s,
          id: `sheet-bin-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        }));
      }
      const rawEntities = Array.isArray(parsedJson)
        ? parsedJson
        : Array.isArray(parsedJson?.entities)
        ? parsedJson.entities
        : null;
      if (rawEntities && rawEntities.length > 0) {
        const fakeDb = {
          tables: {
            LAYER: { entries: parsedJson.layers || [] },
            BLOCK_RECORD: { entries: parsedJson.blocks || [] },
          },
          header: parsedJson.header || {},
          entities: rawEntities,
        } as unknown as DwgDatabase;
        const intermediate = parseDwgDatabaseToIntermediate(fakeDb, 'BIN-CAD');
        return [normalizeAndRenderCad(intermediate, file.name)];
      }
    } catch {
      // Fall through to unsupported error
    }
  }

  throw new Error(
    `"${file.name}" is not a recognized DWG, ASCII/Binary DXF, or CAD .bin file.`
  );
}

/** Suggest a FEYSEL CAD StructuralComponentType from CAD layer naming conventions + geometry */
export function suggestComponentForCadLayer(
  layerName: string,
  counts: { open: number; closed: number; circles: number; inserts: number }
): StructuralComponentType {
  const n = layerName.toUpperCase();
  if (/COL|PILAR|PILLAR|S-COL|STR_COL/.test(n)) return 'column';
  if (/FOOT|FND|FOUND|PAD|S-FND|BASE/.test(n)) return 'footing';
  if (/GB|GRADE|PLINTH|STRAP/.test(n)) return 'grade-beam';
  if (/TIE|TTB|LINTEL|RING/.test(n)) return 'top-tie-beam';
  if (/BEAM|BM|IB|FB|S-BEAM|GIRDER/.test(n)) return 'intermediate-beam';
  if (/SLAB|DECK|FLOOR|S-SLAB/.test(n)) return 'slab';
  if (/WALL|HCB|MASON|BLK|PART|A-WALL/.test(n)) return 'hcb-wall';
  if (/TRUSS|PURLIN|RAFTER|STRUT/.test(n)) return 'truss';
  if (/ROOF|EGA|COVER|SHINGLE/.test(n)) return 'roofing';
  if (/DOOR|DR|A-DOOR|OPENING_D/.test(n)) return 'door';
  if (/WIN|WN|A-GLAZ|GLAZ|FEN/.test(n)) return 'window';
  if (/PLUMB|SAN|PIPE|P-/.test(n)) return 'plumbing';
  if (/ELEC|LIGHT|PWR|E-/.test(n)) return 'electrical';
  if (/ROOM|TILE|FINISH|AREA/.test(n)) return 'room-finish';

  if (counts.inserts > 0 && counts.inserts >= counts.open + counts.closed) return 'column';
  if (counts.closed > counts.open) return 'slab';
  if (counts.circles > 0 && counts.open === 0 && counts.closed === 0) return 'column';
  return 'hcb-wall';
}

export function buildCadLayerSummaries(
  cad: CadDrawingData,
  pixelsPerMeter: number | null
): CadLayerSummary[] {
  const scale = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : cad.pixelsPerMeter;

  interface Acc {
    color: string;
    totalEntities: number;
    openLinesCount: number;
    closedPolysCount: number;
    circlesCount: number;
    insertsCount: number;
    totalLengthPx: number;
    totalAreaPx2: number;
  }

  const byLayer = new Map<string, Acc>();

  const ensureLayer = (layer: string, fallbackColor: string): Acc => {
    let acc = byLayer.get(layer);
    if (!acc) {
      acc = {
        color: cad.layerColors[layer] || fallbackColor || '#0F172A',
        totalEntities: 0,
        openLinesCount: 0,
        closedPolysCount: 0,
        circlesCount: 0,
        insertsCount: 0,
        totalLengthPx: 0,
        totalAreaPx2: 0,
      };
      byLayer.set(layer, acc);
    }
    return acc;
  };

  for (const ent of cad.entities) {
    if (ent.kind === 'text') continue;
    const acc = ensureLayer(ent.layer, ent.color);
    acc.totalEntities++;

    if (ent.kind === 'polyline') {
      let len = 0;
      for (let i = 0; i < ent.points.length - 1; i++) {
        len += Math.hypot(ent.points[i + 1].x - ent.points[i].x, ent.points[i + 1].y - ent.points[i].y);
      }
      if (ent.closed && ent.points.length >= 3) {
        len += Math.hypot(
          ent.points[0].x - ent.points[ent.points.length - 1].x,
          ent.points[0].y - ent.points[ent.points.length - 1].y
        );
        let area2 = 0;
        for (let i = 0; i < ent.points.length; i++) {
          const p1 = ent.points[i];
          const p2 = ent.points[(i + 1) % ent.points.length];
          area2 += p1.x * p2.y - p2.x * p1.y;
        }
        acc.closedPolysCount++;
        acc.totalAreaPx2 += Math.abs(area2) / 2;
      } else {
        acc.openLinesCount++;
      }
      acc.totalLengthPx += len;
    } else if (ent.kind === 'circle') {
      acc.circlesCount++;
      acc.totalLengthPx += 2 * Math.PI * ent.radius;
      acc.totalAreaPx2 += Math.PI * ent.radius * ent.radius;
    } else if (ent.kind === 'insert') {
      acc.insertsCount++;
    }
  }

  return Array.from(byLayer.entries())
    .filter(([, a]) => a.totalEntities > 0)
    .map(([layer, a]) => ({
      layer,
      color: a.color,
      totalEntities: a.totalEntities,
      openLinesCount: a.openLinesCount,
      closedPolysCount: a.closedPolysCount,
      circlesCount: a.circlesCount,
      insertsCount: a.insertsCount,
      totalLengthM: scale > 0 ? a.totalLengthPx / scale : 0,
      totalAreaM2: scale > 0 ? a.totalAreaPx2 / (scale * scale) : 0,
      suggestedComponent: suggestComponentForCadLayer(layer, {
        open: a.openLinesCount,
        closed: a.closedPolysCount,
        circles: a.circlesCount,
        inserts: a.insertsCount,
      }),
    }))
    .sort((a, b) => b.totalEntities - a.totalEntities);
}

/** Convert selected CAD layers into batch TakeoffItems ready for BOQ, Rebar, 3D & Export */
export function buildTakeoffItemsFromCadSelection(
  sheet: PlanSheet,
  cad: CadDrawingData,
  mappings: CadLayerEstimateMapping[],
  existingItems: TakeoffItem[],
  classifications: TakeoffClassification[]
): Array<Omit<TakeoffItem, 'id'>> {
  const activeMappings = new Map(mappings.filter((m) => m.enabled).map((m) => [m.layer, m]));
  if (activeMappings.size === 0) return [];

  const clsCountMap = new Map<string, number>();
  for (const it of existingItems) {
    if (it.sheetId === sheet.id) {
      clsCountMap.set(it.classificationId, (clsCountMap.get(it.classificationId) || 0) + 1);
    }
  }

  const nextMark = (prefix: string, classificationId: string): string => {
    const nextIdx = (clsCountMap.get(classificationId) || 0) + 1;
    clsCountMap.set(classificationId, nextIdx);
    return `${prefix}${nextIdx}`;
  };

  const results: Array<Omit<TakeoffItem, 'id'>> = [];

  for (const ent of cad.entities) {
    if (ent.kind === 'text') continue;
    const mapCfg = activeMappings.get(ent.layer);
    if (!mapCfg) continue;

    const preset =
      COMPONENT_PRESETS.find((p) => p.type === mapCfg.componentType) || COMPONENT_PRESETS[0];
    const cls = classifications.find((c) => c.id === preset.classificationId);
    const baseDims = {
      ...preset.defaultDims,
      memberDepthM: preset.defaultDims.memberDepthM ?? cls?.defaultMemberDepthM,
    };

    const resolvedTool =
      mapCfg.importMode === 'auto' ? preset.recommendedTool : mapCfg.importMode;

    if (ent.kind === 'insert') {
      if (resolvedTool !== 'count' && mapCfg.importMode !== 'auto') continue;
      // Only convert INSERT entities if component is count-based or user has inserts in this layer
      const isCountComponent = preset.recommendedTool === 'count' || mapCfg.importMode === 'count';
      if (!isCountComponent) continue;
      const mark = nextMark(preset.defaultMarkPrefix, preset.classificationId);
      results.push({
        sheetId: sheet.id,
        classificationId: preset.classificationId,
        componentType: preset.type,
        boqDivision: preset.boqDivision,
        memberMark: mark,
        label: `${preset.label} ${mark} [${ent.blockName || ent.layer}]`,
        category: ent.layer,
        geometryType: 'count',
        points: [{ ...ent.center }],
        box: ent.box,
        dimensions: baseDims,
        source: 'imported',
      });
      continue;
    }

    if (ent.kind === 'circle') {
      const mark = nextMark(preset.defaultMarkPrefix, preset.classificationId);
      if (preset.recommendedTool === 'count' || resolvedTool === 'count') {
        const diaMm = Math.round(((ent.radius * 2) / (sheet.pixelsPerMeter || cad.pixelsPerMeter)) * 1000);
        results.push({
          sheetId: sheet.id,
          classificationId: preset.classificationId,
          componentType: preset.type,
          boqDivision: preset.boqDivision,
          memberMark: mark,
          label: `${preset.label} ${mark} [${ent.layer}]`,
          category: ent.layer,
          geometryType: 'count',
          points: [{ ...ent.center }],
          box: [
            ent.center.x - ent.radius,
            ent.center.y - ent.radius,
            ent.center.x + ent.radius,
            ent.center.y + ent.radius,
          ],
          dimensions: {
            ...baseDims,
            ...(diaMm >= 120 && diaMm <= 4000
              ? { widthMm: diaMm, thicknessMm: diaMm, overrideWidthM: diaMm / 1000, overrideLengthM: diaMm / 1000 }
              : {}),
          },
          source: 'imported',
        });
      } else {
        results.push({
          sheetId: sheet.id,
          classificationId: preset.classificationId,
          componentType: preset.type,
          boqDivision: preset.boqDivision,
          memberMark: mark,
          label: `${preset.label} ${mark} [${ent.layer}]`,
          category: ent.layer,
          geometryType: 'polygon',
          points: createCirclePolygonPoints(ent.center, ent.radius, 20),
          dimensions: baseDims,
          source: 'imported',
        });
      }
      continue;
    }

    if (ent.kind === 'polyline') {
      // Skip tiny noise < 3px
      let totalPx = 0;
      for (let i = 0; i < ent.points.length - 1; i++) {
        totalPx += Math.hypot(
          ent.points[i + 1].x - ent.points[i].x,
          ent.points[i + 1].y - ent.points[i].y
        );
      }
      if (totalPx < 3) continue;

      if (resolvedTool === 'count') {
        // Closed CAD polyline mapped to a count member (e.g. drawn Column rectangle / Pad Footing)
        if (!ent.closed || ent.points.length < 3) continue;
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        for (const p of ent.points) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const ppm = sheet.pixelsPerMeter || cad.pixelsPerMeter || 100;
        const wMm = Math.round(((maxX - minX) / ppm) * 1000);
        const hMm = Math.round(((maxY - minY) / ppm) * 1000);
        const mark = nextMark(preset.defaultMarkPrefix, preset.classificationId);

        const dimOverride: Partial<typeof baseDims> = {};
        if (wMm >= 120 && hMm >= 120 && wMm <= 6000 && hMm <= 6000) {
          if (preset.type === 'column') {
            dimOverride.widthMm = wMm;
            dimOverride.thicknessMm = hMm;
            dimOverride.overrideWidthM = wMm / 1000;
            dimOverride.overrideLengthM = hMm / 1000;
          } else if (preset.type === 'footing') {
            dimOverride.widthMm = wMm;
            dimOverride.depthMm = hMm;
            dimOverride.overrideWidthM = wMm / 1000;
            dimOverride.overrideLengthM = hMm / 1000;
          } else if (preset.type === 'door' || preset.type === 'window') {
            const spanM = Math.max(wMm, hMm) / 1000;
            dimOverride.widthMm = Math.max(wMm, hMm);
            dimOverride.openingWidthM = Number(spanM.toFixed(2));
          }
        }

        results.push({
          sheetId: sheet.id,
          classificationId: preset.classificationId,
          componentType: preset.type,
          boqDivision: preset.boqDivision,
          memberMark: mark,
          label: `${preset.label} ${mark} [${ent.layer}]`,
          category: ent.layer,
          geometryType: 'count',
          points: [{ x: cx, y: cy }],
          box: [minX, minY, maxX, maxY],
          dimensions: { ...baseDims, ...dimOverride },
          source: 'imported',
        });
        continue;
      }

      if (resolvedTool === 'polygon') {
        if (ent.points.length < 3) continue;
        const mark = nextMark(preset.defaultMarkPrefix, preset.classificationId);
        results.push({
          sheetId: sheet.id,
          classificationId: preset.classificationId,
          componentType: preset.type,
          boqDivision: preset.boqDivision,
          memberMark: mark,
          label: `${preset.label} ${mark} [${ent.layer}]`,
          category: ent.layer,
          geometryType: 'polygon',
          points: ent.points.map((p) => ({ ...p })),
          dimensions: baseDims,
          source: 'imported',
        });
        continue;
      }

      // Linear (Beams, HCB Walls, Trusses, Linear openings)
      const pts =
        ent.closed && ent.points.length >= 3
          ? [...ent.points, { ...ent.points[0] }]
          : ent.points;
      const mark = nextMark(preset.defaultMarkPrefix, preset.classificationId);
      results.push({
        sheetId: sheet.id,
        classificationId: preset.classificationId,
        componentType: preset.type,
        boqDivision: preset.boqDivision,
        memberMark: mark,
        label: `${preset.label} ${mark} [${ent.layer}]`,
        category: ent.layer,
        geometryType: 'linear',
        points: pts.map((p) => ({ ...p })),
        dimensions: baseDims,
        source: 'imported',
      });
    }
  }

  return results;
}
