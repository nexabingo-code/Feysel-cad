import {
  isBeamComponentType,
  RebarDetailConfig,
  RebarEntry,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics, rebarUnitWeightKgPerM } from './geometry';

export interface DetailedRebarLine extends Omit<RebarEntry, 'id'> {
  memberType?: StructuralComponentType;
  roleLabel: string;
  shapeDiagramText: string;
  unitWeightKgM: number;
  totalLengthM: number;
  totalWeightKg: number;
  barSpacingMm?: number;
}

export function detailedLineToRebarEntry(line: DetailedRebarLine): Omit<RebarEntry, 'id'> {
  return {
    sheetId: line.sheetId,
    memberItemId: line.memberItemId,
    member: line.member,
    barMark: line.barMark,
    diameterMm: line.diameterMm,
    shapeCode: line.shapeCode,
    shapeLengthM: line.shapeLengthM,
    numBars: line.numBars,
    memberCount: line.memberCount,
    barsPerMember: line.barsPerMember,
    legsMm: line.legsMm,
    spacingMm: line.spacingMm ?? line.barSpacingMm,
    notes: line.notes,
  };
}

export interface MemberRebarDetailOutput {
  memberType: StructuralComponentType;
  memberMark: string;
  detail: RebarDetailConfig;
  dimensions: {
    bMm: number;
    hMm: number;
    tMm: number;
    spanM: number;
    lxM: number;
    lyM: number;
    timesing: number;
  };
  lines: DetailedRebarLine[];
  summaryText: string;
  totalWeightKg: number;
  concreteVolumeM3: number;
  steelRatioKgPerM3: number;
}

export function resolveItemComponentType(
  item: TakeoffItem,
  cls?: TakeoffClassification
): StructuralComponentType {
  if (item.componentType) return item.componentType;
  if (item.classificationId === 'cls-columns') return 'column';
  if (item.classificationId === 'cls-footings') return 'footing';
  if (item.classificationId === 'cls-beams') return 'beam';
  if (item.classificationId === 'cls-grade-beams') return 'grade-beam';
  if (item.classificationId === 'cls-shear-walls') return 'shear-wall';
  if (item.classificationId === 'cls-lift-cores') return 'lift-core';
  if (item.classificationId === 'cls-stairs') return 'stair';
  if (item.classificationId === 'cls-partition-walls') return 'hcb-wall';
  if (item.classificationId === 'cls-doors') return 'door';
  if (item.classificationId === 'cls-windows') return 'window';
  if (item.classificationId === 'cls-plumbing') return 'plumbing';
  if (item.classificationId === 'cls-electrical') return 'electrical';
  if (item.classificationId === 'cls-floor-area') return 'room-finish';
  if (item.classificationId === 'cls-roof-truss') {
    return item.geometryType === 'linear' ? 'truss' : 'roofing';
  }
  if (item.classificationId === 'cls-slabs') {
    return item.geometryType === 'linear' ? 'beam' : 'slab';
  }
  if (cls?.boqDivision === 'Substructure / Superstructure Concrete') {
    return item.geometryType === 'linear'
      ? 'beam'
      : item.geometryType === 'count'
      ? 'column'
      : 'slab';
  }
  return item.geometryType === 'linear'
    ? 'hcb-wall'
    : item.geometryType === 'count'
    ? 'custom'
    : 'room-finish';
}

function parseSummaryHints(summary?: string): Partial<RebarDetailConfig> {
  if (!summary) return {};
  const out: Partial<RebarDetailConfig> = {};
  const upper = summary.toUpperCase();

  // Match Top/Bottom pattern e.g. "3Φ16 T + 3Φ16 B"
  const topMatch = upper.match(/(\d+)\s*[ΦØD]\s*(\d+)\s*T\b/);
  const botMatch = upper.match(/(\d+)\s*[ΦØD]\s*(\d+)\s*B\b/);
  if (topMatch) {
    out.topBarCount = Math.max(2, parseInt(topMatch[1], 10));
    out.topBarDiaMm = parseInt(topMatch[2], 10);
  }
  if (botMatch) {
    out.bottomBarCount = Math.max(2, parseInt(botMatch[1], 10));
    out.bottomBarDiaMm = parseInt(botMatch[2], 10);
  }

  // Match general main bar e.g. "8Φ16" when T/B not explicit
  if (!topMatch && !botMatch) {
    const mainMatch = upper.match(/(\d+)\s*[ΦØD]\s*(\d+)/);
    if (mainMatch) {
      out.bottomBarCount = Math.max(4, parseInt(mainMatch[1], 10));
      out.bottomBarDiaMm = parseInt(mainMatch[2], 10);
    }
  }

  // Match stirrup / mesh spacing e.g. "Φ8 c/c 150mm" or "Φ12 c/c 150mm B/W"
  const spacingMatch = upper.match(/[ΦØD]\s*(\d+)\s*(?:C\/C|@)\s*(\d+)/);
  if (spacingMatch) {
    const dia = parseInt(spacingMatch[1], 10);
    const sp = parseInt(spacingMatch[2], 10);
    if (dia <= 10 && !upper.includes('B/W') && !upper.includes('T&B')) {
      out.stirrupDiaMm = dia;
      out.stirrupSpacingMm = Math.max(75, Math.min(400, sp));
    } else {
      out.meshBarDiaMm = dia;
      out.meshSpacingMm = Math.max(100, Math.min(350, sp));
    }
  }

  return out;
}

export function getDefaultRebarDetail(
  type: StructuralComponentType,
  existing?: Partial<RebarDetailConfig>,
  summary?: string
): RebarDetailConfig {
  const hints = parseSummaryHints(summary);

  let base: RebarDetailConfig;
  if (type === 'footing') {
    base = {
      coverMm: 50,
      topBarCount: 0,
      topBarDiaMm: 12,
      bottomBarCount: 0,
      bottomBarDiaMm: 12,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 200,
      stirrupLegs: 2,
      meshBarDiaMm: 12,
      meshSpacingMm: 150,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else if (type === 'column') {
    base = {
      coverMm: 30,
      topBarCount: 0,
      topBarDiaMm: 16,
      bottomBarCount: 8,
      bottomBarDiaMm: 16,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 150,
      stirrupLegs: 2,
      meshBarDiaMm: 10,
      meshSpacingMm: 180,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else if (type === 'slab') {
    base = {
      coverMm: 25,
      topBarCount: 0,
      topBarDiaMm: 10,
      bottomBarCount: 0,
      bottomBarDiaMm: 10,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 200,
      stirrupLegs: 2,
      meshBarDiaMm: 10,
      meshSpacingMm: 180,
      topMeshBarDiaMm: 10,
      topMeshSpacingMm: 200,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else if (type === 'shear-wall' || type === 'lift-core') {
    base = {
      coverMm: type === 'lift-core' ? 35 : 30,
      topBarCount: 0,
      topBarDiaMm: 12,
      bottomBarCount: type === 'lift-core' ? 12 : 8,
      bottomBarDiaMm: 16,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 150,
      stirrupLegs: 2,
      meshBarDiaMm: 12,
      meshSpacingMm: 150,
      topMeshBarDiaMm: 10,
      topMeshSpacingMm: 200,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else if (type === 'stair') {
    base = {
      coverMm: 25,
      topBarCount: 0,
      topBarDiaMm: 10,
      bottomBarCount: 0,
      bottomBarDiaMm: 12,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 200,
      stirrupLegs: 2,
      meshBarDiaMm: 12,
      meshSpacingMm: 150,
      topMeshBarDiaMm: 8,
      topMeshSpacingMm: 200,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else if (type === 'top-tie-beam') {
    base = {
      coverMm: 30,
      topBarCount: 2,
      topBarDiaMm: 14,
      bottomBarCount: 2,
      bottomBarDiaMm: 14,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 180,
      stirrupLegs: 2,
      meshBarDiaMm: 10,
      meshSpacingMm: 180,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  } else {
    // Grade Beam, Intermediate Beam, Floor Beam
    base = {
      coverMm: type === 'grade-beam' ? 40 : 30,
      topBarCount: 3,
      topBarDiaMm: 16,
      bottomBarCount: 3,
      bottomBarDiaMm: 16,
      stirrupDiaMm: 8,
      stirrupSpacingMm: 150,
      stirrupLegs: 2,
      meshBarDiaMm: 10,
      meshSpacingMm: 180,
      hookMultiplier: 10,
      lapMultiplier: 40,
    };
  }

  return {
    ...base,
    ...hints,
    ...(existing || {}),
  };
}

export function computeMemberRebarDetail(
  item: TakeoffItem,
  cls: TakeoffClassification | undefined,
  pixelsPerMeter: number | null,
  overrideDetail?: RebarDetailConfig
): MemberRebarDetailOutput {
  const memberType = resolveItemComponentType(item, cls);
  const dims = item.dimensions || {};
  const detail = overrideDetail ?? getDefaultRebarDetail(memberType, dims.rebarDetail, item.reinforcementSummary);
  const metrics = computeItemMetrics(
    item,
    pixelsPerMeter,
    cls?.wallHeightMeters ?? 3.0,
    cls?.defaultMemberDepthM ?? 0.15
  );
  const timesing = metrics.timesing;
  const mark =
    (item.memberMark || '').trim() ||
    item.label.split(/\s+/)[0]?.slice(0, 6) ||
    'M1';

  const cMm = Math.max(15, Math.min(75, detail.coverMm));
  const cM = cMm / 1000;
  const scale = pixelsPerMeter && pixelsPerMeter > 0 ? pixelsPerMeter : 72;

  const lines: DetailedRebarLine[] = [];

  const applyManualOverrideIfActive = (
    out: MemberRebarDetailOutput
  ): MemberRebarDetailOutput => {
    if (!detail.manualMode || !Array.isArray(detail.manualLines) || detail.manualLines.length === 0) {
      return out;
    }
    const manualDetailedLines: DetailedRebarLine[] = detail.manualLines.map((ml, idx) => {
      const mCount = Math.max(1, Number(ml.memberCount) || 1);
      const barsPerM = Math.max(1, Number(ml.barsPerMember) || 1);
      const numBars = Math.round(mCount * barsPerM);
      const cutL = Math.max(0.05, Number(ml.shapeLengthM) || 0.05);
      const dia = Math.max(6, Number(ml.diameterMm) || 10);
      const unitWeightKgM = rebarUnitWeightKgPerM(dia);
      const totalLengthM = cutL * numBars;
      const totalWeightKg = totalLengthM * unitWeightKgM;
      const legSummary = ml.legsMm
        ? [
            ml.legsMm.a ? `A=${ml.legsMm.a}` : '',
            ml.legsMm.b ? `B=${ml.legsMm.b}` : '',
            ml.legsMm.c ? `C=${ml.legsMm.c}` : '',
            ml.legsMm.d ? `D=${ml.legsMm.d}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
      return {
        sheetId: item.sheetId,
        memberItemId: item.id,
        memberType: out.memberType,
        member: `${mark} (${item.label})`,
        barMark: (ml.barMark || `${mark}-${String(idx + 1).padStart(2, '0')}`).trim(),
        diameterMm: dia,
        shapeCode: ml.shapeCode || '00',
        shapeLengthM: Number(cutL.toFixed(3)),
        numBars,
        memberCount: mCount,
        barsPerMember: barsPerM,
        legsMm: ml.legsMm,
        spacingMm: ml.spacingMm,
        barSpacingMm: ml.spacingMm,
        notes: ml.notes,
        roleLabel: ml.roleLabel || 'Manual Bar',
        shapeDiagramText:
          ml.shapeDiagramText || legSummary || `Manual cut L=${cutL.toFixed(2)}m`,
        unitWeightKgM,
        totalLengthM,
        totalWeightKg,
      };
    });
    const totalWeightKg = manualDetailedLines.reduce((a, b) => a + b.totalWeightKg, 0);
    const manualSummary =
      manualDetailedLines.length > 0
        ? `Manual (${manualDetailedLines.length} lines · ${totalWeightKg.toFixed(1)} kg)`
        : out.summaryText;
    return {
      ...out,
      lines: manualDetailedLines,
      summaryText: manualSummary,
      totalWeightKg,
      steelRatioKgPerM3: out.concreteVolumeM3 > 0 ? totalWeightKg / out.concreteVolumeM3 : 0,
    };
  };

  const pushLine = (entry: Omit<DetailedRebarLine, 'unitWeightKgM' | 'totalLengthM' | 'totalWeightKg'>) => {
    const unitWeightKgM = rebarUnitWeightKgPerM(entry.diameterMm);
    const totalLengthM = entry.shapeLengthM * entry.numBars;
    const totalWeightKg = totalLengthM * unitWeightKgM;
    lines.push({
      ...entry,
      unitWeightKgM,
      totalLengthM,
      totalWeightKg,
    });
  };

  let bMm = dims.widthMm && dims.widthMm > 0 ? dims.widthMm : 300;
  let hMm = dims.depthMm && dims.depthMm > 0 ? dims.depthMm : 450;
  let tMm = dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm : 150;
  let spanM = metrics.rawLengthM > 0.2 ? metrics.rawLengthM : 4.0;
  let lxM = spanM;
  let lyM = bMm / 1000;

  if (isBeamComponentType(memberType)) {
    bMm = dims.widthMm && dims.widthMm > 0 ? dims.widthMm : Math.round((metrics.rawWidthM || 0.25) * 1000);
    hMm = dims.depthMm && dims.depthMm > 0 ? dims.depthMm : Math.round((dims.memberDepthM ?? 0.45) * 1000);
    tMm = bMm;
    spanM = metrics.rawLengthM > 0.2 ? metrics.rawLengthM : 4.2;
    lxM = spanM;
    lyM = bMm / 1000;

    const legHeightM = Math.max(0.12, (hMm - 2 * cMm) / 1000);
    const topHookM = (detail.hookMultiplier * detail.topBarDiaMm) / 1000;
    const botHookM = (detail.hookMultiplier * detail.bottomBarDiaMm) / 1000;

    const topCutM = Number((Math.max(0.4, spanM - 2 * cM) + 2 * legHeightM + 2 * topHookM).toFixed(2));
    const botCutM = Number((Math.max(0.4, spanM - 2 * cM) + 2 * legHeightM + 2 * botHookM).toFixed(2));

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-01`,
      diameterMm: detail.topBarDiaMm,
      shapeCode: '21',
      shapeLengthM: topCutM,
      numBars: Math.max(1, detail.topBarCount) * timesing,
      roleLabel: 'Top Longitudinal',
      shapeDiagramText: `L=${Math.max(0.3, spanM - 2 * cM).toFixed(2)}m + 2×${legHeightM.toFixed(2)}m hooks`,
    });

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-02`,
      diameterMm: detail.bottomBarDiaMm,
      shapeCode: '21',
      shapeLengthM: botCutM,
      numBars: Math.max(1, detail.bottomBarCount) * timesing,
      roleLabel: 'Bottom Longitudinal',
      shapeDiagramText: `L=${Math.max(0.3, spanM - 2 * cM).toFixed(2)}m + 2×${legHeightM.toFixed(2)}m hooks`,
    });

    const coreW = Math.max(60, bMm - 2 * cMm);
    const coreH = Math.max(80, hMm - 2 * cMm);
    const hookAllowMm = Math.max(120, 2 * detail.hookMultiplier * detail.stirrupDiaMm);
    const stirrupCutM = Number(((2 * (coreW + coreH) + hookAllowMm) / 1000).toFixed(2));
    const spMm = Math.max(75, detail.stirrupSpacingMm);
    const stirrupQtySingle = Math.max(2, Math.ceil((spanM * 1000 - 100) / spMm) + 1);

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-03`,
      diameterMm: detail.stirrupDiaMm,
      shapeCode: '51',
      shapeLengthM: stirrupCutM,
      numBars: stirrupQtySingle * timesing,
      roleLabel: `Stirrups c/c ${spMm}mm`,
      shapeDiagramText: `${coreW}×${coreH}mm closed link + 135° hooks`,
      barSpacingMm: spMm,
    });

    if (detail.stirrupLegs >= 4) {
      const innerTieCutM = Number(((coreH + hookAllowMm) / 1000).toFixed(2));
      pushLine({
        sheetId: item.sheetId,
        memberItemId: item.id,
        memberType,
        member: `${mark} (${item.label})`,
        barMark: `${mark}-04`,
        diameterMm: detail.stirrupDiaMm,
        shapeCode: '51',
        shapeLengthM: innerTieCutM,
        numBars: stirrupQtySingle * timesing,
        roleLabel: `Inner Crossties (4-leg)`,
        shapeDiagramText: `h=${coreH}mm vertical link`,
        barSpacingMm: spMm,
      });
    }

    const summaryText = `${detail.topBarCount}Φ${detail.topBarDiaMm} T + ${detail.bottomBarCount}Φ${detail.bottomBarDiaMm} B · Φ${detail.stirrupDiaMm} c/c ${spMm}mm`;
    const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
    const concreteVolumeM3 =
      metrics.volumeM3 > 0 ? metrics.volumeM3 : (bMm / 1000) * (hMm / 1000) * spanM * timesing;

    return applyManualOverrideIfActive({
      memberType,
      memberMark: mark,
      detail,
      dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
      lines,
      summaryText,
      totalWeightKg,
      concreteVolumeM3,
      steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
    });
  }

  if (memberType === 'column') {
    bMm = dims.widthMm && dims.widthMm > 0 ? dims.widthMm : Math.round((metrics.rawWidthM || 0.3) * 1000);
    tMm =
      dims.thicknessMm && dims.thicknessMm > 0
        ? dims.thicknessMm
        : dims.depthMm && dims.depthMm <= 1200
        ? dims.depthMm
        : Math.round((metrics.rawLengthM || 0.3) * 1000);
    hMm =
      dims.depthMm && dims.depthMm > 1200
        ? dims.depthMm
        : Math.round((dims.memberDepthM ?? (cls?.wallHeightMeters || 3.0)) * 1000);
    spanM = hMm / 1000;
    lxM = bMm / 1000;
    lyM = tMm / 1000;

    const mainCount = Math.max(4, detail.bottomBarCount || 8);
    const lapM = (detail.lapMultiplier * detail.bottomBarDiaMm) / 1000;
    const colBarCutM = Number((spanM + lapM).toFixed(2));

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-01`,
      diameterMm: detail.bottomBarDiaMm,
      shapeCode: '11',
      shapeLengthM: colBarCutM,
      numBars: mainCount * timesing,
      roleLabel: 'Main Vertical + Starter Lap',
      shapeDiagramText: `H=${spanM.toFixed(2)}m + ${detail.lapMultiplier}d (${lapM.toFixed(2)}m) splice`,
    });

    const coreB = Math.max(80, bMm - 2 * cMm);
    const coreT = Math.max(80, tMm - 2 * cMm);
    const hookAllowMm = Math.max(120, 2 * detail.hookMultiplier * detail.stirrupDiaMm);
    const tieCutM = Number(((2 * (coreB + coreT) + hookAllowMm) / 1000).toFixed(2));
    const spMm = Math.max(75, detail.stirrupSpacingMm);
    const tieQtySingle = Math.max(4, Math.ceil(hMm / spMm) + 1);

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-02`,
      diameterMm: detail.stirrupDiaMm,
      shapeCode: '51',
      shapeLengthM: tieCutM,
      numBars: tieQtySingle * timesing,
      roleLabel: `Outer Links c/c ${spMm}mm`,
      shapeDiagramText: `${coreB}×${coreT}mm closed tie + 135° hooks`,
      barSpacingMm: spMm,
    });

    if (detail.stirrupLegs >= 4 || mainCount >= 8) {
      const diaCore = Math.round(Math.hypot(coreB / 2, coreT / 2) * 4 + hookAllowMm);
      const innerCutM = Number((diaCore / 1000).toFixed(2));
      if (detail.stirrupLegs >= 4) {
        pushLine({
          sheetId: item.sheetId,
          memberItemId: item.id,
          memberType,
          member: `${mark} (${item.label})`,
          barMark: `${mark}-03`,
          diameterMm: detail.stirrupDiaMm,
          shapeCode: '51',
          shapeLengthM: innerCutM,
          numBars: tieQtySingle * timesing,
          roleLabel: 'Diamond Inner Link',
          shapeDiagramText: `Diamond core tie c/c ${spMm}mm`,
          barSpacingMm: spMm,
        });
      }
    }

    const summaryText = `${mainCount}Φ${detail.bottomBarDiaMm} · Φ${detail.stirrupDiaMm} c/c ${spMm}mm`;
    const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
    const concreteVolumeM3 =
      metrics.volumeM3 > 0 ? metrics.volumeM3 : (bMm / 1000) * (tMm / 1000) * spanM * timesing;

    return applyManualOverrideIfActive({
      memberType,
      memberMark: mark,
      detail,
      dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
      lines,
      summaryText,
      totalWeightKg,
      concreteVolumeM3,
      steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
    });
  }

  if (memberType === 'footing') {
    bMm = dims.widthMm && dims.widthMm > 0 ? dims.widthMm : Math.round((metrics.rawWidthM || 1.5) * 1000);
    hMm = dims.depthMm && dims.depthMm > 0 ? dims.depthMm : Math.round((metrics.rawLengthM || 1.5) * 1000);
    tMm = dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm : Math.round((dims.memberDepthM ?? 0.45) * 1000);
    lxM = bMm / 1000;
    lyM = hMm / 1000;
    spanM = tMm / 1000;

    const upturnM = Math.max(0.15, (tMm - 2 * cMm) / 1000);
    const lenXM = Math.max(0.3, lxM - 2 * cM);
    const lenYM = Math.max(0.3, lyM - 2 * cM);
    const cutXM = Number((lenXM + 2 * upturnM).toFixed(2));
    const cutYM = Number((lenYM + 2 * upturnM).toFixed(2));
    const spMm = Math.max(100, detail.meshSpacingMm);

    const countX = Math.max(2, Math.floor((hMm - 2 * cMm) / spMm) + 1);
    const countY = Math.max(2, Math.floor((bMm - 2 * cMm) / spMm) + 1);

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-01`,
      diameterMm: detail.meshBarDiaMm,
      shapeCode: '21',
      shapeLengthM: cutXM,
      numBars: countX * timesing,
      roleLabel: `Bottom Mat X c/c ${spMm}mm`,
      shapeDiagramText: `L=${lenXM.toFixed(2)}m + 2×${upturnM.toFixed(2)}m U-hooks`,
      barSpacingMm: spMm,
    });

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-02`,
      diameterMm: detail.meshBarDiaMm,
      shapeCode: '21',
      shapeLengthM: cutYM,
      numBars: countY * timesing,
      roleLabel: `Bottom Mat Y c/c ${spMm}mm`,
      shapeDiagramText: `L=${lenYM.toFixed(2)}m + 2×${upturnM.toFixed(2)}m U-hooks`,
      barSpacingMm: spMm,
    });

    const summaryText = `Φ${detail.meshBarDiaMm} c/c ${spMm}mm B/W`;
    const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
    const concreteVolumeM3 =
      metrics.volumeM3 > 0 ? metrics.volumeM3 : lxM * lyM * (tMm / 1000) * timesing;

    return applyManualOverrideIfActive({
      memberType,
      memberMark: mark,
      detail,
      dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
      lines,
      summaryText,
      totalWeightKg,
      concreteVolumeM3,
      steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
    });
  }

  if (memberType === 'shear-wall' || memberType === 'lift-core') {
    tMm = dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm : memberType === 'lift-core' ? 250 : 200;
    bMm = tMm;
    hMm = dims.depthMm && dims.depthMm > 600 ? dims.depthMm : Math.round((dims.memberDepthM ?? 3.0) * 1000);
    spanM = metrics.perimeterM > 0.2 ? metrics.perimeterM / timesing : memberType === 'lift-core' ? 8.0 : 4.0;
    lxM = spanM;
    lyM = hMm / 1000;

    const vertDia = Math.max(8, detail.meshBarDiaMm || 12);
    const vertSpMm = Math.max(100, detail.meshSpacingMm || 150);
    const horzDia = Math.max(8, detail.topMeshBarDiaMm || 10);
    const horzSpMm = Math.max(100, detail.topMeshSpacingMm || 200);
    const lapM = (detail.lapMultiplier * vertDia) / 1000;
    const hookM = (detail.hookMultiplier * horzDia) / 1000;

    const vertQtySingle = Math.max(4, Math.ceil((spanM * 1000) / vertSpMm) + 1) * 2; // 2 curtains
    const vertCutM = Number((lyM + lapM).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-01`,
      diameterMm: vertDia,
      shapeCode: '11',
      shapeLengthM: vertCutM,
      numBars: vertQtySingle * timesing,
      barsPerMember: vertQtySingle,
      memberCount: timesing,
      roleLabel: `Vertical 2× Curtain c/c ${vertSpMm}mm`,
      shapeDiagramText: `H=${lyM.toFixed(2)}m + ${detail.lapMultiplier}d lap`,
      barSpacingMm: vertSpMm,
    });

    const horzQtySingle = Math.max(4, Math.ceil(hMm / horzSpMm) + 1) * 2; // 2 curtains
    const horzCutM = Number((spanM + 2 * hookM).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-02`,
      diameterMm: horzDia,
      shapeCode: '21',
      shapeLengthM: horzCutM,
      numBars: horzQtySingle * timesing,
      barsPerMember: horzQtySingle,
      memberCount: timesing,
      roleLabel: `Horizontal 2× Curtain c/c ${horzSpMm}mm`,
      shapeDiagramText: `L=${spanM.toFixed(2)}m + 2×${hookM.toFixed(2)}m hooks`,
      barSpacingMm: horzSpMm,
    });

    const bndCount = Math.max(4, detail.bottomBarCount || (memberType === 'lift-core' ? 12 : 8));
    const bndDia = Math.max(12, detail.bottomBarDiaMm || 16);
    const bndCutM = Number((lyM + (detail.lapMultiplier * bndDia) / 1000).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-03`,
      diameterMm: bndDia,
      shapeCode: '11',
      shapeLengthM: bndCutM,
      numBars: bndCount * timesing,
      barsPerMember: bndCount,
      memberCount: timesing,
      roleLabel: memberType === 'lift-core' ? 'Corner Boundary Bars' : 'Boundary Zone Bars',
      shapeDiagramText: `H=${lyM.toFixed(2)}m + ${detail.lapMultiplier}d starter`,
    });

    const tieSpMm = Math.max(100, detail.stirrupSpacingMm || 150);
    const tieQtySingle = Math.max(4, Math.ceil(hMm / tieSpMm) + 1) * 2;
    const coreT = Math.max(80, tMm - 2 * cMm);
    const tieCutM = Number(((2 * (coreT + 300) + 2 * detail.hookMultiplier * detail.stirrupDiaMm) / 1000).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType,
      member: `${mark} (${item.label})`,
      barMark: `${mark}-04`,
      diameterMm: detail.stirrupDiaMm,
      shapeCode: '51',
      shapeLengthM: tieCutM,
      numBars: tieQtySingle * timesing,
      barsPerMember: tieQtySingle,
      memberCount: timesing,
      roleLabel: `Boundary Links c/c ${tieSpMm}mm`,
      shapeDiagramText: `${coreT}×300mm closed confinement tie`,
      barSpacingMm: tieSpMm,
    });

    const summaryText = `2×Φ${vertDia}@${vertSpMm}V · 2×Φ${horzDia}@${horzSpMm}H · Bnd ${bndCount}Φ${bndDia}`;
    const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
    const concreteVolumeM3 =
      metrics.volumeM3 > 0 ? metrics.volumeM3 : spanM * lyM * (tMm / 1000) * timesing;

    return applyManualOverrideIfActive({
      memberType,
      memberMark: mark,
      detail,
      dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
      lines,
      summaryText,
      totalWeightKg,
      concreteVolumeM3,
      steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
    });
  }

  if (memberType === 'stair') {
    tMm = dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm : 150;
    const singleAreaM2 = metrics.areaM2 > 0 ? metrics.areaM2 / timesing : 4.5;
    if (item.points.length >= 3 && pixelsPerMeter && pixelsPerMeter > 0) {
      const xs = item.points.map((p) => p.x);
      const ys = item.points.map((p) => p.y);
      lxM = Math.max(1.2, (Math.max(...xs) - Math.min(...xs)) / scale);
      lyM = Math.max(0.9, (Math.max(...ys) - Math.min(...ys)) / scale);
    } else {
      lyM = dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : 1.2;
      lxM = Math.max(2.0, singleAreaM2 / lyM);
    }
    bMm = Math.round(lyM * 1000);
    hMm = Math.round(lxM * 1000);
    spanM = Math.max(lxM, lyM);
    const slopeLenM = Number((spanM * 1.18).toFixed(2));
    const hookM = (detail.hookMultiplier * detail.meshBarDiaMm) / 1000;
    const mainSpMm = Math.max(100, detail.meshSpacingMm || 150);
    const distDia = Math.max(8, detail.topMeshBarDiaMm || 8);
    const distSpMm = Math.max(100, detail.topMeshSpacingMm || 200);

    const widthM = Math.min(lxM, lyM);
    const mainQtySingle = Math.max(4, Math.floor((widthM * 1000 - 2 * cMm) / mainSpMm) + 1);
    const mainCutM = Number((slopeLenM + 2 * hookM + 0.3).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType: 'stair',
      member: `${mark} (${item.label})`,
      barMark: `${mark}-01`,
      diameterMm: detail.meshBarDiaMm,
      shapeCode: '21',
      shapeLengthM: mainCutM,
      numBars: mainQtySingle * timesing,
      barsPerMember: mainQtySingle,
      memberCount: timesing,
      roleLabel: `Main Inclined Bars c/c ${mainSpMm}mm`,
      shapeDiagramText: `Slope L=${slopeLenM.toFixed(2)}m + anchorage`,
      barSpacingMm: mainSpMm,
    });

    const distQtySingle = Math.max(6, Math.floor((slopeLenM * 1000) / distSpMm) + 1);
    const distCutM = Number((Math.max(0.5, widthM - 2 * cM) + 0.2).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType: 'stair',
      member: `${mark} (${item.label})`,
      barMark: `${mark}-02`,
      diameterMm: distDia,
      shapeCode: '00',
      shapeLengthM: distCutM,
      numBars: distQtySingle * timesing,
      barsPerMember: distQtySingle,
      memberCount: timesing,
      roleLabel: `Distribution Bars c/c ${distSpMm}mm`,
      shapeDiagramText: `Flight width W=${widthM.toFixed(2)}m`,
      barSpacingMm: distSpMm,
    });

    // Top landing / waist negative steel
    const topQtySingle = Math.max(4, Math.floor((widthM * 1000) / mainSpMm) + 1);
    const topCutM = Number((Math.max(0.9, slopeLenM * 0.35)).toFixed(2));
    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType: 'stair',
      member: `${mark} (${item.label})`,
      barMark: `${mark}-03`,
      diameterMm: Math.max(8, detail.meshBarDiaMm - 2),
      shapeCode: '11',
      shapeLengthM: topCutM,
      numBars: topQtySingle * 2 * timesing,
      barsPerMember: topQtySingle * 2,
      memberCount: timesing,
      roleLabel: `Top Support Bars (Top & Bot Landings)`,
      shapeDiagramText: `0.35L neg. strip at both supports`,
      barSpacingMm: mainSpMm,
    });

    const summaryText = `Main Φ${detail.meshBarDiaMm}@${mainSpMm} · Dist Φ${distDia}@${distSpMm}`;
    const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
    const concreteVolumeM3 =
      metrics.volumeM3 > 0 ? metrics.volumeM3 : singleAreaM2 * (tMm / 1000) * 1.35 * timesing;

    return applyManualOverrideIfActive({
      memberType: 'stair',
      memberMark: mark,
      detail,
      dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
      lines,
      summaryText,
      totalWeightKg,
      concreteVolumeM3,
      steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
    });
  }

  // Suspended / Ground Slab
  tMm = dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm : Math.round((dims.memberDepthM ?? 0.15) * 1000);
  const singleAreaM2 = metrics.areaM2 > 0 ? metrics.areaM2 / timesing : 16;
  if (item.points.length >= 3 && pixelsPerMeter && pixelsPerMeter > 0) {
    const xs = item.points.map((p) => p.x);
    const ys = item.points.map((p) => p.y);
    const rawLx = (Math.max(...xs) - Math.min(...xs)) / scale;
    const rawLy = (Math.max(...ys) - Math.min(...ys)) / scale;
    if (rawLx > 0.3 && rawLy > 0.3) {
      lxM = rawLx;
      lyM = rawLy;
    } else {
      lxM = Math.sqrt(singleAreaM2);
      lyM = singleAreaM2 / lxM;
    }
  } else {
    lxM = Math.sqrt(singleAreaM2);
    lyM = singleAreaM2 / lxM;
  }
  bMm = Math.round(lxM * 1000);
  hMm = Math.round(lyM * 1000);
  spanM = lxM;

  const spBot = Math.max(100, detail.meshSpacingMm);
  const hookM = (detail.hookMultiplier * detail.meshBarDiaMm) / 1000;
  const barLenX = Number((Math.max(0.4, lxM - 2 * cM) + 2 * hookM).toFixed(2));
  const barLenY = Number((Math.max(0.4, lyM - 2 * cM) + 2 * hookM).toFixed(2));
  const qtyAlongY = Math.max(2, Math.floor((lyM * 1000 - 2 * cMm) / spBot) + 1);
  const qtyAlongX = Math.max(2, Math.floor((lxM * 1000 - 2 * cMm) / spBot) + 1);

  pushLine({
    sheetId: item.sheetId,
    memberItemId: item.id,
    memberType: 'slab',
    member: `${mark} (${item.label})`,
    barMark: `${mark}-01`,
    diameterMm: detail.meshBarDiaMm,
    shapeCode: '00',
    shapeLengthM: barLenX,
    numBars: qtyAlongY * timesing,
    roleLabel: `Bottom Mesh X c/c ${spBot}mm`,
    shapeDiagramText: `Straight/anchored L=${barLenX.toFixed(2)}m`,
    barSpacingMm: spBot,
  });

  pushLine({
    sheetId: item.sheetId,
    memberItemId: item.id,
    memberType: 'slab',
    member: `${mark} (${item.label})`,
    barMark: `${mark}-02`,
    diameterMm: detail.meshBarDiaMm,
    shapeCode: '00',
    shapeLengthM: barLenY,
    numBars: qtyAlongX * timesing,
    roleLabel: `Bottom Mesh Y c/c ${spBot}mm`,
    shapeDiagramText: `Straight/anchored L=${barLenY.toFixed(2)}m`,
    barSpacingMm: spBot,
  });

  let topSummary = '';
  if (detail.topMeshBarDiaMm && detail.topMeshSpacingMm && detail.topMeshSpacingMm > 0) {
    const spTop = Math.max(100, detail.topMeshSpacingMm);
    const topStripLenX = Number((Math.max(0.6, lxM * 0.3) + 0.15).toFixed(2));
    const topStripLenY = Number((Math.max(0.6, lyM * 0.3) + 0.15).toFixed(2));
    const topQtyY = Math.max(2, Math.floor((lyM * 1000) / spTop) + 1);
    const topQtyX = Math.max(2, Math.floor((lxM * 1000) / spTop) + 1);

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType: 'slab',
      member: `${mark} (${item.label})`,
      barMark: `${mark}-03`,
      diameterMm: detail.topMeshBarDiaMm,
      shapeCode: '11',
      shapeLengthM: topStripLenX,
      numBars: topQtyY * 2 * timesing,
      roleLabel: `Top Support X c/c ${spTop}mm`,
      shapeDiagramText: `Edge negative strip (0.3Lx × 2 edges)`,
      barSpacingMm: spTop,
    });

    pushLine({
      sheetId: item.sheetId,
      memberItemId: item.id,
      memberType: 'slab',
      member: `${mark} (${item.label})`,
      barMark: `${mark}-04`,
      diameterMm: detail.topMeshBarDiaMm,
      shapeCode: '11',
      shapeLengthM: topStripLenY,
      numBars: topQtyX * 2 * timesing,
      roleLabel: `Top Support Y c/c ${spTop}mm`,
      shapeDiagramText: `Edge negative strip (0.3Ly × 2 edges)`,
      barSpacingMm: spTop,
    });

    topSummary = ` + Top Φ${detail.topMeshBarDiaMm} c/c ${spTop}mm`;
  }

  const summaryText = `Bot Φ${detail.meshBarDiaMm} c/c ${spBot}mm B/W${topSummary}`;
  const totalWeightKg = lines.reduce((a, b) => a + b.totalWeightKg, 0);
  const concreteVolumeM3 =
    metrics.volumeM3 > 0 ? metrics.volumeM3 : singleAreaM2 * (tMm / 1000) * timesing;

  return applyManualOverrideIfActive({
    memberType: 'slab',
    memberMark: mark,
    detail,
    dimensions: { bMm, hMm, tMm, spanM, lxM, lyM, timesing },
    lines,
    summaryText,
    totalWeightKg,
    concreteVolumeM3,
    steelRatioKgPerM3: concreteVolumeM3 > 0 ? totalWeightKg / concreteVolumeM3 : 0,
  });
}
