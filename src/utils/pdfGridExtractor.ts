import * as pdfjsLib from 'pdfjs-dist';
import { GridAxisItem, StructuralGridConfig } from '../types/takeoff';
import { makeAlphabetLabel } from './gridSystem';

export interface PdfVectorSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

export interface PdfTextToken {
  text: string;
  x: number;
  y: number;
  height: number;
}

export interface PdfPageGeometry {
  width: number;
  height: number;
  segments: PdfVectorSegment[];
  textTokens: PdfTextToken[];
}

export interface DetectedAxisLine {
  id: string;
  posPx: number;
  label: string;
  score: number;
  spanRatio: number;
  isDashed: boolean;
  matchedBubble: boolean;
  enabled: boolean;
}

export interface PdfAxisExtractionOptions {
  sensitivity: 'strict' | 'balanced' | 'sensitive';
  minSpanRatio: number; // e.g. 0.35
  minGapPx: number; // e.g. 42
  preferDashed: boolean;
  swapXYLabels: boolean;
  yUpward: boolean;
}

export interface PdfAxisExtractionResult {
  method: 'pdf-vector' | 'image-scan';
  xAxes: DetectedAxisLine[];
  yAxes: DetectedAxisLine[];
  boundsMinX: number;
  boundsMaxX: number;
  boundsMinY: number;
  boundsMaxY: number;
  suggestedPixelsPerMeter: number | null;
  confidenceLabel: string;
}

const pdfGeomCache = new Map<string, PdfPageGeometry>();

export function cachePdfPageGeometry(sheetId: string, geom: PdfPageGeometry) {
  pdfGeomCache.set(sheetId, geom);
}

export function getCachedPdfPageGeometry(sheetId: string): PdfPageGeometry | null {
  return pdfGeomCache.get(sheetId) || null;
}

export function transferPdfGeometryCache(oldId: string, newId: string) {
  const existing = pdfGeomCache.get(oldId);
  if (existing) pdfGeomCache.set(newId, existing);
}

// PDF.js 6.x DrawOPS constants for constructPath data stream
const DRAW_OPS = {
  moveTo: 0,
  lineTo: 1,
  curveTo: 2,
  quadraticCurveTo: 3,
  closePath: 4,
} as const;

export async function extractPdfPageGeometry(
  page: pdfjsLib.PDFPageProxy,
  viewport: pdfjsLib.PageViewport
): Promise<PdfPageGeometry> {
  const segments: PdfVectorSegment[] = [];
  const textTokens: PdfTextToken[] = [];

  try {
    const [opList, textContent] = await Promise.all([
      page.getOperatorList(),
      page.getTextContent(),
    ]);

    // 1. Extract transformed text tokens
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem)) continue;
      const str = (rawItem.str || '').trim();
      if (!str) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
      const x = tx[4];
      const y = tx[5];
      const h = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 10;
      textTokens.push({ text: str, x, y, height: h });
    }

    // 2. Extract vector segments by tracking CTM stack and path ops
    const { OPS, Util } = pdfjsLib;
    const ctmStack: number[][] = [];
    let ctm: number[] = [1, 0, 0, 1, 0, 0];
    let currentDashed = false;
    let pendingSubpaths: Array<Array<{ x: number; y: number; closed?: boolean }>> = [];

    const flushPendingSegments = () => {
      if (pendingSubpaths.length === 0) return;
      const fullMat = Util.transform(viewport.transform, ctm);
      for (const sub of pendingSubpaths) {
        if (sub.length < 2) continue;
        for (let i = 0; i < sub.length - 1; i++) {
          const sx1 = sub[i].x;
          const sy1 = sub[i].y;
          const sx2 = sub[i + 1].x;
          const sy2 = sub[i + 1].y;
          const px1 = fullMat[0] * sx1 + fullMat[2] * sy1 + fullMat[4];
          const py1 = fullMat[1] * sx1 + fullMat[3] * sy1 + fullMat[5];
          const px2 = fullMat[0] * sx2 + fullMat[2] * sy2 + fullMat[4];
          const py2 = fullMat[1] * sx2 + fullMat[3] * sy2 + fullMat[5];
          if (Math.hypot(px2 - px1, py2 - py1) >= 2) {
            segments.push({
              x1: px1,
              y1: py1,
              x2: px2,
              y2: py2,
              dashed: currentDashed,
            });
          }
        }
      }
      pendingSubpaths = [];
    };

    const appendDrawOps = (data: ArrayLike<number>) => {
      if (!data) return;
      let curSub: Array<{ x: number; y: number }> = [];
      let startX = 0;
      let startY = 0;
      for (let i = 0, ii = data.length; i < ii; ) {
        const cmd = data[i++];
        if (cmd === DRAW_OPS.moveTo) {
          if (curSub.length >= 2) pendingSubpaths.push(curSub);
          startX = data[i++];
          startY = data[i++];
          curSub = [{ x: startX, y: startY }];
        } else if (cmd === DRAW_OPS.lineTo) {
          const x = data[i++];
          const y = data[i++];
          if (curSub.length === 0) {
            startX = x;
            startY = y;
          }
          curSub.push({ x, y });
        } else if (cmd === DRAW_OPS.curveTo) {
          i += 4;
          const x = data[i++];
          const y = data[i++];
          curSub.push({ x, y });
        } else if (cmd === DRAW_OPS.quadraticCurveTo) {
          i += 2;
          const x = data[i++];
          const y = data[i++];
          curSub.push({ x, y });
        } else if (cmd === DRAW_OPS.closePath) {
          if (curSub.length >= 2) {
            curSub.push({ x: startX, y: startY });
            pendingSubpaths.push(curSub);
          }
          curSub = [];
        } else {
          break;
        }
      }
      if (curSub.length >= 2) pendingSubpaths.push(curSub);
    };

    for (let idx = 0; idx < opList.fnArray.length; idx++) {
      const fn = opList.fnArray[idx];
      const args = opList.argsArray[idx];

      if (fn === OPS.save) {
        ctmStack.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = ctmStack.pop() || [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = Util.transform(ctm, args as number[]);
      } else if (fn === OPS.setDash && Array.isArray(args)) {
        const pattern = args[0];
        currentDashed = Array.isArray(pattern) && pattern.length > 0;
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        const subOp = args[0] as number;
        const data = args[1] as Array<ArrayLike<number>> | undefined;
        if (data?.[0]) {
          appendDrawOps(data[0]);
        }
        if (
          subOp === OPS.stroke ||
          subOp === OPS.closeStroke ||
          subOp === OPS.fillStroke ||
          subOp === OPS.eoFillStroke ||
          subOp === OPS.closeFillStroke ||
          subOp === OPS.closeEOFillStroke
        ) {
          flushPendingSegments();
        } else {
          // Even for filled thin CAD strokes, capture bounding lines if long
          flushPendingSegments();
        }
      } else if (fn === OPS.moveTo && Array.isArray(args) && args.length >= 2) {
        pendingSubpaths.push([{ x: Number(args[0]), y: Number(args[1]) }]);
      } else if (fn === OPS.lineTo && Array.isArray(args) && args.length >= 2) {
        const last = pendingSubpaths[pendingSubpaths.length - 1];
        if (last) last.push({ x: Number(args[0]), y: Number(args[1]) });
      } else if (fn === OPS.rectangle && Array.isArray(args) && args.length >= 4) {
        const [rx, ry, rw, rh] = args.map(Number);
        pendingSubpaths.push([
          { x: rx, y: ry },
          { x: rx + rw, y: ry },
          { x: rx + rw, y: ry + rh },
          { x: rx, y: ry + rh },
          { x: rx, y: ry },
        ]);
      } else if (
        fn === OPS.stroke ||
        fn === OPS.closeStroke ||
        fn === OPS.fillStroke ||
        fn === OPS.closeFillStroke ||
        fn === OPS.endPath
      ) {
        flushPendingSegments();
      }
    }
  } catch {
    // Gracefully fall back to raster image scan if a malformed PDF operator stream throws
  }

  return {
    width: Math.round(viewport.width),
    height: Math.round(viewport.height),
    segments,
    textTokens,
  };
}

interface MergedLineTrack {
  posPx: number;
  minCross: number;
  maxCross: number;
  spanPx: number;
  inkPx: number;
  segmentCount: number;
  dashedSegments: number;
}

function mergeCollinearSegments(
  segs: Array<{ pos: number; a: number; b: number; dashed: boolean }>,
  bucketPx = 3,
  dashGapPx = 48
): MergedLineTrack[] {
  if (segs.length === 0) return [];
  const buckets = new Map<number, Array<{ pos: number; a: number; b: number; dashed: boolean }>>();
  for (const s of segs) {
    const key = Math.round(s.pos / bucketPx);
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(s);
  }

  // Merge adjacent buckets if close, then process intervals
  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  const visited = new Set<number>();
  const tracks: MergedLineTrack[] = [];

  for (const k of sortedKeys) {
    if (visited.has(k)) continue;
    const group = [...(buckets.get(k) || [])];
    visited.add(k);
    if (buckets.has(k + 1) && !visited.has(k + 1)) {
      group.push(...(buckets.get(k + 1) || []));
      visited.add(k + 1);
    }

    // Weighted average pos
    let sumWeight = 0;
    let sumPos = 0;
    let dashedSegments = 0;
    const intervals: Array<{ a: number; b: number }> = [];

    for (const s of group) {
      const len = Math.max(1, s.b - s.a);
      sumPos += s.pos * len;
      sumWeight += len;
      if (s.dashed) dashedSegments++;
      intervals.push({ a: s.a, b: s.b });
    }
    const avgPos = sumWeight > 0 ? sumPos / sumWeight : group[0].pos;

    intervals.sort((u, v) => u.a - v.a);
    const merged: Array<{ a: number; b: number; ink: number; count: number }> = [];
    for (const iv of intervals) {
      const prev = merged[merged.length - 1];
      if (!prev || iv.a - prev.b > dashGapPx) {
        merged.push({ a: iv.a, b: iv.b, ink: iv.b - iv.a, count: 1 });
      } else {
        const addedInk = Math.max(0, iv.b - Math.max(prev.b, iv.a));
        prev.b = Math.max(prev.b, iv.b);
        prev.ink += addedInk;
        prev.count++;
      }
    }

    // Pick longest merged collinear span in this bucket
    let best = merged[0];
    for (const m of merged) {
      if (m.b - m.a > best.b - best.a) best = m;
    }
    if (best && best.b - best.a > 20) {
      tracks.push({
        posPx: avgPos,
        minCross: best.a,
        maxCross: best.b,
        spanPx: best.b - best.a,
        inkPx: best.ink,
        segmentCount: best.count,
        dashedSegments,
      });
    }
  }

  return tracks;
}

function isAlphaBubbleToken(txt: string): boolean {
  return /^[A-Z]{1,2}['’]?$/.test(txt) && txt !== 'N' && txt !== 'S' && txt !== 'E' && txt !== 'W';
}

function isNumericBubbleToken(txt: string): boolean {
  if (!/^[1-9][0-9]?['’]?$/.test(txt)) return false;
  const num = parseInt(txt, 10);
  return num >= 1 && num <= 40;
}

function estimateScaleFromDimensionTokens(
  xAxes: DetectedAxisLine[],
  yAxes: DetectedAxisLine[],
  tokens: PdfTextToken[]
): number | null {
  const estimates: number[] = [];

  const checkGap = (p1: number, p2: number, axisType: 'x' | 'y') => {
    const gapPx = Math.abs(p2 - p1);
    if (gapPx < 25) return;
    const mid = (p1 + p2) / 2;
    for (const tok of tokens) {
      const coord = axisType === 'x' ? tok.x : tok.y;
      if (Math.abs(coord - mid) > Math.min(48, gapPx * 0.28)) continue;
      const cleaned = tok.text.replace(/,/g, '').replace(/m$/i, '').trim();
      if (!/^\d+(\.\d+)?$/.test(cleaned)) continue;
      const val = parseFloat(cleaned);
      if (!Number.isFinite(val)) continue;
      let meters = 0;
      if (val >= 600 && val <= 35000 && Number.isInteger(val)) {
        meters = val / 1000;
      } else if (val >= 1.0 && val <= 30.0) {
        meters = val;
      }
      if (meters > 0) {
        const ppm = gapPx / meters;
        if (ppm >= 15 && ppm <= 400) estimates.push(ppm);
      }
    }
  };

  for (let i = 0; i < xAxes.length - 1; i++) {
    checkGap(xAxes[i].posPx, xAxes[i + 1].posPx, 'x');
  }
  for (let i = 0; i < yAxes.length - 1; i++) {
    checkGap(yAxes[i].posPx, yAxes[i + 1].posPx, 'y');
  }

  if (estimates.length === 0) return null;
  estimates.sort((a, b) => a - b);
  // Take median for robustness against stray numbers
  return Number(estimates[Math.floor(estimates.length / 2)].toFixed(2));
}

export function extractAxesFromPdfGeometry(
  geom: PdfPageGeometry,
  options: PdfAxisExtractionOptions
): PdfAxisExtractionResult {
  const { width, height, segments, textTokens } = geom;
  const vertSegs: Array<{ pos: number; a: number; b: number; dashed: boolean }> = [];
  const horizSegs: Array<{ pos: number; a: number; b: number; dashed: boolean }> = [];

  for (const s of segments) {
    const dx = Math.abs(s.x2 - s.x1);
    const dy = Math.abs(s.y2 - s.y1);
    if (dx <= Math.max(2.2, dy * 0.015) && dy >= 6) {
      vertSegs.push({
        pos: (s.x1 + s.x2) / 2,
        a: Math.min(s.y1, s.y2),
        b: Math.max(s.y1, s.y2),
        dashed: s.dashed,
      });
    } else if (dy <= Math.max(2.2, dx * 0.015) && dx >= 6) {
      horizSegs.push({
        pos: (s.y1 + s.y2) / 2,
        a: Math.min(s.x1, s.x2),
        b: Math.max(s.x1, s.x2),
        dashed: s.dashed,
      });
    }
  }

  const vertTracks = mergeCollinearSegments(vertSegs, 3, 52);
  const horizTracks = mergeCollinearSegments(horizSegs, 3, 52);

  // Filter out outer title-block page border lines (outer 2% of page spanning >88%)
  const filterBorder = (t: MergedLineTrack, axisLen: number, crossLen: number) => {
    const edgeMargin = axisLen * 0.022;
    const isNearEdge = t.posPx < edgeMargin || t.posPx > axisLen - edgeMargin;
    if (isNearEdge && t.spanPx > crossLen * 0.85) return false;
    return true;
  };

  const alphaTokens = textTokens.filter((t) => isAlphaBubbleToken(t.text.toUpperCase()));
  const numTokens = textTokens.filter((t) => isNumericBubbleToken(t.text.toUpperCase()));

  const minSpanX = height * options.minSpanRatio;
  const minSpanY = width * options.minSpanRatio;
  const sensScoreCutoff =
    options.sensitivity === 'strict' ? 68 : options.sensitivity === 'balanced' ? 46 : 30;

  const scoreTracks = (
    tracks: MergedLineTrack[],
    axisLen: number,
    crossLen: number,
    minSpanPx: number,
    bubbles: PdfTextToken[],
    isVertical: boolean
  ) => {
    const candidates: Array<DetectedAxisLine & { minCross: number; maxCross: number }> = [];

    for (const tr of tracks) {
      if (!filterBorder(tr, axisLen, crossLen)) continue;
      if (tr.spanPx < minSpanPx) continue;

      // Look for grid bubble near either end of this line
      let matchedLabel = '';
      let bestDist = 42;
      for (const b of bubbles) {
        const lineCoord = isVertical ? b.x : b.y;
        const endCoord = isVertical ? b.y : b.x;
        const dLine = Math.abs(lineCoord - tr.posPx);
        if (dLine > 38) continue;
        const nearStart = endCoord >= tr.minCross - 110 && endCoord <= tr.minCross + 40;
        const nearEnd = endCoord >= tr.maxCross - 40 && endCoord <= tr.maxCross + 110;
        if ((nearStart || nearEnd) && dLine < bestDist) {
          bestDist = dLine;
          matchedLabel = b.text.toUpperCase();
        }
      }

      const spanRatio = tr.spanPx / Math.max(1, crossLen);
      const isDashedLine = tr.dashedSegments >= 2 || tr.segmentCount >= 5;
      let score = spanRatio * 55;
      if (matchedLabel) score += 95;
      if (isDashedLine) score += options.preferDashed ? 42 : 18;
      // Slight penalty if solid line looks like an interior wall segment (<45% span and no bubble)
      if (!matchedLabel && !isDashedLine && spanRatio < 0.48) score -= 18;

      if (score >= sensScoreCutoff || matchedLabel) {
        candidates.push({
          id: `${isVertical ? 'vx' : 'vy'}-${Math.round(tr.posPx)}`,
          posPx: tr.posPx,
          label: matchedLabel,
          score,
          spanRatio,
          isDashed: isDashedLine,
          matchedBubble: Boolean(matchedLabel),
          enabled: true,
          minCross: tr.minCross,
          maxCross: tr.maxCross,
        });
      }
    }

    // Non-maximum suppression within minGapPx
    candidates.sort((a, b) => b.score - a.score);
    const kept: typeof candidates = [];
    for (const c of candidates) {
      if (kept.some((k) => Math.abs(k.posPx - c.posPx) < options.minGapPx)) continue;
      kept.push(c);
    }
    kept.sort((a, b) => a.posPx - b.posPx);
    return kept;
  };

  // Evaluate both alpha-on-X / num-on-Y and reversed if needed
  const xPrimary = scoreTracks(
    vertTracks,
    width,
    height,
    minSpanX,
    options.swapXYLabels ? numTokens : alphaTokens,
    true
  );
  const yPrimary = scoreTracks(
    horizTracks,
    height,
    width,
    minSpanY,
    options.swapXYLabels ? alphaTokens : numTokens,
    false
  );

  // Fill missing labels sequentially if bubbles were vectorized (SHX font) or missing
  const xUseNumeric = options.swapXYLabels;
  const yUseNumeric = !options.swapXYLabels;

  const finalX: DetectedAxisLine[] = xPrimary.map((ax, i) => ({
    ...ax,
    label: ax.label || (xUseNumeric ? String(i + 1) : makeAlphabetLabel(i)),
  }));
  const finalY: DetectedAxisLine[] = yPrimary.map((ay, i) => ({
    ...ay,
    label: ay.label || (yUseNumeric ? String(i + 1) : makeAlphabetLabel(i)),
  }));

  const boundsMinX =
    finalX.length > 0 ? finalX[0].posPx : Math.round(width * 0.15);
  const boundsMaxX =
    finalX.length > 1 ? finalX[finalX.length - 1].posPx : Math.round(width * 0.85);
  const boundsMinY =
    finalY.length > 0 ? finalY[0].posPx : Math.round(height * 0.15);
  const boundsMaxY =
    finalY.length > 1 ? finalY[finalY.length - 1].posPx : Math.round(height * 0.85);

  const suggestedPixelsPerMeter = estimateScaleFromDimensionTokens(
    finalX,
    finalY,
    textTokens
  );

  const bubbleMatchedCount =
    finalX.filter((a) => a.matchedBubble).length + finalY.filter((a) => a.matchedBubble).length;

  return {
    method: 'pdf-vector',
    xAxes: finalX,
    yAxes: finalY,
    boundsMinX,
    boundsMaxX,
    boundsMinY,
    boundsMaxY,
    suggestedPixelsPerMeter,
    confidenceLabel:
      bubbleMatchedCount >= 3
        ? `High (${bubbleMatchedCount} PDF bubble labels + vector lines matched)`
        : finalX.length >= 2 && finalY.length >= 2
        ? `Vector Lines (${finalX.length} X × ${finalY.length} Y gridlines detected)`
        : 'Partial Vector Match (adjust sensitivity or min span)',
  };
}

export async function extractAxesFromSheetImage(
  imageDataUrl: string,
  sheetWidth: number,
  sheetHeight: number,
  options: PdfAxisExtractionOptions
): Promise<PdfAxisExtractionResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load sheet image for axis scan'));
    el.src = imageDataUrl;
  });

  // Analyze at up to 1400px longest side for crisp line detection without lag
  const maxDim = Math.max(sheetWidth, sheetHeight);
  const scale = maxDim > 1400 ? 1400 / maxDim : 1;
  const w = Math.max(64, Math.round(sheetWidth * scale));
  const h = Math.max(64, Math.round(sheetHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);

  const colDark = new Float32Array(w);
  const rowDark = new Float32Array(h);
  const colCont = new Float32Array(w);
  const rowCont = new Float32Array(h);

  // Sample pixel luminance (threshold < 185 = drawing ink)
  const darkThresh = 185;
  const borderX = Math.round(w * 0.025);
  const borderY = Math.round(h * 0.025);

  for (let y = borderY; y < h - borderY; y++) {
    let run = 0;
    let bestRun = 0;
    let darkCount = 0;
    for (let x = borderX; x < w - borderX; x++) {
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < darkThresh) {
        darkCount++;
        run++;
        if (run > bestRun) bestRun = run;
      } else {
        run = Math.max(0, run - 1);
      }
    }
    rowDark[y] = darkCount / (w - 2 * borderX);
    rowCont[y] = bestRun / (w - 2 * borderX);
  }

  for (let x = borderX; x < w - borderX; x++) {
    let run = 0;
    let bestRun = 0;
    let darkCount = 0;
    for (let y = borderY; y < h - borderY; y++) {
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < darkThresh) {
        darkCount++;
        run++;
        if (run > bestRun) bestRun = run;
      } else {
        run = Math.max(0, run - 1);
      }
    }
    colDark[x] = darkCount / (h - 2 * borderY);
    colCont[x] = bestRun / (h - 2 * borderY);
  }

  const pickPeaks = (
    density: Float32Array,
    cont: Float32Array,
    len: number,
    border: number,
    isVertical: boolean
  ): DetectedAxisLine[] => {
    const scoreArr = new Float32Array(len);
    let sum = 0;
    let cnt = 0;
    for (let i = border; i < len - border; i++) {
      // Combine 3-px max neighborhood so crisp 1px lines at subpixel positions aren't blurred out
      const d = Math.max(density[i - 1] || 0, density[i], density[i + 1] || 0);
      const c = Math.max(cont[i - 1] || 0, cont[i], cont[i + 1] || 0);
      const s = d * 0.7 + c * 0.3;
      scoreArr[i] = s;
      sum += s;
      cnt++;
    }
    const mean = cnt > 0 ? sum / cnt : 0;
    let varSum = 0;
    for (let i = border; i < len - border; i++) {
      varSum += (scoreArr[i] - mean) ** 2;
    }
    const std = Math.sqrt(varSum / Math.max(1, cnt));
    const sigmaK =
      options.sensitivity === 'strict' ? 2.1 : options.sensitivity === 'balanced' ? 1.45 : 1.0;
    const minCoverage = Math.max(options.minSpanRatio * 0.52, mean + sigmaK * std);

    const peaks: Array<{ idx: number; val: number }> = [];
    for (let i = border + 2; i < len - border - 2; i++) {
      const v = scoreArr[i];
      if (
        v >= minCoverage &&
        v >= scoreArr[i - 1] &&
        v >= scoreArr[i + 1]
      ) {
        peaks.push({ idx: i, val: v });
      }
    }

    const scaledMinGap = Math.max(12, options.minGapPx * scale);
    peaks.sort((a, b) => b.val - a.val);
    const chosen: Array<{ idx: number; val: number }> = [];
    for (const pk of peaks) {
      if (chosen.some((c) => Math.abs(c.idx - pk.idx) < scaledMinGap)) continue;
      chosen.push(pk);
      if (chosen.length >= 16) break;
    }
    chosen.sort((a, b) => a.idx - b.idx);

    const useNumeric = isVertical ? options.swapXYLabels : !options.swapXYLabels;
    return chosen.map((c, i) => ({
      id: `${isVertical ? 'ix' : 'iy'}-${i}`,
      posPx: Math.round(c.idx / scale),
      label: useNumeric ? String(i + 1) : makeAlphabetLabel(i),
      score: Math.round(c.val * 100),
      spanRatio: Number(c.val.toFixed(2)),
      isDashed: false,
      matchedBubble: false,
      enabled: true,
    }));
  };

  const xAxes = pickPeaks(colDark, colCont, w, borderX, true);
  const yAxes = pickPeaks(rowDark, rowCont, h, borderY, false);

  return {
    method: 'image-scan',
    xAxes,
    yAxes,
    boundsMinX: xAxes[0]?.posPx ?? Math.round(sheetWidth * 0.15),
    boundsMaxX: xAxes[xAxes.length - 1]?.posPx ?? Math.round(sheetWidth * 0.85),
    boundsMinY: yAxes[0]?.posPx ?? Math.round(sheetHeight * 0.15),
    boundsMaxY: yAxes[yAxes.length - 1]?.posPx ?? Math.round(sheetHeight * 0.85),
    suggestedPixelsPerMeter: null,
    confidenceLabel: `Image Line Scan (${xAxes.length} X × ${yAxes.length} Y axes found)`,
  };
}

export function buildGridConfigFromDetectedAxes(
  result: PdfAxisExtractionResult,
  pixelsPerMeter: number,
  options: {
    yUpward: boolean;
    firstXSpacingOverrideM?: number;
    axisCalibration?: {
      axisType: 'xAxes' | 'yAxes';
      fromId: string;
      toId: string;
      distanceM: number;
    };
  }
): { grid: StructuralGridConfig; computedPixelsPerMeter: number } | null {
  const activeX = result.xAxes.filter((a) => a.enabled);
  const activeY = result.yAxes.filter((a) => a.enabled);

  if (activeX.length < 2 && activeY.length < 2) return null;

  const sortedX = [...activeX].sort((a, b) => a.posPx - b.posPx);
  const sortedY = [...activeY].sort((a, b) =>
    options.yUpward ? b.posPx - a.posPx : a.posPx - b.posPx
  );

  let effectivePpm = pixelsPerMeter > 0 ? pixelsPerMeter : 72;

  if (options.axisCalibration && options.axisCalibration.distanceM > 0.1) {
    const pool = options.axisCalibration.axisType === 'xAxes' ? sortedX : sortedY;
    const a0 = pool.find((a) => a.id === options.axisCalibration!.fromId);
    const a1 = pool.find((a) => a.id === options.axisCalibration!.toId);
    if (a0 && a1 && a0.id !== a1.id) {
      const gapPx = Math.abs(a1.posPx - a0.posPx);
      if (gapPx > 8) {
        effectivePpm = Number((gapPx / options.axisCalibration.distanceM).toFixed(3));
      }
    }
  } else if (
    options.firstXSpacingOverrideM &&
    options.firstXSpacingOverrideM > 0.2 &&
    sortedX.length >= 2
  ) {
    const firstGapPx = Math.abs(sortedX[1].posPx - sortedX[0].posPx);
    if (firstGapPx > 10) {
      effectivePpm = Number((firstGapPx / options.firstXSpacingOverrideM).toFixed(3));
    }
  }

  const originX = sortedX[0]?.posPx ?? result.boundsMinX;
  const originY = sortedY[0]?.posPx ?? result.boundsMinY;

  const xAxes: GridAxisItem[] =
    sortedX.length >= 2
      ? sortedX.map((ax, idx) => ({
          id: `pdf-gx-${idx}-${Date.now()}`,
          label: ax.label,
          spacingFromPrevM:
            idx === 0
              ? 0
              : Math.max(0.2, Number(((ax.posPx - sortedX[idx - 1].posPx) / effectivePpm).toFixed(2))),
        }))
      : [
          { id: `pdf-gx-0-${Date.now()}`, label: 'A', spacingFromPrevM: 0 },
          {
            id: `pdf-gx-1-${Date.now()}`,
            label: 'B',
            spacingFromPrevM: Number(
              (Math.max(100, result.boundsMaxX - result.boundsMinX) / effectivePpm).toFixed(2)
            ),
          },
        ];

  const yAxes: GridAxisItem[] =
    sortedY.length >= 2
      ? sortedY.map((ay, idx) => ({
          id: `pdf-gy-${idx}-${Date.now()}`,
          label: ay.label,
          spacingFromPrevM:
            idx === 0
              ? 0
              : Math.max(
                  0.2,
                  Number((Math.abs(ay.posPx - sortedY[idx - 1].posPx) / effectivePpm).toFixed(2))
                ),
        }))
      : [
          { id: `pdf-gy-0-${Date.now()}`, label: '1', spacingFromPrevM: 0 },
          {
            id: `pdf-gy-1-${Date.now()}`,
            label: '2',
            spacingFromPrevM: Number(
              (Math.max(100, result.boundsMaxY - result.boundsMinY) / effectivePpm).toFixed(2)
            ),
          },
        ];

  return {
    grid: {
      enabled: true,
      showCcDimensions: true,
      snapToGrid: true,
      originX: Math.round(originX),
      originY: Math.round(originY),
      rotationDeg: 0,
      yInvert: options.yUpward,
      xAxes,
      yAxes,
    },
    computedPixelsPerMeter: effectivePpm,
  };
}
