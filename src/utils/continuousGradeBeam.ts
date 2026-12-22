import {
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics, distanceBetween, rebarUnitWeightKgPerM } from './geometry';
import { DetailedRebarLine, resolveItemComponentType } from './rebarDetailing';

export interface ContinuousGradeBeamSpan {
  id: string;
  label: string;
  lengthM: number;
  leftSupportMm: number;
  rightSupportMm: number;
  extraTopLeftCount: number;
  extraTopLeftDiaMm: number;
  extraTopRightCount: number;
  extraTopRightDiaMm: number;
  extraBotMidCount: number;
  extraBotMidDiaMm: number;
  stirrupSupportSpacingMm: number;
  stirrupMidSpacingMm: number;
  sourceItemId?: string;
}

export interface ContinuousGradeBeamConfig {
  mark: string;
  axisLabel: string;
  widthMm: number;
  depthMm: number;
  coverMm: number;
  concreteGrade: string;
  timesing: number;
  stockLengthM: number;
  lapMultiplier: number;
  hookMultiplier: number;
  topContCount: number;
  topContDiaMm: number;
  botContCount: number;
  botContDiaMm: number;
  sideBarCount: number;
  sideBarDiaMm: number;
  stirrupDiaMm: number;
  stirrupLegs: number;
  spans: ContinuousGradeBeamSpan[];
  /** Signature of traced plan grade beams used to detect drafting changes */
  planSignature?: string;
}

export interface ContinuousGradeBeamOutput {
  totalClearLengthM: number;
  totalRunLengthM: number;
  concreteVolumeM3: number;
  totalWeightKg: number;
  steelRatioKgPerM3: number;
  summaryText: string;
  spliceCountTop: number;
  spliceCountBot: number;
  splicePositionsM: number[];
  lines: DetailedRebarLine[];
  rebarEntries: Array<Omit<RebarEntry, 'id'>>;
}

export const CONTINUOUS_GB_MEMBER_ID = 'continuous-grade-beam';

export function makeDefaultSpan(
  index: number,
  lengthM = 4.0,
  overrides?: Partial<ContinuousGradeBeamSpan>
): ContinuousGradeBeamSpan {
  return {
    id: `cgb-sp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    label: `Span ${index + 1}`,
    lengthM: Math.max(0.5, Number(lengthM.toFixed(2))),
    leftSupportMm: 300,
    rightSupportMm: 300,
    extraTopLeftCount: index === 0 ? 0 : 2,
    extraTopLeftDiaMm: 16,
    extraTopRightCount: 2,
    extraTopRightDiaMm: 16,
    extraBotMidCount: 0,
    extraBotMidDiaMm: 16,
    stirrupSupportSpacingMm: 120,
    stirrupMidSpacingMm: 200,
    ...overrides,
  };
}

function extractCleanSpanLabel(item: TakeoffItem, fallbackIdx: number): string {
  const parenMatch = item.label.match(/\(([^)]+)\)/);
  if (parenMatch && parenMatch[1]) {
    const inner = parenMatch[1].trim();
    if (inner.length > 0 && inner.length <= 24) {
      return inner;
    }
  }
  const mark = (item.memberMark || '').trim();
  return mark || `GB${fallbackIdx + 1}`;
}

function findColumnWidthNearPointMm(
  pt: { x: number; y: number } | undefined,
  colItems: TakeoffItem[],
  ppm: number | null,
  fallbackMm = 300
): number {
  if (!pt || colItems.length === 0) return fallbackMm;
  const scale = ppm && ppm > 0 ? ppm : 72;
  const maxDistPx = 0.85 * scale;
  let bestDist = maxDistPx;
  let bestW = fallbackMm;
  for (const col of colItems) {
    const cPt = col.points[0];
    if (!cPt) continue;
    const d = distanceBetween(pt, cPt);
    if (d < bestDist) {
      bestDist = d;
      const w = col.dimensions?.widthMm ?? (col.dimensions?.overrideWidthM ? Math.round(col.dimensions.overrideWidthM * 1000) : 0);
      if (w >= 150) bestW = w;
    }
  }
  return bestW;
}

export function buildContinuousGradeBeamFromItems(
  items: TakeoffItem[],
  clsMap: Map<string, TakeoffClassification>,
  sheetPixelsPerMeterMap: Map<string, number | null>,
  scopeSheetId?: string | null
): ContinuousGradeBeamConfig {
  const gbItems = items.filter((it) => {
    if (scopeSheetId && it.sheetId !== scopeSheetId) return false;
    const t = resolveItemComponentType(it, clsMap.get(it.classificationId));
    return t === 'grade-beam';
  });

  if (gbItems.length === 0) {
    return {
      mark: 'GB-CONT',
      axisLabel: 'Continuous Grade Beam (Manual Entry)',
      widthMm: 250,
      depthMm: 450,
      coverMm: 40,
      concreteGrade: 'C25/30',
      timesing: 1,
      stockLengthM: 12,
      lapMultiplier: 40,
      hookMultiplier: 10,
      topContCount: 3,
      topContDiaMm: 16,
      botContCount: 3,
      botContDiaMm: 16,
      sideBarCount: 0,
      sideBarDiaMm: 12,
      stirrupDiaMm: 8,
      stirrupLegs: 2,
      spans: [
        makeDefaultSpan(0, 4.0, { label: '1–2', extraTopLeftCount: 0, extraTopRightCount: 2 }),
        makeDefaultSpan(1, 4.5, { label: '2–3', extraTopLeftCount: 2, extraTopRightCount: 2 }),
        makeDefaultSpan(2, 4.0, { label: '3–4', extraTopLeftCount: 2, extraTopRightCount: 0 }),
      ],
    };
  }

  const colItems = items.filter((it) => {
    if (scopeSheetId && it.sheetId !== scopeSheetId) return false;
    return resolveItemComponentType(it, clsMap.get(it.classificationId)) === 'column';
  });

  // Cross-section from traced grade beams
  const first = gbItems[0];
  const fDims = first.dimensions || {};
  const widthMm = Math.max(
    150,
    fDims.widthMm ?? (fDims.overrideWidthM ? Math.round(fDims.overrideWidthM * 1000) : 250)
  );
  const depthMm = Math.max(
    250,
    fDims.depthMm ?? (fDims.memberDepthM ? Math.round(fDims.memberDepthM * 1000) : 450)
  );
  const coverMm = fDims.rebarDetail?.coverMm ?? 40;
  const topContCount = fDims.rebarDetail?.topBarCount ?? 3;
  const topContDiaMm = fDims.rebarDetail?.topBarDiaMm ?? 16;
  const botContCount = fDims.rebarDetail?.bottomBarCount ?? 3;
  const botContDiaMm = fDims.rebarDetail?.bottomBarDiaMm ?? 16;
  const stirrupDiaMm = fDims.rebarDetail?.stirrupDiaMm ?? 8;
  const stirrupLegs = fDims.rebarDetail?.stirrupLegs ?? 2;
  const supSp = Math.max(75, Math.min(200, fDims.rebarDetail?.stirrupSpacingMm ?? 120));
  const midSp = Math.max(supSp, Math.min(300, Math.round((supSp * 1.5) / 10) * 10));

  const rawSpanDrafts: Array<{
    id: string;
    label: string;
    lengthM: number;
    leftSupportMm: number;
    rightSupportMm: number;
    sourceItemId: string;
  }> = [];

  gbItems.forEach((it, idx) => {
    const cls = clsMap.get(it.classificationId);
    const ppm = sheetPixelsPerMeterMap.get(it.sheetId) ?? null;
    const scale = ppm && ppm > 0 ? ppm : 72;
    const m = computeItemMetrics(
      it,
      ppm,
      cls?.wallHeightMeters ?? 3.0,
      cls?.defaultMemberDepthM ?? 0.15
    );
    const baseLabel = extractCleanSpanLabel(it, idx);
    const sheetCols = colItems.filter((c) => c.sheetId === it.sheetId);

    // If user drew a multi-segment polyline (3+ points), preserve each segment as an individual span!
    const validSegs: Array<{ lenM: number; p1: { x: number; y: number }; p2: { x: number; y: number } }> = [];
    if (!it.dimensions?.overrideLengthM && it.points.length >= 3) {
      for (let k = 0; k < it.points.length - 1; k++) {
        const px = distanceBetween(it.points[k], it.points[k + 1]);
        const lenM = px / scale;
        if (px > 4 && lenM >= 0.2) {
          validSegs.push({ lenM, p1: it.points[k], p2: it.points[k + 1] });
        }
      }
    }

    if (validSegs.length >= 2) {
      validSegs.forEach((seg, segIdx) => {
        rawSpanDrafts.push({
          id: `cgb-sp-${it.id}-${segIdx}`,
          label: `${baseLabel} S${segIdx + 1}`,
          lengthM: Number(Math.max(0.5, seg.lenM).toFixed(2)),
          leftSupportMm: findColumnWidthNearPointMm(seg.p1, sheetCols, ppm, 300),
          rightSupportMm: findColumnWidthNearPointMm(seg.p2, sheetCols, ppm, 300),
          sourceItemId: it.id,
        });
      });
    } else {
      const segLen = Math.max(0.5, m.rawLengthM > 0.2 ? m.rawLengthM : 4.0);
      rawSpanDrafts.push({
        id: `cgb-sp-${it.id}-0`,
        label: baseLabel,
        lengthM: Number(segLen.toFixed(2)),
        leftSupportMm: findColumnWidthNearPointMm(it.points[0], sheetCols, ppm, 300),
        rightSupportMm: findColumnWidthNearPointMm(
          it.points[it.points.length - 1],
          sheetCols,
          ppm,
          300
        ),
        sourceItemId: it.id,
      });
    }
  });

  const spans: ContinuousGradeBeamSpan[] = rawSpanDrafts.map((sp, spIdx) => ({
    id: sp.id,
    label: sp.label,
    lengthM: sp.lengthM,
    leftSupportMm: sp.leftSupportMm,
    rightSupportMm: sp.rightSupportMm,
    extraTopLeftCount: spIdx === 0 ? 0 : 2,
    extraTopLeftDiaMm: topContDiaMm,
    extraTopRightCount: spIdx === rawSpanDrafts.length - 1 ? 0 : 2,
    extraTopRightDiaMm: topContDiaMm,
    extraBotMidCount: 0,
    extraBotMidDiaMm: botContDiaMm,
    stirrupSupportSpacingMm: supSp,
    stirrupMidSpacingMm: midSp,
    sourceItemId: sp.sourceItemId,
  }));

  const planSignature = [
    widthMm,
    depthMm,
    coverMm,
    fDims.concreteGrade || 'C25/30',
    topContCount,
    topContDiaMm,
    botContCount,
    botContDiaMm,
    stirrupDiaMm,
    supSp,
    ...spans.map((s) => `${s.id}:${s.lengthM.toFixed(2)}:${s.label}:${s.leftSupportMm}:${s.rightSupportMm}`),
  ].join('|');

  const markPrefix =
    gbItems.length === 1 && (gbItems[0].memberMark || '').trim()
      ? (gbItems[0].memberMark || '').trim()
      : 'GB-CONT';

  return {
    mark: markPrefix,
    axisLabel: `All Grade Beams (${spans.length} Continuous Span${spans.length === 1 ? '' : 's'})`,
    widthMm,
    depthMm,
    coverMm,
    concreteGrade: fDims.concreteGrade || 'C25/30',
    timesing: 1,
    stockLengthM: 12,
    lapMultiplier: fDims.rebarDetail?.lapMultiplier ?? 40,
    hookMultiplier: fDims.rebarDetail?.hookMultiplier ?? 10,
    topContCount,
    topContDiaMm,
    botContCount,
    botContDiaMm,
    sideBarCount: depthMm >= 600 ? 2 : 0,
    sideBarDiaMm: 12,
    stirrupDiaMm,
    stirrupLegs,
    spans,
    planSignature,
  };
}

/**
 * Reconciles a persisted Continuous Grade Beam config with the current drafted plan.
 * - Whenever grade beams exist on the drafting sheet and their count/geometry/section changed
 *   (or the saved config is a stale manual fallback without a planSignature), the spans and
 *   section geometry automatically sync 1:1 from the drafted plan while preserving user edits
 *   on matching spans.
 */
export function reconcileContinuousGradeBeamWithPlan(
  saved: ContinuousGradeBeamConfig | null,
  planConfig: ContinuousGradeBeamConfig
): ContinuousGradeBeamConfig {
  if (!saved || !Array.isArray(saved.spans) || saved.spans.length === 0) {
    return planConfig;
  }

  // Plan has no drawn grade beams -> keep user's manual studio config
  if (!planConfig.planSignature) {
    return saved;
  }

  // Exact match with the drafted plan -> keep user's manual rebar adjustments untouched
  if (saved.planSignature === planConfig.planSignature) {
    return saved;
  }

  // Saved config was a stale unlinked fallback (no planSignature) -> replace cleanly with plan
  if (!saved.planSignature) {
    return planConfig;
  }

  // Plan was edited on drafting canvas (span added/deleted/resized/section edited):
  // Rebuild span list strictly from plan while preserving custom extra-bar/stirrup choices per span id
  const savedSpanById = new Map(saved.spans.map((sp) => [sp.id, sp]));
  const mergedSpans: ContinuousGradeBeamSpan[] = planConfig.spans.map((psp, idx) => {
    const prev = savedSpanById.get(psp.id);
    if (!prev) return psp;
    return {
      ...psp,
      extraTopLeftCount: idx === 0 && prev.extraTopLeftCount === 0 ? 0 : prev.extraTopLeftCount,
      extraTopLeftDiaMm: prev.extraTopLeftDiaMm,
      extraTopRightCount:
        idx === planConfig.spans.length - 1 && prev.extraTopRightCount === 0
          ? 0
          : prev.extraTopRightCount,
      extraTopRightDiaMm: prev.extraTopRightDiaMm,
      extraBotMidCount: prev.extraBotMidCount,
      extraBotMidDiaMm: prev.extraBotMidDiaMm,
      stirrupSupportSpacingMm: prev.stirrupSupportSpacingMm,
      stirrupMidSpacingMm: prev.stirrupMidSpacingMm,
    };
  });

  return {
    ...saved,
    mark: planConfig.mark,
    axisLabel: planConfig.axisLabel,
    widthMm: planConfig.widthMm,
    depthMm: planConfig.depthMm,
    coverMm: planConfig.coverMm,
    concreteGrade: planConfig.concreteGrade,
    spans: mergedSpans,
    planSignature: planConfig.planSignature,
  };
}

function createLine(params: {
  sheetId: string;
  member: string;
  barMark: string;
  roleLabel: string;
  shapeCode: string;
  diameterMm: number;
  shapeLengthM: number;
  barsPerMember: number;
  memberCount: number;
  shapeDiagramText: string;
  legsMm?: { a?: number; b?: number; c?: number; d?: number };
  spacingMm?: number;
  notes?: string;
}): DetailedRebarLine {
  const numBars = Math.max(1, Math.round(params.barsPerMember * params.memberCount));
  const unitWeightKgM = rebarUnitWeightKgPerM(params.diameterMm);
  const shapeLengthM = Math.max(0.05, params.shapeLengthM);
  const totalLengthM = shapeLengthM * numBars;
  const totalWeightKg = totalLengthM * unitWeightKgM;
  return {
    sheetId: params.sheetId,
    memberItemId: CONTINUOUS_GB_MEMBER_ID,
    member: params.member,
    memberType: 'grade-beam',
    barMark: params.barMark,
    roleLabel: params.roleLabel,
    shapeCode: params.shapeCode,
    diameterMm: params.diameterMm,
    shapeLengthM: Number(shapeLengthM.toFixed(3)),
    numBars,
    memberCount: params.memberCount,
    barsPerMember: params.barsPerMember,
    legsMm: params.legsMm,
    spacingMm: params.spacingMm,
    barSpacingMm: params.spacingMm,
    shapeDiagramText: params.shapeDiagramText,
    unitWeightKgM,
    totalLengthM,
    totalWeightKg,
    notes: params.notes,
  };
}

export function computeContinuousGradeBeamRebar(
  cfg: ContinuousGradeBeamConfig,
  sheetId: string
): ContinuousGradeBeamOutput {
  const spans = cfg.spans.length > 0 ? cfg.spans : [makeDefaultSpan(0, 4.0)];
  const bM = Math.max(0.15, cfg.widthMm / 1000);
  const hM = Math.max(0.2, cfg.depthMm / 1000);
  const cMm = Math.max(15, Math.min(75, cfg.coverMm));
  const cM = cMm / 1000;
  const timesing = Math.max(1, Math.round(cfg.timesing || 1));
  const stockM = Math.max(6, Math.min(18, cfg.stockLengthM || 12));
  const lapMult = Math.max(25, Math.min(60, cfg.lapMultiplier || 40));
  const hookMult = Math.max(6, Math.min(20, cfg.hookMultiplier || 10));

  const totalClearLengthM = spans.reduce((s, sp) => s + Math.max(0.3, sp.lengthM || 0), 0);
  const outerLeftM = Math.max(0.15, (spans[0].leftSupportMm || 300) / 1000);
  const outerRightM = Math.max(0.15, (spans[spans.length - 1].rightSupportMm || 300) / 1000);
  const totalRunLengthM = totalClearLengthM + outerLeftM / 2 + outerRightM / 2;

  const lines: DetailedRebarLine[] = [];
  const memberLabel = `${cfg.mark} (${spans.length} spans)`;

  let markIdx = 1;
  const nextMark = () => `${cfg.mark}-${String(markIdx++).padStart(2, '0')}`;

  // Helper for continuous run with end 90° hooks and stock-bar lap splices
  const buildContinuousRun = (
    count: number,
    diaMm: number,
    roleLabel: string
  ): { spliceCount: number; splicePositions: number[] } => {
    if (count <= 0 || diaMm <= 0) return { spliceCount: 0, splicePositions: [] };
    const dM = diaMm / 1000;
    const hookM = Math.max(0.15, Math.min(hM - 2 * cM, hookMult * dM));
    const lapM = lapMult * dM;
    const netRunM = Math.max(0.5, totalRunLengthM - 2 * cM);
    const spliceCount = netRunM > stockM ? Math.ceil((netRunM - stockM) / Math.max(1, stockM - lapM)) : 0;
    const cutLenM = netRunM + 2 * hookM + spliceCount * lapM;

    const splicePositions: number[] = [];
    for (let k = 1; k <= spliceCount; k++) {
      splicePositions.push((netRunM * k) / (spliceCount + 1));
    }

    lines.push(
      createLine({
        sheetId,
        member: memberLabel,
        barMark: nextMark(),
        roleLabel,
        shapeCode: '11',
        diameterMm: diaMm,
        shapeLengthM: cutLenM,
        barsPerMember: count,
        memberCount: timesing,
        legsMm: {
          a: Math.round(hookM * 1000),
          b: Math.round(netRunM * 1000),
          c: Math.round(hookM * 1000),
        },
        shapeDiagramText:
          spliceCount > 0
            ? `90° end hooks (${Math.round(hookM * 1000)}mm) + ${spliceCount}× ${lapMult}d lap (${Math.round(lapM * 1000)}mm)`
            : `Continuous ${netRunM.toFixed(2)}m + 2× ${Math.round(hookM * 1000)}mm hooks`,
        notes: `${spans.length} continuous spans (${totalRunLengthM.toFixed(2)}m total run)`,
      })
    );
    return { spliceCount, splicePositions };
  };

  // 1. Continuous Top Main Bars
  const topRes = buildContinuousRun(
    cfg.topContCount,
    cfg.topContDiaMm,
    `Continuous Top Bars (${cfg.topContCount}Φ${cfg.topContDiaMm})`
  );

  // 2. Continuous Bottom Main Bars
  const botRes = buildContinuousRun(
    cfg.botContCount,
    cfg.botContDiaMm,
    `Continuous Bottom Bars (${cfg.botContCount}Φ${cfg.botContDiaMm})`
  );

  // 3. Optional Side / Skin Bars for deep grade beams
  if (cfg.sideBarCount > 0) {
    const netRunM = Math.max(0.5, totalRunLengthM - 2 * cM);
    const lapM = (lapMult * cfg.sideBarDiaMm) / 1000;
    const spliceCount = netRunM > stockM ? Math.ceil((netRunM - stockM) / Math.max(1, stockM - lapM)) : 0;
    lines.push(
      createLine({
        sheetId,
        member: memberLabel,
        barMark: nextMark(),
        roleLabel: `Side / Skin Bars (${cfg.sideBarCount}Φ${cfg.sideBarDiaMm})`,
        shapeCode: '00',
        diameterMm: cfg.sideBarDiaMm,
        shapeLengthM: netRunM + spliceCount * lapM,
        barsPerMember: cfg.sideBarCount,
        memberCount: timesing,
        legsMm: { a: Math.round(netRunM * 1000) },
        shapeDiagramText: `Straight side/torsion bars${spliceCount > 0 ? ` + ${spliceCount}× lap` : ''}`,
      })
    );
  }

  // 4. Extra Top Support Bars (Negative Moment Bars) — Exterior Left, Interior Supports, Exterior Right
  spans.forEach((sp, idx) => {
    const prevSpan = idx > 0 ? spans[idx - 1] : null;
    if (idx === 0 && sp.extraTopLeftCount > 0) {
      const extL = 0.3 * sp.lengthM + (sp.leftSupportMm / 1000) + Math.max(0.15, (hookMult * sp.extraTopLeftDiaMm) / 1000);
      lines.push(
        createLine({
          sheetId,
          member: memberLabel,
          barMark: nextMark(),
          roleLabel: `Extra Top @ Left End (${sp.label})`,
          shapeCode: '11',
          diameterMm: sp.extraTopLeftDiaMm,
          shapeLengthM: extL,
          barsPerMember: sp.extraTopLeftCount,
          memberCount: timesing,
          legsMm: { a: Math.round(extL * 1000) },
          shapeDiagramText: `0.3×L + end anchorage hook`,
        })
      );
    }

    if (prevSpan && (prevSpan.extraTopRightCount > 0 || sp.extraTopLeftCount > 0)) {
      const supQty = Math.max(prevSpan.extraTopRightCount, sp.extraTopLeftCount);
      const supDia = Math.max(prevSpan.extraTopRightDiaMm, sp.extraTopLeftDiaMm);
      const supW = Math.max(0.2, ((prevSpan.rightSupportMm || sp.leftSupportMm || 300) / 1000));
      const cutL = 0.3 * prevSpan.lengthM + supW + 0.3 * sp.lengthM;
      lines.push(
        createLine({
          sheetId,
          member: memberLabel,
          barMark: nextMark(),
          roleLabel: `Extra Top @ Sup ${idx + 1} (${prevSpan.label}/${sp.label})`,
          shapeCode: '00',
          diameterMm: supDia,
          shapeLengthM: cutL,
          barsPerMember: supQty,
          memberCount: timesing,
          legsMm: { a: Math.round(cutL * 1000) },
          shapeDiagramText: `0.3L₁ (${(0.3 * prevSpan.lengthM).toFixed(2)}m) + Col + 0.3L₂ (${(0.3 * sp.lengthM).toFixed(2)}m)`,
        })
      );
    }

    if (idx === spans.length - 1 && sp.extraTopRightCount > 0) {
      const extR = 0.3 * sp.lengthM + (sp.rightSupportMm / 1000) + Math.max(0.15, (hookMult * sp.extraTopRightDiaMm) / 1000);
      lines.push(
        createLine({
          sheetId,
          member: memberLabel,
          barMark: nextMark(),
          roleLabel: `Extra Top @ Right End (${sp.label})`,
          shapeCode: '11',
          diameterMm: sp.extraTopRightDiaMm,
          shapeLengthM: extR,
          barsPerMember: sp.extraTopRightCount,
          memberCount: timesing,
          legsMm: { a: Math.round(extR * 1000) },
          shapeDiagramText: `0.3×L + end anchorage hook`,
        })
      );
    }

    // 5. Extra Bottom Midspan Bars (Positive Moment Bars)
    if (sp.extraBotMidCount > 0) {
      const midL = Math.max(0.8, 0.7 * sp.lengthM);
      lines.push(
        createLine({
          sheetId,
          member: memberLabel,
          barMark: nextMark(),
          roleLabel: `Extra Bottom Midspan (${sp.label})`,
          shapeCode: '00',
          diameterMm: sp.extraBotMidDiaMm,
          shapeLengthM: midL,
          barsPerMember: sp.extraBotMidCount,
          memberCount: timesing,
          legsMm: { a: Math.round(midL * 1000) },
          shapeDiagramText: `0.7×L centered positive moment bar`,
        })
      );
    }
  });

  // 6. Closed Stirrups (Aggregated Support Zones L/4 + Midspan Zone L/2 across all spans)
  const linkW = Math.max(0.08, bM - 2 * cM);
  const linkH = Math.max(0.1, hM - 2 * cM);
  const stHookM = Math.max(0.08, hookMult * (cfg.stirrupDiaMm / 1000));
  const singleLinkCutM = 2 * (linkW + linkH) + 2 * stHookM;
  const linkSetsPerPos = cfg.stirrupLegs >= 4 ? 2 : 1;

  let totalSupStirrups = 0;
  let totalMidStirrups = 0;
  spans.forEach((sp) => {
    const supZoneM = sp.lengthM * 0.25;
    const midZoneM = sp.lengthM * 0.5;
    const sSupM = Math.max(0.075, (sp.stirrupSupportSpacingMm || 120) / 1000);
    const sMidM = Math.max(0.075, (sp.stirrupMidSpacingMm || 200) / 1000);
    totalSupStirrups += (Math.floor(supZoneM / sSupM) + 1) * 2 * linkSetsPerPos;
    totalMidStirrups += Math.max(1, Math.floor(midZoneM / sMidM)) * linkSetsPerPos;
  });

  const avgSupSpMm = Math.round(
    spans.reduce((s, sp) => s + (sp.stirrupSupportSpacingMm || 120), 0) / spans.length
  );
  const avgMidSpMm = Math.round(
    spans.reduce((s, sp) => s + (sp.stirrupMidSpacingMm || 200), 0) / spans.length
  );

  lines.push(
    createLine({
      sheetId,
      member: memberLabel,
      barMark: nextMark(),
      roleLabel: `Stirrups Support Zones (L/4 ends · Φ${cfg.stirrupDiaMm} c/c ${avgSupSpMm})`,
      shapeCode: '51',
      diameterMm: cfg.stirrupDiaMm,
      shapeLengthM: singleLinkCutM,
      barsPerMember: totalSupStirrups,
      memberCount: timesing,
      spacingMm: avgSupSpMm,
      legsMm: {
        a: Math.round(linkW * 1000),
        b: Math.round(linkH * 1000),
        c: Math.round(stHookM * 1000),
      },
      shapeDiagramText: `Closed Link ${Math.round(linkW * 1000)}×${Math.round(linkH * 1000)}mm (${cfg.stirrupLegs}-leg)`,
    })
  );

  lines.push(
    createLine({
      sheetId,
      member: memberLabel,
      barMark: nextMark(),
      roleLabel: `Stirrups Midspan Zones (L/2 · Φ${cfg.stirrupDiaMm} c/c ${avgMidSpMm})`,
      shapeCode: '51',
      diameterMm: cfg.stirrupDiaMm,
      shapeLengthM: singleLinkCutM,
      barsPerMember: totalMidStirrups,
      memberCount: timesing,
      spacingMm: avgMidSpMm,
      legsMm: {
        a: Math.round(linkW * 1000),
        b: Math.round(linkH * 1000),
        c: Math.round(stHookM * 1000),
      },
      shapeDiagramText: `Closed Link ${Math.round(linkW * 1000)}×${Math.round(linkH * 1000)}mm (${cfg.stirrupLegs}-leg)`,
    })
  );

  const concreteVolumeM3 = totalRunLengthM * bM * hM * timesing;
  const totalWeightKg = lines.reduce((s, ln) => s + ln.totalWeightKg, 0);
  const steelRatioKgPerM3 = concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0;

  const summaryText = `CONT ${cfg.topContCount}Φ${cfg.topContDiaMm} T + ${cfg.botContCount}Φ${cfg.botContDiaMm} B · Φ${cfg.stirrupDiaMm} c/c ${avgSupSpMm}/${avgMidSpMm}mm (${spans.length} spans, ${totalRunLengthM.toFixed(2)}m)`;

  const rebarEntries: Array<Omit<RebarEntry, 'id'>> = lines.map((ln) => ({
    sheetId,
    memberItemId: CONTINUOUS_GB_MEMBER_ID,
    member: ln.member,
    barMark: ln.barMark,
    diameterMm: ln.diameterMm,
    shapeCode: ln.shapeCode,
    shapeLengthM: ln.shapeLengthM,
    numBars: ln.numBars,
    memberCount: ln.memberCount,
    barsPerMember: ln.barsPerMember,
    legsMm: ln.legsMm,
    spacingMm: ln.spacingMm,
    notes: ln.notes,
  }));

  return {
    totalClearLengthM,
    totalRunLengthM,
    concreteVolumeM3,
    totalWeightKg,
    steelRatioKgPerM3,
    summaryText,
    spliceCountTop: topRes.spliceCount,
    spliceCountBot: botRes.spliceCount,
    splicePositionsM: topRes.splicePositions,
    lines,
    rebarEntries,
  };
}
