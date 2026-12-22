import {
  BoqDivision,
  BoqRateConfig,
  isBeamComponentType,
  PlanSheet,
  Point,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Shoelace formula for polygon area in square pixels */
export function polygonAreaPx(points: Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) / 2;
}

/** Perimeter for closed polygon or total length for open polyline in pixels */
export function pathLengthPx(points: Point[], closed: boolean): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += distanceBetween(points[i], points[i + 1]);
  }
  if (closed && points.length >= 3) {
    total += distanceBetween(points[points.length - 1], points[0]);
  }
  return total;
}

export function polygonCentroid(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

export interface ComputedMetrics {
  areaM2: number;
  perimeterM: number;
  wallAreaM2: number;
  volumeM3: number;
  formworkM2: number;
  openingAreaM2: number;
  count: number;
  timesing: number;
  rawLengthM: number;
  rawWidthM: number;
  pixelLength: number;
  pixelArea: number;
}

/** Snap cursor to 90-degree horizontal or vertical axis relative to previous point */
export function snapOrthogonalPoint(prev: Point, target: Point): Point {
  const dx = Math.abs(target.x - prev.x);
  const dy = Math.abs(target.y - prev.y);
  return dx >= dy ? { x: target.x, y: prev.y } : { x: prev.x, y: target.y };
}

/** Snap cursor to regular CAD grid spacing */
export function snapToGridPoint(pt: Point, gridSpacingPx: number): Point {
  if (!gridSpacingPx || gridSpacingPx <= 0) return pt;
  return {
    x: Math.round(pt.x / gridSpacingPx) * gridSpacingPx,
    y: Math.round(pt.y / gridSpacingPx) * gridSpacingPx,
  };
}

/** Build 4-corner polygon from two opposite corners */
export function createRectanglePolygonPoints(p1: Point, p2: Point): Point[] {
  const x1 = Math.min(p1.x, p2.x);
  const y1 = Math.min(p1.y, p2.y);
  const x2 = Math.max(p1.x, p2.x);
  const y2 = Math.max(p1.y, p2.y);
  return [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ];
}

/** Approximate a circle as a smooth 24-vertex CAD polygon */
export function createCirclePolygonPoints(
  center: Point,
  radiusPx: number,
  segments = 24
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push({
      x: center.x + radiusPx * Math.cos(theta),
      y: center.y + radiusPx * Math.sin(theta),
    });
  }
  return pts;
}

/** Compute CAD angle in degrees (0° = East, 90° = North/Up, 0..360) */
export function computeAngleDegrees(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = a.y - b.y; // Invert screen Y so Up is +90° like CAD
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/** Project a point from anchor along cursor direction (or ortho axis) by exact pixel distance */
export function projectPointByDistance(
  anchor: Point,
  cursor: Point,
  distancePx: number,
  ortho: boolean
): Point {
  const target = ortho ? snapOrthogonalPoint(anchor, cursor) : cursor;
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return { x: anchor.x + distancePx, y: anchor.y };
  }
  return {
    x: anchor.x + (dx / len) * distancePx,
    y: anchor.y + (dy / len) * distancePx,
  };
}

export type SnapKind = 'vertex' | 'midpoint' | 'edge' | 'start';

/** Find closest vertex, midpoint, or edge point on existing sheet items, CAD entities, or draft start point */
export function findSnapTarget(
  cursor: Point,
  items: TakeoffItem[],
  draftPoints: Point[],
  thresholdPx: number,
  excludeItemId?: string | null,
  cadSnap?: {
    polylines: Array<{ points: Point[]; closed: boolean }>;
    points: Point[];
  } | null
): { point: Point; kind: SnapKind } | null {
  // 1. Draft polygon start vertex gets priority if closing
  if (draftPoints.length >= 3) {
    if (distanceBetween(cursor, draftPoints[0]) <= thresholdPx * 1.2) {
      return { point: { ...draftPoints[0] }, kind: 'start' };
    }
  }

  // 2. Existing vertices across all visible items + CAD vector endpoints/centers (Endpoint snap)
  let bestVertex: Point | null = null;
  let bestVertexDist = thresholdPx;
  for (const item of items) {
    if (excludeItemId && item.id === excludeItemId) continue;
    for (const p of item.points) {
      const d = distanceBetween(cursor, p);
      if (d < bestVertexDist) {
        bestVertexDist = d;
        bestVertex = p;
      }
    }
  }
  if (cadSnap) {
    for (const p of cadSnap.points) {
      const d = distanceBetween(cursor, p);
      if (d < bestVertexDist) {
        bestVertexDist = d;
        bestVertex = p;
      }
    }
    for (const poly of cadSnap.polylines) {
      for (const p of poly.points) {
        const d = distanceBetween(cursor, p);
        if (d < bestVertexDist) {
          bestVertexDist = d;
          bestVertex = p;
        }
      }
    }
  }
  if (bestVertex) {
    return { point: { ...bestVertex }, kind: 'vertex' };
  }

  // 3. Existing polygon / linear / CAD edge midpoints (Midpoint OSNAP)
  let bestMid: Point | null = null;
  let bestMidDist = thresholdPx * 0.95;
  for (const item of items) {
    if (excludeItemId && item.id === excludeItemId) continue;
    if (item.geometryType === 'count' || item.points.length < 2) continue;
    const closed = item.geometryType === 'polygon';
    const edgeCount = closed ? item.points.length : item.points.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const v = item.points[i];
      const w = item.points[(i + 1) % item.points.length];
      const mid = { x: (v.x + w.x) / 2, y: (v.y + w.y) / 2 };
      const d = distanceBetween(cursor, mid);
      if (d < bestMidDist) {
        bestMidDist = d;
        bestMid = mid;
      }
    }
  }
  if (cadSnap) {
    for (const poly of cadSnap.polylines) {
      if (poly.points.length < 2) continue;
      const edgeCount = poly.closed ? poly.points.length : poly.points.length - 1;
      for (let i = 0; i < edgeCount; i++) {
        const v = poly.points[i];
        const w = poly.points[(i + 1) % poly.points.length];
        const mid = { x: (v.x + w.x) / 2, y: (v.y + w.y) / 2 };
        const d = distanceBetween(cursor, mid);
        if (d < bestMidDist) {
          bestMidDist = d;
          bestMid = mid;
        }
      }
    }
  }
  if (bestMid) {
    return { point: bestMid, kind: 'midpoint' };
  }

  // 4. Existing polygon / linear / CAD edges (Nearest / Perpendicular edge snap)
  let bestEdgePt: Point | null = null;
  let bestEdgeDist = thresholdPx * 0.85;
  for (const item of items) {
    if (excludeItemId && item.id === excludeItemId) continue;
    if (item.geometryType === 'count' || item.points.length < 2) continue;
    const closed = item.geometryType === 'polygon';
    const edgeCount = closed ? item.points.length : item.points.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const v = item.points[i];
      const w = item.points[(i + 1) % item.points.length];
      const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
      if (l2 === 0) continue;
      let t = ((cursor.x - v.x) * (w.x - v.x) + (cursor.y - v.y) * (w.y - v.y)) / l2;
      t = Math.max(0, Math.min(1, t));
      const proj = { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) };
      const d = distanceBetween(cursor, proj);
      if (d < bestEdgeDist) {
        bestEdgeDist = d;
        bestEdgePt = proj;
      }
    }
  }
  if (cadSnap) {
    for (const poly of cadSnap.polylines) {
      if (poly.points.length < 2) continue;
      const edgeCount = poly.closed ? poly.points.length : poly.points.length - 1;
      for (let i = 0; i < edgeCount; i++) {
        const v = poly.points[i];
        const w = poly.points[(i + 1) % poly.points.length];
        const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
        if (l2 === 0) continue;
        let t = ((cursor.x - v.x) * (w.x - v.x) + (cursor.y - v.y) * (w.y - v.y)) / l2;
        t = Math.max(0, Math.min(1, t));
        const proj = { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) };
        const d = distanceBetween(cursor, proj);
        if (d < bestEdgeDist) {
          bestEdgeDist = d;
          bestEdgePt = proj;
        }
      }
    }
  }
  if (bestEdgePt) {
    return { point: bestEdgePt, kind: 'edge' };
  }

  return null;
}

export function computeItemMetrics(
  item: TakeoffItem,
  pixelsPerMeter: number | null,
  wallHeightMeters: number,
  defaultDepthM = 0.15
): ComputedMetrics {
  const scale = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : null;
  const dims = item.dimensions || {};
  const timesing = Math.max(1, dims.timesing ?? 1);

  const widthFromMm = dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined;
  const depthFromMm = dims.depthMm && dims.depthMm > 0 ? dims.depthMm / 1000 : undefined;
  const thicknessFromMm =
    dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm / 1000 : undefined;

  const isWallType =
    item.componentType === 'hcb-wall' || item.classificationId === 'cls-partition-walls';
  const isShearWallType =
    item.componentType === 'shear-wall' || item.classificationId === 'cls-shear-walls';
  const isLiftCoreType =
    item.componentType === 'lift-core' || item.classificationId === 'cls-lift-cores';
  const isStairType =
    item.componentType === 'stair' || item.classificationId === 'cls-stairs';
  const isSlabType =
    item.componentType === 'slab' ||
    isStairType ||
    (item.componentType === undefined && item.classificationId === 'cls-slabs' && item.geometryType === 'polygon');
  const isFootingType =
    item.componentType === 'footing' || item.classificationId === 'cls-footings';
  const isBeamType =
    isBeamComponentType(item.componentType) ||
    (!isShearWallType &&
      !isLiftCoreType &&
      !isStairType &&
      item.geometryType === 'linear' &&
      (item.classificationId === 'cls-beams' ||
        item.classificationId === 'cls-grade-beams' ||
        item.classificationId === 'cls-slabs' ||
        item.boqDivision === 'Substructure / Superstructure Concrete'));
  const isTrussType = item.componentType === 'truss';
  const isRoofingType =
    item.componentType === 'roofing' ||
    (item.componentType === undefined &&
      item.classificationId === 'cls-roof-truss' &&
      item.geometryType === 'polygon');
  const isColumnType =
    item.componentType === 'column' ||
    (item.componentType === undefined && item.classificationId === 'cls-columns');
  const isDoorType = item.componentType === 'door' || item.classificationId === 'cls-doors';
  const isWindowType = item.componentType === 'window' || item.classificationId === 'cls-windows';
  void isLiftCoreType;
  void isShearWallType;

  const pitchDeg = Math.max(0, Math.min(75, dims.roofPitchDeg ?? 18));
  const slopeFactor =
    dims.roofSlopeFactor && dims.roofSlopeFactor >= 1
      ? dims.roofSlopeFactor
      : 1 / Math.max(0.25, Math.cos((pitchDeg * Math.PI) / 180));

  const optOpenW = dims.openingWidthM && dims.openingWidthM > 0 ? dims.openingWidthM : undefined;
  const optOpenH = dims.openingHeightM && dims.openingHeightM > 0 ? dims.openingHeightM : undefined;

  if (item.geometryType === 'polygon') {
    const pixelArea = polygonAreaPx(item.points);
    const pixelLength = pathLengthPx(item.points, true);
    const measuredArea = scale ? pixelArea / (scale * scale) : 0;
    const baseArea = dims.overrideAreaM2 ?? measuredArea;
    const basePerimeter = dims.overrideLengthM ?? (scale ? pixelLength / scale : 0);

    // Fix: Door / Window traced as Rectangle or Polygon on plan
    if (isDoorType || isWindowType) {
      const defaultW = isDoorType ? 0.9 : 1.5;
      const defaultH = isDoorType ? 2.1 : 1.2;
      const xs = item.points.map((p) => p.x);
      const ys = item.points.map((p) => p.y);
      const spanPx =
        item.points.length >= 2
          ? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
          : 0;
      const measuredSpanM = scale && spanPx > 0 ? spanPx / scale : 0;
      const openW =
        dims.overrideLengthM ??
        (measuredSpanM > 0.15 ? measuredSpanM : undefined) ??
        optOpenW ??
        widthFromMm ??
        defaultW;
      const openH = optOpenH ?? depthFromMm ?? defaultH;
      const singleOpeningArea =
        dims.overrideAreaM2 && dims.overrideAreaM2 > 0 ? dims.overrideAreaM2 : openW * openH;
      return {
        areaM2: 0,
        perimeterM: openW * timesing,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2: singleOpeningArea * timesing,
        count: timesing,
        timesing,
        rawLengthM: openW,
        rawWidthM: openH,
        pixelLength,
        pixelArea,
      };
    }

    if (isRoofingType) {
      const slopedAreaM2 = baseArea * slopeFactor * timesing;
      return {
        areaM2: slopedAreaM2,
        perimeterM: basePerimeter * timesing,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: basePerimeter,
        rawWidthM: baseArea,
        pixelLength,
        pixelArea,
      };
    }

    if (isTrussType) {
      return {
        areaM2: baseArea * timesing,
        perimeterM: basePerimeter * timesing,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: basePerimeter,
        rawWidthM: 0,
        pixelLength,
        pixelArea,
      };
    }

    const effectiveThickness =
      thicknessFromMm ??
      (isSlabType || isFootingType ? depthFromMm : undefined) ??
      dims.memberDepthM ??
      defaultDepthM;

    const effectiveWallH =
      depthFromMm ?? dims.memberDepthM ?? (wallHeightMeters > 0 ? wallHeightMeters : 2.8);

    const areaM2 = baseArea * timesing;
    const perimeterM = basePerimeter * timesing;
    const wallAreaM2 =
      isWallType || item.componentType === 'room-finish' || item.boqDivision === 'Finishing'
        ? perimeterM * effectiveWallH
        : wallHeightMeters > 0
        ? perimeterM * wallHeightMeters
        : 0;

    const isConcretePolygon =
      isSlabType ||
      isFootingType ||
      isLiftCoreType ||
      isStairType ||
      isShearWallType ||
      item.componentType === 'custom' ||
      item.boqDivision === 'Substructure / Superstructure Concrete';

    const volumeM3 = isConcretePolygon && effectiveThickness > 0
      ? isLiftCoreType
        ? perimeterM * Math.max(0.15, widthFromMm ?? thicknessFromMm ?? 0.25) * effectiveWallH
        : isStairType
        ? areaM2 * effectiveThickness * 1.35 // inclined waist + steps allowance
        : areaM2 * effectiveThickness
      : 0;
    const formworkM2 = isFootingType
      ? perimeterM * Math.max(0, effectiveThickness)
      : isLiftCoreType
      ? perimeterM * effectiveWallH * 2
      : isStairType
      ? areaM2 * 1.25 + perimeterM * effectiveThickness
      : isConcretePolygon
      ? (baseArea + basePerimeter * Math.max(0, effectiveThickness)) * timesing
      : 0;

    return {
      areaM2,
      perimeterM,
      wallAreaM2,
      volumeM3,
      formworkM2,
      openingAreaM2: 0,
      count: timesing,
      timesing,
      rawLengthM: basePerimeter,
      rawWidthM: 0,
      pixelLength,
      pixelArea,
    };
  }

  if (item.geometryType === 'linear') {
    const pixelLength = pathLengthPx(item.points, false);
    const measuredLength = scale ? pixelLength / scale : 0;
    const baseLength = dims.overrideLengthM ?? measuredLength;
    const perimeterM = baseLength * timesing;

    // Fix: Door / Window traced jamb-to-jamb as Linear opening
    if (isDoorType || isWindowType) {
      const defaultW = isDoorType ? 0.9 : 1.5;
      const defaultH = isDoorType ? 2.1 : 1.2;
      const openW =
        dims.overrideLengthM ??
        (measuredLength > 0.15 ? measuredLength : undefined) ??
        optOpenW ??
        widthFromMm ??
        defaultW;
      const openH = optOpenH ?? depthFromMm ?? defaultH;
      const openingAreaM2 = openW * openH * timesing;
      return {
        areaM2: 0,
        perimeterM: openW * timesing,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2,
        count: timesing,
        timesing,
        rawLengthM: openW,
        rawWidthM: openH,
        pixelLength,
        pixelArea: 0,
      };
    }

    if (isTrussType) {
      const trussW = widthFromMm ?? dims.overrideWidthM ?? 0.1;
      return {
        areaM2: 0,
        perimeterM,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: baseLength,
        rawWidthM: trussW,
        pixelLength,
        pixelArea: 0,
      };
    }

    if (isRoofingType) {
      const coverW = widthFromMm ?? dims.overrideWidthM ?? 1.0;
      const planArea = baseLength * coverW;
      return {
        areaM2: planArea * slopeFactor * timesing,
        perimeterM,
        wallAreaM2: 0,
        volumeM3: 0,
        formworkM2: 0,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: baseLength,
        rawWidthM: planArea,
        pixelLength,
        pixelArea: 0,
      };
    }

    if (isShearWallType || isLiftCoreType) {
      const wallT = thicknessFromMm ?? widthFromMm ?? dims.overrideWidthM ?? (isLiftCoreType ? 0.25 : 0.2);
      const wallH = depthFromMm ?? dims.memberDepthM ?? (wallHeightMeters > 0 ? wallHeightMeters : 3.0);
      const wallAreaM2 = perimeterM * wallH;
      const volumeM3 = wallAreaM2 * wallT;
      const formworkM2 = wallAreaM2 * 2 + wallT * wallH * 2 * timesing;
      return {
        areaM2: perimeterM * wallT,
        perimeterM,
        wallAreaM2,
        volumeM3,
        formworkM2,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: baseLength,
        rawWidthM: wallT,
        pixelLength,
        pixelArea: 0,
      };
    }

    if (isBeamType || (item.componentType === 'custom' && (widthFromMm || dims.overrideWidthM))) {
      const beamW = widthFromMm ?? dims.overrideWidthM ?? 0.25;
      const beamD = depthFromMm ?? thicknessFromMm ?? dims.memberDepthM ?? 0.45;
      const areaM2 = perimeterM * beamW;
      const volumeM3 = perimeterM * beamW * beamD;
      const formworkM2 = perimeterM * (2 * beamD + beamW);
      return {
        areaM2,
        perimeterM,
        wallAreaM2: 0,
        volumeM3,
        formworkM2,
        openingAreaM2: 0,
        count: timesing,
        timesing,
        rawLengthM: baseLength,
        rawWidthM: beamW,
        pixelLength,
        pixelArea: 0,
      };
    }

    const h = depthFromMm ?? dims.memberDepthM ?? (wallHeightMeters > 0 ? wallHeightMeters : 2.8);
    const wallAreaM2 = h > 0 ? perimeterM * h : 0;
    return {
      areaM2: 0,
      perimeterM,
      wallAreaM2,
      volumeM3: 0,
      formworkM2: wallAreaM2 * 2,
      openingAreaM2: 0,
      count: timesing,
      timesing,
      rawLengthM: baseLength,
      rawWidthM: 0,
      pixelLength,
      pixelArea: 0,
    };
  }

  // Count pin / Stamp (Columns, Pad Footings, Doors, Windows, Fixtures, Custom)
  let boxW = 0;
  let boxH = 0;
  if (item.box && scale) {
    boxW = Math.abs(item.box[2] - item.box[0]) / scale;
    boxH = Math.abs(item.box[3] - item.box[1]) / scale;
  }

  if (isDoorType || isWindowType) {
    const defaultW = isDoorType ? 0.9 : 1.5;
    const defaultH = isDoorType ? 2.1 : 1.2;
    const openW = optOpenW ?? widthFromMm ?? (boxW > 0.3 && boxW < 5 ? boxW : defaultW);
    const openH = optOpenH ?? depthFromMm ?? defaultH;
    const openingAreaM2 = openW * openH * timesing;

    return {
      areaM2: 0,
      perimeterM: openW * timesing,
      wallAreaM2: 0,
      volumeM3: 0,
      formworkM2: 0,
      openingAreaM2,
      count: timesing,
      timesing,
      rawLengthM: openW,
      rawWidthM: openH,
      pixelLength: 0,
      pixelArea: 0,
    };
  }

  if (isFootingType || isColumnType || item.componentType === 'custom') {
    const defaultSide = isFootingType ? 1.5 : 0.3;
    const defaultDepth = isFootingType ? 0.45 : wallHeightMeters > 0 ? wallHeightMeters : 3.0;

    let w = widthFromMm ?? dims.overrideWidthM ?? (boxW >= 0.15 ? boxW : defaultSide);
    let l: number;
    let h: number;

    if (isFootingType) {
      if (thicknessFromMm) {
        l = dims.overrideLengthM ?? depthFromMm ?? w;
        h = thicknessFromMm;
      } else {
        l = dims.overrideLengthM ?? (boxH >= 0.15 ? boxH : w);
        h = depthFromMm ?? dims.memberDepthM ?? defaultDepth;
      }
    } else {
      // Column or Custom count member:
      // If thicknessFromMm is specified, cross-section is widthMm x thicknessMm and height is depthMm (or memberDepthM)
      if (thicknessFromMm) {
        l = dims.overrideLengthM ?? thicknessFromMm;
        h =
          depthFromMm && depthFromMm > 1.2
            ? depthFromMm
            : dims.memberDepthM ?? defaultDepth;
      } else if (depthFromMm && depthFromMm <= 1.2) {
        // Schedule style e.g. 300 x 400 mm column with separate storey height
        l = dims.overrideLengthM ?? depthFromMm;
        h = dims.memberDepthM ?? defaultDepth;
      } else {
        l = dims.overrideLengthM ?? (boxH >= 0.15 ? boxH : w);
        h = depthFromMm ?? dims.memberDepthM ?? defaultDepth;
      }
    }

    const footprint = w * l;

    return {
      areaM2: footprint * timesing,
      perimeterM: 2 * (w + l) * timesing,
      wallAreaM2: 0,
      volumeM3: footprint * h * timesing,
      formworkM2: 2 * (w + l) * h * timesing,
      openingAreaM2: 0,
      count: timesing,
      timesing,
      rawLengthM: l,
      rawWidthM: w,
      pixelLength: 0,
      pixelArea: 0,
    };
  }

  return {
    areaM2: 0,
    perimeterM: 0,
    wallAreaM2: 0,
    volumeM3: 0,
    formworkM2: 0,
    openingAreaM2: 0,
    count: timesing,
    timesing,
    rawLengthM: 0,
    rawWidthM: 0,
    pixelLength: 0,
    pixelArea: 0,
  };
}

/** Convert Gemini multi-point normalized polygon [{x, y}] (0..1000) to pixel points */
export function normalizedPointsToPixelPoints(
  pts: Array<{ x: number; y: number }>,
  sheetWidth: number,
  sheetHeight: number
): Point[] {
  return pts.map((p) => ({
    x: (Math.max(0, Math.min(1000, p.x)) / 1000) * sheetWidth,
    y: (Math.max(0, Math.min(1000, p.y)) / 1000) * sheetHeight,
  }));
}

/** Convert pixel points back to normalized 0..1000 coordinates for DB/AI persistence */
export function pixelPointsToNormalized(
  pts: Point[],
  sheetWidth: number,
  sheetHeight: number
): Array<{ x: number; y: number }> {
  if (!sheetWidth || !sheetHeight) return pts;
  return pts.map((p) => ({
    x: Number(((p.x / sheetWidth) * 1000).toFixed(2)),
    y: Number(((p.y / sheetHeight) * 1000).toFixed(2)),
  }));
}

/** Convert Gemini normalized box [ymin, xmin, ymax, xmax] (0..1000) to pixel polygon corners */
export function normalizedBoxToPolygonPoints(
  box2d: number[],
  sheetWidth: number,
  sheetHeight: number
): Point[] {
  const [ymin, xmin, ymax, xmax] = box2d;
  const x1 = (Math.max(0, Math.min(1000, xmin)) / 1000) * sheetWidth;
  const y1 = (Math.max(0, Math.min(1000, ymin)) / 1000) * sheetHeight;
  const x2 = (Math.max(0, Math.min(1000, xmax)) / 1000) * sheetWidth;
  const y2 = (Math.max(0, Math.min(1000, ymax)) / 1000) * sheetHeight;
  return [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ];
}

export function normalizedBoxToPixelBox(
  box2d: number[],
  sheetWidth: number,
  sheetHeight: number
): { center: Point; box: [number, number, number, number] } {
  const [ymin, xmin, ymax, xmax] = box2d;
  const x1 = (Math.max(0, Math.min(1000, xmin)) / 1000) * sheetWidth;
  const y1 = (Math.max(0, Math.min(1000, ymin)) / 1000) * sheetHeight;
  const x2 = (Math.max(0, Math.min(1000, xmax)) / 1000) * sheetWidth;
  const y2 = (Math.max(0, Math.min(1000, ymax)) / 1000) * sheetHeight;
  return {
    center: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
    box: [x1, y1, x2, y2],
  };
}

export function isPointInPolygon(pt: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distToSegment(p: Point, v: Point, w: Point): number {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return distanceBetween(p, v);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return distanceBetween(p, { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) });
}

export function isPointNearPolyline(pt: Point, points: Point[], thresholdPx: number): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    if (distToSegment(pt, points[i], points[i + 1]) <= thresholdPx) {
      return true;
    }
  }
  return false;
}

/** Find nearest segment index on a polygon/polyline to insert a new vertex */
export function findNearestEdgeIndex(
  pt: Point,
  points: Point[],
  closed: boolean,
  thresholdPx: number
): number | null {
  if (points.length < 2) return null;
  let bestIdx: number | null = null;
  let bestDist = thresholdPx;
  const edgeCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const d = distToSegment(pt, a, b);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Eurocode 2 / Ethiopian standard rebar unit weight: d^2 / 162 kg/m */
export function rebarUnitWeightKgPerM(diameterMm: number): number {
  return (diameterMm * diameterMm) / 162;
}

export interface RebarComputedRow extends RebarEntry {
  totalLengthM: number;
  unitWeightKgM: number;
  totalWeightKg: number;
}

export function computeRebarRows(entries: RebarEntry[]): RebarComputedRow[] {
  return entries.map((e) => {
    const totalLengthM = e.shapeLengthM * e.numBars;
    const unitWeightKgM = rebarUnitWeightKgPerM(e.diameterMm);
    const totalWeightKg = totalLengthM * unitWeightKgM;
    return { ...e, totalLengthM, unitWeightKgM, totalWeightKg };
  });
}

export interface BoqDimensionRow {
  id: string;
  description: string;
  division: BoqDivision;
  timesing: number;
  dimensionText: string;
  grossQty: number;
  wastePercent: number;
  netQty: number;
  unit: 'm³' | 'm²' | 'm' | 'kg' | 'No.';
}

export interface BoqSummaryLine {
  itemNo: string;
  description: string;
  division: BoqDivision;
  unit: 'm³' | 'm²' | 'm' | 'kg' | 'No.';
  quantity: number;
  unitRateEtb: number;
  totalAmountEtb: number;
  rateKey?: keyof BoqRateConfig;
}

export interface EurocodeBoqCalculation {
  dimensionRows: BoqDimensionRow[];
  summaryLines: BoqSummaryLine[];
  grossMasonryAreaM2: number;
  deductedOpeningsAreaM2: number;
  netMasonryAreaM2: number;
  totalConcreteM3: number;
  totalFormworkM2: number;
  totalRebarKg: number;
  totalTrussLengthM: number;
  totalRoofingAreaM2: number;
  totalFinishingPlasterM2: number;
  totalTilingM2: number;
  totalSkirtingM: number;
  totalPaintingM2: number;
  grandTotalEtb: number;
}

export function computeEurocodeBoq(
  sheets: PlanSheet[],
  classifications: TakeoffClassification[],
  items: TakeoffItem[],
  rebarEntries: RebarEntry[],
  rates: BoqRateConfig
): EurocodeBoqCalculation {
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));
  const clsMap = new Map(classifications.map((c) => [c.id, c]));

  const dimensionRows: BoqDimensionRow[] = [];

  let totalConcreteM3 = 0;
  let totalFormworkM2 = 0;
  let hcb20Gross = 0;
  let hcb15Gross = 0;
  let hcb10Gross = 0;
  let hcb20GrossWithWaste = 0;
  let hcb15GrossWithWaste = 0;
  let hcb10GrossWithWaste = 0;
  let deductedOpeningsAreaM2 = 0;
  let totalTrussLengthM = 0;
  let totalRoofingAreaM2 = 0;

  let totalTilingM2 = 0;
  let totalRoomFloorGrossM2 = 0;
  let totalSkirtingM = 0;
  let totalRoomWallGrossM2 = 0;

  for (const item of items) {
    const sheet = sheetMap.get(item.sheetId);
    const cls = clsMap.get(item.classificationId);
    const division: BoqDivision = item.boqDivision || cls?.boqDivision || 'Finishing';
    const metrics = computeItemMetrics(
      item,
      sheet?.pixelsPerMeter ?? null,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );
    const waste = item.dimensions?.wastePercent ?? 5;
    const wasteFactor = 1 + waste / 100;
    const timesing = metrics.timesing;

    const isOpeningItem =
      item.componentType === 'door' ||
      item.componentType === 'window' ||
      item.classificationId === 'cls-doors' ||
      item.classificationId === 'cls-windows';

    const isTrussOrRoofItem =
      division === 'Truss & Roofing' ||
      item.componentType === 'truss' ||
      item.componentType === 'roofing' ||
      item.classificationId === 'cls-roof-truss';

    if (isOpeningItem) {
      if (metrics.openingAreaM2 > 0) {
        deductedOpeningsAreaM2 += metrics.openingAreaM2;
        dimensionRows.push({
          id: `dim-ded-${item.id}`,
          description: `Deduct Opening — ${item.label}`,
          division: 'Masonry & Blockwork',
          timesing: -timesing,
          dimensionText: `${metrics.rawLengthM.toFixed(2)} m × ${metrics.rawWidthM.toFixed(2)} m`,
          grossQty: -metrics.openingAreaM2,
          wastePercent: 0,
          netQty: -metrics.openingAreaM2,
          unit: 'm²',
        });
      }
    } else if (isTrussOrRoofItem) {
      const pitchDeg = Math.max(0, Math.min(75, item.dimensions?.roofPitchDeg ?? 18));
      const slopeFactor =
        item.dimensions?.roofSlopeFactor && item.dimensions.roofSlopeFactor >= 1
          ? item.dimensions.roofSlopeFactor
          : 1 / Math.max(0.25, Math.cos((pitchDeg * Math.PI) / 180));

      if (item.componentType === 'truss' || (item.geometryType === 'linear' && item.componentType !== 'roofing')) {
        if (metrics.perimeterM > 0) {
          const netTruss = metrics.perimeterM * wasteFactor;
          totalTrussLengthM += netTruss;
          dimensionRows.push({
            id: `dim-truss-${item.id}`,
            description: `Roof Truss — ${item.label}`,
            division: 'Truss & Roofing',
            timesing,
            dimensionText: `Span ${metrics.rawLengthM.toFixed(2)}m · Pitch ${pitchDeg}°`,
            grossQty: metrics.perimeterM,
            wastePercent: waste,
            netQty: netTruss,
            unit: 'm',
          });
        }
      } else if (metrics.areaM2 > 0) {
        const netRoof = metrics.areaM2 * wasteFactor;
        totalRoofingAreaM2 += netRoof;
        const planBase = metrics.rawWidthM > 0 ? metrics.rawWidthM : metrics.areaM2 / timesing / slopeFactor;
        dimensionRows.push({
          id: `dim-roof-${item.id}`,
          description: `Roofing Cover — ${item.label}`,
          division: 'Truss & Roofing',
          timesing,
          dimensionText: `Plan ${planBase.toFixed(2)} m² × ${slopeFactor.toFixed(3)} (${pitchDeg}°)`,
          grossQty: metrics.areaM2,
          wastePercent: waste,
          netQty: netRoof,
          unit: 'm²',
        });
      }
    } else if (division === 'Substructure / Superstructure Concrete') {
      if (metrics.volumeM3 > 0) {
        const depth =
          (item.dimensions?.depthMm &&
          (isBeamComponentType(item.componentType) || item.componentType === 'column')
            ? item.dimensions.depthMm / 1000
            : undefined) ??
          (item.dimensions?.thicknessMm &&
          (item.componentType === 'slab' || item.componentType === 'footing')
            ? item.dimensions.thicknessMm / 1000
            : undefined) ??
          item.dimensions?.memberDepthM ??
          cls?.defaultMemberDepthM ??
          0.15;
        const netConcrete = metrics.volumeM3 * wasteFactor;
        totalConcreteM3 += netConcrete;
        totalFormworkM2 += metrics.formworkM2;

        const dimText =
          item.geometryType === 'linear'
            ? `${metrics.rawLengthM.toFixed(2)}m × ${metrics.rawWidthM.toFixed(2)}m × ${depth.toFixed(2)}m`
            : item.geometryType === 'count'
            ? `${metrics.rawLengthM.toFixed(2)}m × ${metrics.rawWidthM.toFixed(2)}m × ${depth.toFixed(2)}m`
            : `${(metrics.areaM2 / timesing).toFixed(2)} m² × ${depth.toFixed(2)} m`;

        dimensionRows.push({
          id: `dim-conc-${item.id}`,
          description: `RC Concrete ${item.dimensions?.concreteGrade || 'C25/30'} — ${item.label}`,
          division: 'Substructure / Superstructure Concrete',
          timesing,
          dimensionText: dimText,
          grossQty: metrics.volumeM3,
          wastePercent: waste,
          netQty: netConcrete,
          unit: 'm³',
        });

        dimensionRows.push({
          id: `dim-fw-${item.id}`,
          description: `Sawn Timber Formwork — ${item.label}`,
          division: 'Formwork',
          timesing,
          dimensionText:
            item.geometryType === 'linear'
              ? `L=${metrics.rawLengthM.toFixed(2)}m × (2D+W)`
              : item.geometryType === 'count'
              ? `2(${metrics.rawLengthM.toFixed(2)}+${metrics.rawWidthM.toFixed(2)}) × ${depth.toFixed(2)}m`
              : `Soffit + Edge`,
          grossQty: metrics.formworkM2,
          wastePercent: 0,
          netQty: metrics.formworkM2,
          unit: 'm²',
        });
      }
    } else if (division === 'Masonry & Blockwork') {
      const thickness = item.dimensions?.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20;
      const wallArea = metrics.wallAreaM2;
      if (wallArea > 0) {
        const netWall = wallArea * wasteFactor;
        if (thickness === 20) {
          hcb20Gross += wallArea;
          hcb20GrossWithWaste += netWall;
        } else if (thickness === 15) {
          hcb15Gross += wallArea;
          hcb15GrossWithWaste += netWall;
        } else {
          hcb10Gross += wallArea;
          hcb10GrossWithWaste += netWall;
        }

        dimensionRows.push({
          id: `dim-hcb-${item.id}`,
          description: `${thickness}cm HCB Wall — ${item.label}`,
          division: 'Masonry & Blockwork',
          timesing,
          dimensionText: `${metrics.rawLengthM.toFixed(2)} m × ${(item.dimensions?.memberDepthM ?? cls?.wallHeightMeters ?? 2.8).toFixed(2)} m`,
          grossQty: wallArea,
          wastePercent: waste,
          netQty: netWall,
          unit: 'm²',
        });
      }
    } else if (division === 'Finishing' && item.geometryType === 'polygon') {
      const netTiling = metrics.areaM2 * wasteFactor;
      const netSkirting = metrics.perimeterM * wasteFactor;
      totalRoomFloorGrossM2 += metrics.areaM2;
      totalTilingM2 += netTiling;
      totalSkirtingM += netSkirting;
      totalRoomWallGrossM2 += metrics.wallAreaM2;

      if (metrics.areaM2 > 0) {
        dimensionRows.push({
          id: `dim-tile-${item.id}`,
          description: `Floor Tiling & Screed — ${item.label}`,
          division: 'Finishing',
          timesing,
          dimensionText: `Polygon ${(metrics.areaM2 / timesing).toFixed(2)} m²`,
          grossQty: metrics.areaM2,
          wastePercent: waste,
          netQty: netTiling,
          unit: 'm²',
        });
      }
      if (metrics.perimeterM > 0) {
        dimensionRows.push({
          id: `dim-skirt-${item.id}`,
          description: `Skirting (10cm) — ${item.label}`,
          division: 'Finishing',
          timesing,
          dimensionText: `Perim ${(metrics.perimeterM / timesing).toFixed(2)} m`,
          grossQty: metrics.perimeterM,
          wastePercent: waste,
          netQty: netSkirting,
          unit: 'm',
        });
      }
    }
  }

  const grossMasonryAreaM2 = hcb20Gross + hcb15Gross + hcb10Gross;
  const netMasonryAreaM2 = Math.max(0, grossMasonryAreaM2 - deductedOpeningsAreaM2);

  let remainingDeduction = deductedOpeningsAreaM2;
  const rawNetHcb20 = Math.max(0, hcb20Gross - remainingDeduction);
  remainingDeduction = Math.max(0, remainingDeduction - hcb20Gross);
  const rawNetHcb15 = Math.max(0, hcb15Gross - remainingDeduction);
  remainingDeduction = Math.max(0, remainingDeduction - hcb15Gross);
  const rawNetHcb10 = Math.max(0, hcb10Gross - remainingDeduction);

  const netHcb20 = hcb20Gross > 0 ? rawNetHcb20 * (hcb20GrossWithWaste / hcb20Gross) : 0;
  const netHcb15 = hcb15Gross > 0 ? rawNetHcb15 * (hcb15GrossWithWaste / hcb15Gross) : 0;
  const netHcb10 = hcb10Gross > 0 ? rawNetHcb10 * (hcb10GrossWithWaste / hcb10Gross) : 0;

  const rebarRows = computeRebarRows(rebarEntries);
  const totalRebarKg = rebarRows.reduce((acc, r) => acc + r.totalWeightKg, 0);

  const netRoomWallArea = Math.max(0, totalRoomWallGrossM2 - deductedOpeningsAreaM2);
  const totalFinishingPlasterM2 = netRoomWallArea > 0 ? netRoomWallArea : netMasonryAreaM2 * 2;
  const totalPaintingM2 = totalFinishingPlasterM2 + totalRoomFloorGrossM2;

  const trussRate = rates.trussRateEtb ?? 2850;
  const roofingRate = rates.roofingRateEtb ?? 1450;

  const summaryLines: BoqSummaryLine[] = [];
  if (totalConcreteM3 > 0) {
    summaryLines.push({
      itemNo: '1.1',
      description: 'C-25/30 Reinforced Concrete in Footings, Columns, Beams & Slabs',
      division: 'Substructure / Superstructure Concrete',
      unit: 'm³',
      quantity: totalConcreteM3,
      unitRateEtb: rates.concreteRateEtb,
      totalAmountEtb: totalConcreteM3 * rates.concreteRateEtb,
      rateKey: 'concreteRateEtb',
    });
  }
  if (totalFormworkM2 > 0) {
    summaryLines.push({
      itemNo: '2.1',
      description: 'Provide, Erect & Strip Sawn Timber Formwork to RC Members',
      division: 'Formwork',
      unit: 'm²',
      quantity: totalFormworkM2,
      unitRateEtb: rates.formworkRateEtb,
      totalAmountEtb: totalFormworkM2 * rates.formworkRateEtb,
      rateKey: 'formworkRateEtb',
    });
  }
  if (totalRebarKg > 0) {
    summaryLines.push({
      itemNo: '3.1',
      description: 'Deformed Reinforcement Steel Bars (B500B / S-400, Ø8–Ø32)',
      division: 'Reinforcement Steel',
      unit: 'kg',
      quantity: totalRebarKg,
      unitRateEtb: rates.rebarRateEtb,
      totalAmountEtb: totalRebarKg * rates.rebarRateEtb,
      rateKey: 'rebarRateEtb',
    });
  }
  if (netHcb20 > 0) {
    summaryLines.push({
      itemNo: '4.1',
      description: '20cm Thick Hollow Concrete Block (HCB) Masonry Wall (Net of Openings)',
      division: 'Masonry & Blockwork',
      unit: 'm²',
      quantity: netHcb20,
      unitRateEtb: rates.hcb20RateEtb,
      totalAmountEtb: netHcb20 * rates.hcb20RateEtb,
      rateKey: 'hcb20RateEtb',
    });
  }
  if (netHcb15 > 0) {
    summaryLines.push({
      itemNo: '4.2',
      description: '15cm Thick Hollow Concrete Block (HCB) Partition Wall (Net of Openings)',
      division: 'Masonry & Blockwork',
      unit: 'm²',
      quantity: netHcb15,
      unitRateEtb: rates.hcb15RateEtb,
      totalAmountEtb: netHcb15 * rates.hcb15RateEtb,
      rateKey: 'hcb15RateEtb',
    });
  }
  if (netHcb10 > 0) {
    summaryLines.push({
      itemNo: '4.3',
      description: '10cm Thick Hollow Concrete Block (HCB) Partition Wall (Net of Openings)',
      division: 'Masonry & Blockwork',
      unit: 'm²',
      quantity: netHcb10,
      unitRateEtb: rates.hcb10RateEtb,
      totalAmountEtb: netHcb10 * rates.hcb10RateEtb,
      rateKey: 'hcb10RateEtb',
    });
  }
  if (totalFinishingPlasterM2 > 0) {
    summaryLines.push({
      itemNo: '5.1',
      description: 'Two-Coat Cement Plastering to Internal Walls (Net of Openings)',
      division: 'Finishing',
      unit: 'm²',
      quantity: totalFinishingPlasterM2,
      unitRateEtb: rates.plasteringRateEtb,
      totalAmountEtb: totalFinishingPlasterM2 * rates.plasteringRateEtb,
      rateKey: 'plasteringRateEtb',
    });
  }
  if (totalTilingM2 > 0) {
    summaryLines.push({
      itemNo: '5.2',
      description: 'Porcelain / Ceramic Floor Tiling incl. 4cm Cement-Sand Screed',
      division: 'Finishing',
      unit: 'm²',
      quantity: totalTilingM2,
      unitRateEtb: rates.tilingRateEtb,
      totalAmountEtb: totalTilingM2 * rates.tilingRateEtb,
      rateKey: 'tilingRateEtb',
    });
  }
  if (totalSkirtingM > 0) {
    summaryLines.push({
      itemNo: '5.3',
      description: '10cm High Ceramic / Porcelain Floor Skirting',
      division: 'Finishing',
      unit: 'm',
      quantity: totalSkirtingM,
      unitRateEtb: rates.skirtingRateEtb,
      totalAmountEtb: totalSkirtingM * rates.skirtingRateEtb,
      rateKey: 'skirtingRateEtb',
    });
  }
  if (totalPaintingM2 > 0) {
    summaryLines.push({
      itemNo: '5.4',
      description: 'Three Coats Plastic Emulsion Paint to Plastered Walls & Ceilings',
      division: 'Finishing',
      unit: 'm²',
      quantity: totalPaintingM2,
      unitRateEtb: rates.paintingRateEtb,
      totalAmountEtb: totalPaintingM2 * rates.paintingRateEtb,
      rateKey: 'paintingRateEtb',
    });
  }
  if (totalTrussLengthM > 0) {
    summaryLines.push({
      itemNo: '6.1',
      description: 'Structural Steel / Timber Roof Truss Fabrication & Erection',
      division: 'Truss & Roofing',
      unit: 'm',
      quantity: totalTrussLengthM,
      unitRateEtb: trussRate,
      totalAmountEtb: totalTrussLengthM * trussRate,
      rateKey: 'trussRateEtb',
    });
  }
  if (totalRoofingAreaM2 > 0) {
    summaryLines.push({
      itemNo: '6.2',
      description: 'EGA-400 / Corrugated Galvanized Roof Cover & Ridge Cap (Slope Adjusted)',
      division: 'Truss & Roofing',
      unit: 'm²',
      quantity: totalRoofingAreaM2,
      unitRateEtb: roofingRate,
      totalAmountEtb: totalRoofingAreaM2 * roofingRate,
      rateKey: 'roofingRateEtb',
    });
  }

  const grandTotalEtb = summaryLines.reduce((acc, l) => acc + l.totalAmountEtb, 0);

  return {
    dimensionRows,
    summaryLines,
    grossMasonryAreaM2,
    deductedOpeningsAreaM2,
    netMasonryAreaM2,
    totalConcreteM3,
    totalFormworkM2,
    totalRebarKg,
    totalTrussLengthM,
    totalRoofingAreaM2,
    totalFinishingPlasterM2,
    totalTilingM2,
    totalSkirtingM,
    totalPaintingM2,
    grandTotalEtb,
  };
}

export function buildTakeoffSummaryText(
  sheetName: string,
  pixelsPerMeter: number | null,
  classifications: TakeoffClassification[],
  items: TakeoffItem[]
): string {
  const lines: string[] = [
    `Active Sheet: ${sheetName}`,
    `Calibrated Scale: ${pixelsPerMeter ? `${pixelsPerMeter.toFixed(2)} pixels/meter` : 'Not calibrated yet (areas/lengths are 0 until calibrated)'}`,
    `Total Items: ${items.length}`,
    '',
  ];

  for (const cls of classifications) {
    const clsItems = items.filter((i) => i.classificationId === cls.id);
    if (clsItems.length === 0) continue;
    let totalArea = 0;
    let totalPerim = 0;
    let totalWallArea = 0;
    let totalVol = 0;

    lines.push(`Classification: ${cls.name} [BOQ: ${cls.boqDivision}] (Wall Height: ${cls.wallHeightMeters.toFixed(2)} m)`);
    for (const item of clsItems) {
      const m = computeItemMetrics(item, pixelsPerMeter, cls.wallHeightMeters, cls.defaultMemberDepthM);
      totalArea += m.areaM2;
      totalPerim += m.perimeterM;
      totalWallArea += m.wallAreaM2;
      totalVol += m.volumeM3;
      const mult = m.timesing > 1 ? ` (×${m.timesing})` : '';
      if (item.geometryType === 'polygon') {
        lines.push(
          `  - ${item.label}${mult}${item.category ? ` [${item.category}]` : ''}: Area=${m.areaM2.toFixed(2)} m2, Perimeter=${m.perimeterM.toFixed(2)} m, Volume=${m.volumeM3.toFixed(2)} m3`
        );
      } else if (item.geometryType === 'linear') {
        lines.push(
          `  - ${item.label}${mult}: Length=${m.perimeterM.toFixed(2)} m, WallArea=${m.wallAreaM2.toFixed(2)} m2, Vol=${m.volumeM3.toFixed(2)} m3`
        );
      } else {
        lines.push(`  - ${item.label}${mult}: Count=${m.count}, OpeningArea=${m.openingAreaM2.toFixed(2)} m2, Vol=${m.volumeM3.toFixed(2)} m3`);
      }
    }
    lines.push(
      `  Subtotal -> Count: ${clsItems.length}, Area: ${totalArea.toFixed(2)} m2, Perimeter/Length: ${totalPerim.toFixed(2)} m, Wall Area: ${totalWallArea.toFixed(2)} m2, Concrete Vol: ${totalVol.toFixed(2)} m3`
    );
    lines.push('');
  }

  return lines.join('\n');
}
