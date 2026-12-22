import { GridAxisItem, PlanSheet, Point, StructuralGridConfig } from '../types/takeoff';
import { distanceBetween, distToSegment, isPointInPolygon } from './geometry';

export interface ComputedGridAxis {
  id: string;
  label: string;
  spacingFromPrevM: number;
  ordinateM: number;
  ordinatePx: number;
  /** Start and end points of the grid line in sheet pixel coordinates */
  p1: Point;
  p2: Point;
  /** Bubble center coordinates at both ends of the grid line */
  bubbleStart: Point;
  bubbleEnd: Point;
}

export interface GridIntersection {
  key: string;
  xIndex: number;
  yIndex: number;
  xLabel: string;
  yLabel: string;
  point: Point;
}

export interface GridSpanCandidate {
  axisType: 'x' | 'y';
  axisLabel: string;
  fromLabel: string;
  toLabel: string;
  p1: Point;
  p2: Point;
  lengthM: number;
}

export interface GridBayCandidate {
  label: string;
  xFrom: string;
  xTo: string;
  yFrom: string;
  yTo: string;
  corners: [Point, Point, Point, Point];
  widthM: number;
  heightM: number;
  areaM2: number;
}

export interface ComputedGridGeometry {
  config: StructuralGridConfig;
  ppm: number;
  xAxes: ComputedGridAxis[];
  yAxes: ComputedGridAxis[];
  intersections: GridIntersection[];
  spans: GridSpanCandidate[];
  bays: GridBayCandidate[];
  xDir: Point;
  yDir: Point;
  totalWidthM: number;
  totalHeightM: number;
}

export function makeAlphabetLabel(idx: number): string {
  let n = idx;
  let res = '';
  do {
    res = String.fromCharCode(65 + (n % 26)) + res;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return res;
}

export function nextGridAxisLabel(axes: GridAxisItem[], kind: 'alpha' | 'numeric'): string {
  if (kind === 'alpha') {
    const last = axes[axes.length - 1]?.label?.trim() || '';
    if (/^[A-Z]$/.test(last) && last !== 'Z') {
      return String.fromCharCode(last.charCodeAt(0) + 1);
    }
    return makeAlphabetLabel(axes.length);
  }
  const lastNum = parseInt(axes[axes.length - 1]?.label || '', 10);
  if (Number.isFinite(lastNum)) return String(lastNum + 1);
  return String(axes.length + 1);
}

export function createUniformAxes(
  count: number,
  spacingM: number,
  kind: 'alpha' | 'numeric'
): GridAxisItem[] {
  const safeCount = Math.max(2, Math.min(20, Math.round(count)));
  const safeSpacing = Math.max(0.5, spacingM);
  const axes: GridAxisItem[] = [];
  for (let i = 0; i < safeCount; i++) {
    axes.push({
      id: `${kind}-${i}-${Date.now()}`,
      label: kind === 'alpha' ? makeAlphabetLabel(i) : String(i + 1),
      spacingFromPrevM: i === 0 ? 0 : safeSpacing,
    });
  }
  return axes;
}

export function createDefaultStructuralGrid(sheet: PlanSheet): StructuralGridConfig {
  const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 72;
  // Fit a sensible 4x4 grid centered on the sheet
  const defaultXSpacings = [0, 4.5, 5.0, 4.5];
  const defaultYSpacings = [0, 3.8, 4.2, 3.8];
  const totalWM = defaultXSpacings.reduce((a, b) => a + b, 0);
  const totalHM = defaultYSpacings.reduce((a, b) => a + b, 0);

  const originX = Math.max(120, Math.round((sheet.width - totalWM * ppm) / 2));
  const originY = Math.max(120, Math.round((sheet.height - totalHM * ppm) / 2));

  return {
    enabled: true,
    showCcDimensions: true,
    snapToGrid: true,
    originX,
    originY,
    rotationDeg: 0,
    xAxes: defaultXSpacings.map((s, idx) => ({
      id: `gx-${idx}`,
      label: makeAlphabetLabel(idx),
      spacingFromPrevM: s,
    })),
    yAxes: defaultYSpacings.map((s, idx) => ({
      id: `gy-${idx}`,
      label: String(idx + 1),
      spacingFromPrevM: s,
    })),
  };
}

export function computeGridGeometry(
  config: StructuralGridConfig,
  pixelsPerMeter: number | null
): ComputedGridGeometry {
  const ppm = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 72;
  const rad = ((config.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const xDir: Point = { x: cos, y: sin };
  const yDir: Point = config.yInvert ? { x: sin, y: -cos } : { x: -sin, y: cos };

  const toSheet = (localXM: number, localYM: number): Point => {
    const lx = localXM * ppm;
    const ly = localYM * ppm;
    return {
      x: config.originX + lx * xDir.x + ly * yDir.x,
      y: config.originY + lx * xDir.y + ly * yDir.y,
    };
  };

  // Compute cumulative ordinates in meters
  let accX = 0;
  const xOrds: number[] = config.xAxes.map((ax, i) => {
    if (i > 0) accX += Math.max(0.1, ax.spacingFromPrevM);
    return accX;
  });

  let accY = 0;
  const yOrds: number[] = config.yAxes.map((ax, i) => {
    if (i > 0) accY += Math.max(0.1, ax.spacingFromPrevM);
    return accY;
  });

  const totalWidthM = xOrds.length > 0 ? xOrds[xOrds.length - 1] : 0;
  const totalHeightM = yOrds.length > 0 ? yOrds[yOrds.length - 1] : 0;

  const overhangM = Math.max(1.4, Math.min(2.6, 84 / ppm));
  const bubbleOffsetM = overhangM + Math.max(0.45, 22 / ppm);

  const xAxes: ComputedGridAxis[] = config.xAxes.map((ax, i) => {
    const ox = xOrds[i];
    return {
      id: ax.id,
      label: ax.label,
      spacingFromPrevM: ax.spacingFromPrevM,
      ordinateM: ox,
      ordinatePx: ox * ppm,
      p1: toSheet(ox, -overhangM),
      p2: toSheet(ox, totalHeightM + overhangM),
      bubbleStart: toSheet(ox, -bubbleOffsetM),
      bubbleEnd: toSheet(ox, totalHeightM + bubbleOffsetM),
    };
  });

  const yAxes: ComputedGridAxis[] = config.yAxes.map((ax, i) => {
    const oy = yOrds[i];
    return {
      id: ax.id,
      label: ax.label,
      spacingFromPrevM: ax.spacingFromPrevM,
      ordinateM: oy,
      ordinatePx: oy * ppm,
      p1: toSheet(-overhangM, oy),
      p2: toSheet(totalWidthM + overhangM, oy),
      bubbleStart: toSheet(-bubbleOffsetM, oy),
      bubbleEnd: toSheet(totalWidthM + bubbleOffsetM, oy),
    };
  });

  const intersections: GridIntersection[] = [];
  for (let yi = 0; yi < yAxes.length; yi++) {
    for (let xi = 0; xi < xAxes.length; xi++) {
      intersections.push({
        key: `${xAxes[xi].label}-${yAxes[yi].label}`,
        xIndex: xi,
        yIndex: yi,
        xLabel: xAxes[xi].label,
        yLabel: yAxes[yi].label,
        point: toSheet(xAxes[xi].ordinateM, yAxes[yi].ordinateM),
      });
    }
  }

  const spans: GridSpanCandidate[] = [];
  // Horizontal spans along Y grid lines (between adjacent X axes)
  for (let yi = 0; yi < yAxes.length; yi++) {
    for (let xi = 0; xi < xAxes.length - 1; xi++) {
      const p1 = toSheet(xAxes[xi].ordinateM, yAxes[yi].ordinateM);
      const p2 = toSheet(xAxes[xi + 1].ordinateM, yAxes[yi].ordinateM);
      spans.push({
        axisType: 'y',
        axisLabel: yAxes[yi].label,
        fromLabel: xAxes[xi].label,
        toLabel: xAxes[xi + 1].label,
        p1,
        p2,
        lengthM: xAxes[xi + 1].ordinateM - xAxes[xi].ordinateM,
      });
    }
  }
  // Vertical spans along X grid lines (between adjacent Y axes)
  for (let xi = 0; xi < xAxes.length; xi++) {
    for (let yi = 0; yi < yAxes.length - 1; yi++) {
      const p1 = toSheet(xAxes[xi].ordinateM, yAxes[yi].ordinateM);
      const p2 = toSheet(xAxes[xi].ordinateM, yAxes[yi + 1].ordinateM);
      spans.push({
        axisType: 'x',
        axisLabel: xAxes[xi].label,
        fromLabel: yAxes[yi].label,
        toLabel: yAxes[yi + 1].label,
        p1,
        p2,
        lengthM: yAxes[yi + 1].ordinateM - yAxes[yi].ordinateM,
      });
    }
  }

  const bays: GridBayCandidate[] = [];
  for (let yi = 0; yi < yAxes.length - 1; yi++) {
    for (let xi = 0; xi < xAxes.length - 1; xi++) {
      const x0 = xAxes[xi].ordinateM;
      const x1 = xAxes[xi + 1].ordinateM;
      const y0 = yAxes[yi].ordinateM;
      const y1 = yAxes[yi + 1].ordinateM;
      const wM = x1 - x0;
      const hM = y1 - y0;
      bays.push({
        label: `Bay ${xAxes[xi].label}${xAxes[xi + 1].label}-${yAxes[yi].label}${yAxes[yi + 1].label}`,
        xFrom: xAxes[xi].label,
        xTo: xAxes[xi + 1].label,
        yFrom: yAxes[yi].label,
        yTo: yAxes[yi + 1].label,
        corners: [toSheet(x0, y0), toSheet(x1, y0), toSheet(x1, y1), toSheet(x0, y1)],
        widthM: wM,
        heightM: hM,
        areaM2: wM * hM,
      });
    }
  }

  return {
    config,
    ppm,
    xAxes,
    yAxes,
    intersections,
    spans,
    bays,
    xDir,
    yDir,
    totalWidthM,
    totalHeightM,
  };
}

export function findGridSnapTarget(
  cursor: Point,
  grid: ComputedGridGeometry,
  thresholdPx: number
): { point: Point; kind: 'grid-intersection' | 'grid-line'; label: string } | null {
  // 1. Priority: exact grid intersection
  let bestInter: GridIntersection | null = null;
  let bestDist = thresholdPx * 1.15;
  for (const inter of grid.intersections) {
    const d = distanceBetween(cursor, inter.point);
    if (d < bestDist) {
      bestDist = d;
      bestInter = inter;
    }
  }
  if (bestInter) {
    return {
      point: { ...bestInter.point },
      kind: 'grid-intersection',
      label: `GRID ${bestInter.key}`,
    };
  }

  // 2. Fallback: nearest grid axis line
  let bestLinePt: Point | null = null;
  let bestLineLabel = '';
  let bestLineDist = thresholdPx * 0.9;

  const checkAxis = (ax: ComputedGridAxis) => {
    const l2 = (ax.p1.x - ax.p2.x) ** 2 + (ax.p1.y - ax.p2.y) ** 2;
    if (l2 === 0) return;
    let t =
      ((cursor.x - ax.p1.x) * (ax.p2.x - ax.p1.x) +
        (cursor.y - ax.p1.y) * (ax.p2.y - ax.p1.y)) /
      l2;
    t = Math.max(0, Math.min(1, t));
    const proj = {
      x: ax.p1.x + t * (ax.p2.x - ax.p1.x),
      y: ax.p1.y + t * (ax.p2.y - ax.p1.y),
    };
    const d = distanceBetween(cursor, proj);
    if (d < bestLineDist) {
      bestLineDist = d;
      bestLinePt = proj;
      bestLineLabel = `AXIS ${ax.label}`;
    }
  };

  for (const ax of grid.xAxes) checkAxis(ax);
  for (const ax of grid.yAxes) checkAxis(ax);

  if (bestLinePt) {
    return {
      point: bestLinePt,
      kind: 'grid-line',
      label: bestLineLabel,
    };
  }

  return null;
}

export function findNearestGridSpan(
  cursor: Point,
  grid: ComputedGridGeometry,
  maxDistPx: number
): GridSpanCandidate | null {
  let best: GridSpanCandidate | null = null;
  let bestDist = maxDistPx;
  for (const span of grid.spans) {
    const d = distToSegment(cursor, span.p1, span.p2);
    if (d < bestDist) {
      bestDist = d;
      best = span;
    }
  }
  return best;
}

export function findGridBayAtPoint(
  cursor: Point,
  grid: ComputedGridGeometry
): GridBayCandidate | null {
  for (const bay of grid.bays) {
    if (isPointInPolygon(cursor, bay.corners)) {
      return bay;
    }
  }
  return null;
}

export function findGridIntersectionsInBox(
  p1: Point,
  p2: Point,
  grid: ComputedGridGeometry
): GridIntersection[] {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);
  return grid.intersections.filter(
    (inter) =>
      inter.point.x >= minX &&
      inter.point.x <= maxX &&
      inter.point.y >= minY &&
      inter.point.y <= maxY
  );
}

export interface ResolvedFirstGridXY {
  origin: Point;
  rotationDeg: number;
  yInvert: boolean;
  xDir: Point;
  yDir: Point;
  xPoint: Point;
  yOrthoPoint: Point;
  oppositeCorner: Point;
  xSpacingM: number;
  ySpacingM: number;
}

export function resolveFirstGridXYFrame(
  origin: Point,
  xTarget: Point,
  yTarget: Point | null,
  pixelsPerMeter: number | null
): ResolvedFirstGridXY | null {
  const ppm = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 72;
  const dx = xTarget.x - origin.x;
  const dy = xTarget.y - origin.y;
  const xDistPx = Math.hypot(dx, dy);
  if (xDistPx < 4) return null;

  const xDir: Point = { x: dx / xDistPx, y: dy / xDistPx };
  const rotationDeg = Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(2));
  const xSpacingM = Math.max(0.2, Number((xDistPx / ppm).toFixed(2)));

  // Orthogonal unit vector candidates: CW (+90° screen down) vs CCW (-90° screen up)
  const vCW: Point = { x: -xDir.y, y: xDir.x };
  let yInvert = false;
  let yDistPx = xDistPx;

  if (yTarget) {
    const vx = yTarget.x - origin.x;
    const vy = yTarget.y - origin.y;
    const projCW = vx * vCW.x + vy * vCW.y;
    yInvert = projCW < 0;
    yDistPx = Math.max(12, Math.abs(projCW));
  }

  const yDir: Point = yInvert ? { x: xDir.y, y: -xDir.x } : vCW;
  const ySpacingM = Math.max(0.2, Number((yDistPx / ppm).toFixed(2)));
  const yOrthoPoint: Point = {
    x: origin.x + yDir.x * yDistPx,
    y: origin.y + yDir.y * yDistPx,
  };
  const oppositeCorner: Point = {
    x: xTarget.x + yDir.x * yDistPx,
    y: xTarget.y + yDir.y * yDistPx,
  };

  return {
    origin,
    rotationDeg,
    yInvert,
    xDir,
    yDir,
    xPoint: xTarget,
    yOrthoPoint,
    oppositeCorner,
    xSpacingM,
    ySpacingM,
  };
}

export interface GridExtensionPreview {
  axisType: 'xAxes' | 'yAxes';
  nextLabel: string;
  spacingM: number;
  p1: Point;
  p2: Point;
  bubblePoint: Point;
  prevAnchor: Point;
  newAnchor: Point;
}

export function computeGridExtensionCandidate(
  cursor: Point,
  grid: ComputedGridGeometry
): GridExtensionPreview | null {
  const { config, ppm, xDir, yDir, totalWidthM, totalHeightM } = grid;
  const dxPx = cursor.x - config.originX;
  const dyPx = cursor.y - config.originY;

  const localXM = (dxPx * xDir.x + dyPx * xDir.y) / ppm;
  const localYM = (dxPx * yDir.x + dyPx * yDir.y) / ppm;

  const deltaX = localXM - totalWidthM;
  const deltaY = localYM - totalHeightM;

  if (deltaX < 0.25 && deltaY < 0.25) return null;

  const overhangM = Math.max(1.4, Math.min(2.6, 84 / ppm));
  const bubbleOffsetM = overhangM + Math.max(0.45, 22 / ppm);

  const toSheet = (lxM: number, lyM: number): Point => ({
    x: config.originX + lxM * ppm * xDir.x + lyM * ppm * yDir.x,
    y: config.originY + lxM * ppm * xDir.y + lyM * ppm * yDir.y,
  });

  if (deltaX >= deltaY && deltaX >= 0.25) {
    const spacingM = Number(deltaX.toFixed(2));
    return {
      axisType: 'xAxes',
      nextLabel: nextGridAxisLabel(config.xAxes, 'alpha'),
      spacingM,
      p1: toSheet(localXM, -overhangM),
      p2: toSheet(localXM, totalHeightM + overhangM),
      bubblePoint: toSheet(localXM, -bubbleOffsetM),
      prevAnchor: toSheet(totalWidthM, 0),
      newAnchor: toSheet(localXM, 0),
    };
  }

  if (deltaY >= 0.25) {
    const spacingM = Number(deltaY.toFixed(2));
    return {
      axisType: 'yAxes',
      nextLabel: nextGridAxisLabel(config.yAxes, 'numeric'),
      spacingM,
      p1: toSheet(-overhangM, localYM),
      p2: toSheet(totalWidthM + overhangM, localYM),
      bubblePoint: toSheet(-bubbleOffsetM, localYM),
      prevAnchor: toSheet(0, totalHeightM),
      newAnchor: toSheet(0, localYM),
    };
  }

  return null;
}

export interface GridAxisHit {
  axisType: 'xAxes' | 'yAxes';
  index: number;
  label: string;
  isBubble: boolean;
}

export function hitTestGridAxis(
  pt: Point,
  grid: ComputedGridGeometry,
  lineThresholdPx: number,
  bubbleRadiusPx: number,
  bubblesOnly = false
): GridAxisHit | null {
  // 1. Check circular end bubbles first so they are always easy to grab
  for (let i = 0; i < grid.xAxes.length; i++) {
    const ax = grid.xAxes[i];
    if (
      distanceBetween(pt, ax.bubbleStart) <= bubbleRadiusPx ||
      distanceBetween(pt, ax.bubbleEnd) <= bubbleRadiusPx
    ) {
      return { axisType: 'xAxes', index: i, label: ax.label, isBubble: true };
    }
  }
  for (let i = 0; i < grid.yAxes.length; i++) {
    const ax = grid.yAxes[i];
    if (
      distanceBetween(pt, ax.bubbleStart) <= bubbleRadiusPx ||
      distanceBetween(pt, ax.bubbleEnd) <= bubbleRadiusPx
    ) {
      return { axisType: 'yAxes', index: i, label: ax.label, isBubble: true };
    }
  }

  if (bubblesOnly) return null;

  // 2. Check axis lines (closest line within threshold)
  let best: GridAxisHit | null = null;
  let bestDist = lineThresholdPx;

  for (let i = 0; i < grid.xAxes.length; i++) {
    const ax = grid.xAxes[i];
    const d = distToSegment(pt, ax.p1, ax.p2);
    if (d < bestDist) {
      bestDist = d;
      best = { axisType: 'xAxes', index: i, label: ax.label, isBubble: false };
    }
  }
  for (let i = 0; i < grid.yAxes.length; i++) {
    const ax = grid.yAxes[i];
    const d = distToSegment(pt, ax.p1, ax.p2);
    if (d < bestDist) {
      bestDist = d;
      best = { axisType: 'yAxes', index: i, label: ax.label, isBubble: false };
    }
  }

  return best;
}

export function moveGridAxisToPoint(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  index: number,
  targetPt: Point,
  pixelsPerMeter: number | null,
  moveWholeGrid = false
): StructuralGridConfig {
  const ppm = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 72;
  const rad = ((config.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xDir: Point = { x: cos, y: sin };
  const yDir: Point = config.yInvert ? { x: sin, y: -cos } : { x: -sin, y: cos };
  const dir = axisType === 'xAxes' ? xDir : yDir;

  const axes = [...config[axisType]];
  if (index < 0 || index >= axes.length) return config;

  let acc = 0;
  const ords = axes.map((ax, i) => {
    if (i > 0) acc += Math.max(0.1, ax.spacingFromPrevM);
    return acc;
  });

  const rawOrdM =
    ((targetPt.x - config.originX) * dir.x + (targetPt.y - config.originY) * dir.y) / ppm;

  if (moveWholeGrid) {
    const deltaM = rawOrdM - ords[index];
    const deltaPx = deltaM * ppm;
    return {
      ...config,
      originX: config.originX + dir.x * deltaPx,
      originY: config.originY + dir.y * deltaPx,
    };
  }

  const minGapM = 0.2;

  // Moving the first axis (A or 1): shifts origin & adjusts bay 0->1 while keeping axes 1..N stationary
  if (index === 0) {
    if (axes.length <= 1) {
      const deltaPx = rawOrdM * ppm;
      return {
        ...config,
        originX: config.originX + dir.x * deltaPx,
        originY: config.originY + dir.y * deltaPx,
      };
    }
    const maxShiftM = ords[1] - minGapM;
    const clampedDeltaM = Math.min(rawOrdM, maxShiftM);
    const roundedDeltaM = Number(clampedDeltaM.toFixed(2));
    const deltaPx = roundedDeltaM * ppm;
    axes[1] = {
      ...axes[1],
      spacingFromPrevM: Number((ords[1] - roundedDeltaM).toFixed(2)),
    };
    return {
      ...config,
      originX: config.originX + dir.x * deltaPx,
      originY: config.originY + dir.y * deltaPx,
      [axisType]: axes,
    };
  }

  // Moving an interior or end axis (index > 0): updates adjacent C/C values while keeping neighbors anchored
  const prevOrdM = ords[index - 1];
  const minOrdM = prevOrdM + minGapM;
  const maxOrdM = index < axes.length - 1 ? ords[index + 1] - minGapM : Infinity;
  const clampedOrdM = Math.max(minOrdM, Math.min(maxOrdM, rawOrdM));

  const newPrevSpacingM = Number((clampedOrdM - prevOrdM).toFixed(2));
  const actualOrdM = prevOrdM + newPrevSpacingM;

  axes[index] = {
    ...axes[index],
    spacingFromPrevM: newPrevSpacingM,
  };

  if (index < axes.length - 1) {
    axes[index + 1] = {
      ...axes[index + 1],
      spacingFromPrevM: Math.max(minGapM, Number((ords[index + 1] - actualOrdM).toFixed(2))),
    };
  }

  return {
    ...config,
    [axisType]: axes,
  };
}

/**
 * Rescales grid C/C spacings when the sheet's pixelsPerMeter changes so that
 * every grid axis stays locked to its exact pixel position on the PDF drawing.
 */
export function rescaleStructuralGridForScale(
  config: StructuralGridConfig,
  oldPixelsPerMeter: number | null,
  newPixelsPerMeter: number
): StructuralGridConfig {
  const oldPpm = oldPixelsPerMeter && oldPixelsPerMeter > 0 ? oldPixelsPerMeter : 72;
  if (!Number.isFinite(newPixelsPerMeter) || newPixelsPerMeter <= 0) return config;
  if (Math.abs(oldPpm - newPixelsPerMeter) < 1e-6) return config;

  const ratio = oldPpm / newPixelsPerMeter;
  const rescaleAxes = (axes: GridAxisItem[]): GridAxisItem[] =>
    axes.map((ax, idx) =>
      idx === 0
        ? { ...ax, spacingFromPrevM: 0 }
        : {
            ...ax,
            spacingFromPrevM: Math.max(0.05, Number((ax.spacingFromPrevM * ratio).toFixed(3))),
          }
    );

  return {
    ...config,
    xAxes: rescaleAxes(config.xAxes),
    yAxes: rescaleAxes(config.yAxes),
  };
}

export interface AxisPairSpanMeasurement {
  axisType: 'xAxes' | 'yAxes';
  fromIndex: number;
  toIndex: number;
  fromLabel: string;
  toLabel: string;
  pixelDist: number;
  currentMeters: number;
  p1: Point;
  p2: Point;
}

export function computeAxisPairSpanPx(
  config: StructuralGridConfig,
  pixelsPerMeter: number | null,
  axisType: 'xAxes' | 'yAxes',
  fromIndex: number,
  toIndex: number
): AxisPairSpanMeasurement | null {
  const geom = computeGridGeometry(config, pixelsPerMeter);
  const axes = axisType === 'xAxes' ? geom.xAxes : geom.yAxes;
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= axes.length ||
    toIndex >= axes.length ||
    fromIndex === toIndex
  ) {
    return null;
  }

  const i0 = Math.min(fromIndex, toIndex);
  const i1 = Math.max(fromIndex, toIndex);
  const a0 = axes[i0];
  const a1 = axes[i1];
  const pixelDist = Math.abs(a1.ordinatePx - a0.ordinatePx);
  const currentMeters = Math.abs(a1.ordinateM - a0.ordinateM);

  const p1 =
    axisType === 'xAxes'
      ? geom.intersections.find((it) => it.xIndex === i0 && it.yIndex === 0)?.point ?? a0.p1
      : geom.intersections.find((it) => it.xIndex === 0 && it.yIndex === i0)?.point ?? a0.p1;
  const p2 =
    axisType === 'xAxes'
      ? geom.intersections.find((it) => it.xIndex === i1 && it.yIndex === 0)?.point ?? a1.p1
      : geom.intersections.find((it) => it.xIndex === 0 && it.yIndex === i1)?.point ?? a1.p1;

  return {
    axisType,
    fromIndex: i0,
    toIndex: i1,
    fromLabel: a0.label,
    toLabel: a1.label,
    pixelDist,
    currentMeters,
    p1,
    p2,
  };
}

/**
 * Removes a single structural grid axis while keeping every remaining axis
 * locked at its exact physical coordinate on the drawing sheet.
 */
export function removeGridAxis(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  index: number,
  pixelsPerMeter: number | null
): StructuralGridConfig {
  const axes = [...config[axisType]];
  if (axes.length <= 1 || index < 0 || index >= axes.length) {
    return config;
  }

  const ppm = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 72;
  const rad = ((config.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xDir: Point = { x: cos, y: sin };
  const yDir: Point = config.yInvert ? { x: sin, y: -cos } : { x: -sin, y: cos };
  const dir = axisType === 'xAxes' ? xDir : yDir;

  if (index === 0) {
    const shiftM = Math.max(0.1, axes[1].spacingFromPrevM);
    const remaining = axes.slice(1).map((ax, i) =>
      i === 0 ? { ...ax, spacingFromPrevM: 0 } : ax
    );
    return {
      ...config,
      originX: Number((config.originX + dir.x * shiftM * ppm).toFixed(2)),
      originY: Number((config.originY + dir.y * shiftM * ppm).toFixed(2)),
      [axisType]: remaining,
    };
  }

  if (index < axes.length - 1) {
    const mergedSpacing = Number(
      (Math.max(0.1, axes[index].spacingFromPrevM) + Math.max(0.1, axes[index + 1].spacingFromPrevM)).toFixed(3)
    );
    axes[index + 1] = {
      ...axes[index + 1],
      spacingFromPrevM: mergedSpacing,
    };
  }

  axes.splice(index, 1);
  return {
    ...config,
    [axisType]: axes,
  };
}

export function renameGridAxis(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  index: number,
  label: string
): StructuralGridConfig {
  const trimmed = label.trim();
  if (!trimmed || index < 0 || index >= config[axisType].length) return config;
  const axes = config[axisType].map((ax, i) => (i === index ? { ...ax, label: trimmed } : ax));
  return {
    ...config,
    [axisType]: axes,
  };
}

export function renumberGridAxes(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  mode: 'alpha' | 'numeric' | 'prefix',
  prefix = 'A',
  startNumber = 1
): StructuralGridConfig {
  const safePrefix = prefix.trim() || (axisType === 'xAxes' ? 'X' : 'Y');
  const safeStart = Number.isFinite(startNumber) ? Math.round(startNumber) : 1;
  const axes = config[axisType].map((ax, i) => {
    let label: string;
    if (mode === 'alpha') {
      label = makeAlphabetLabel(Math.max(0, safeStart - 1) + i);
    } else if (mode === 'numeric') {
      label = String(safeStart + i);
    } else {
      label = `${safePrefix}${safeStart + i}`;
    }
    return { ...ax, label };
  });
  return {
    ...config,
    [axisType]: axes,
  };
}

export function updateGridAxisSpacing(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  index: number,
  spacingM: number
): StructuralGridConfig {
  if (index <= 0 || index >= config[axisType].length || !Number.isFinite(spacingM) || spacingM <= 0) {
    return config;
  }
  const safeSpacing = Math.max(0.1, Number(spacingM.toFixed(3)));
  const axes = config[axisType].map((ax, i) =>
    i === index ? { ...ax, spacingFromPrevM: safeSpacing } : ax
  );
  return {
    ...config,
    [axisType]: axes,
  };
}

export function insertGridAxisAfter(
  config: StructuralGridConfig,
  axisType: 'xAxes' | 'yAxes',
  index: number
): StructuralGridConfig {
  const axes = [...config[axisType]];
  if (index < 0 || index >= axes.length) return config;

  const kind = axisType === 'xAxes' ? 'alpha' : 'numeric';
  const baseLabel = axes[index].label;
  const stamp = Date.now();

  if (index < axes.length - 1) {
    // Split existing bay in half so downstream axes stay anchored
    const bayM = Math.max(0.2, axes[index + 1].spacingFromPrevM);
    const halfA = Math.max(0.1, Number((bayM / 2).toFixed(3)));
    const halfB = Math.max(0.1, Number((bayM - halfA).toFixed(3)));
    const candidateLabel = `${baseLabel}'`;
    const newAxis: GridAxisItem = {
      id: `${axisType}-${stamp}`,
      label: candidateLabel,
      spacingFromPrevM: halfA,
    };
    axes[index + 1] = {
      ...axes[index + 1],
      spacingFromPrevM: halfB,
    };
    axes.splice(index + 1, 0, newAxis);
  } else {
    // Append new axis at the end using previous bay spacing or 4.0m
    const defaultBay = axes.length > 1 ? Math.max(0.5, axes[axes.length - 1].spacingFromPrevM) : 4.0;
    const newAxis: GridAxisItem = {
      id: `${axisType}-${stamp}`,
      label: nextGridAxisLabel(axes, kind),
      spacingFromPrevM: Number(defaultBay.toFixed(3)),
    };
    axes.push(newAxis);
  }

  return {
    ...config,
    [axisType]: axes,
  };
}


