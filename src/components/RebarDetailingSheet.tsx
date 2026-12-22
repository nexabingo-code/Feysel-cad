import React, { useMemo, useRef } from 'react';
import { Download } from 'lucide-react';
import { MemberRebarDetailOutput } from '../utils/rebarDetailing';
import {
  ContinuousGradeBeamConfig,
  ContinuousGradeBeamOutput,
} from '../utils/continuousGradeBeam';

export interface RebarSheetSpan {
  label: string;
  clearSpanMm: number;
  leftSupportMm: number;
  rightSupportMm: number;
  stirrupSupportSpacingMm: number;
  stirrupMidSpacingMm: number;
  extraTopLeftCount?: number;
  extraTopRightCount?: number;
  extraBotMidCount?: number;
}

export interface RebarSheetBbsRow {
  mark: string;
  diaMm: number;
  shape: 'top-bar' | 'bot-bar' | 'stirrup' | 'extra-bar' | 'side-bar';
  lengthLabel: string;
  qtyLabel: string;
}

export interface RebarDetailingSheetModel {
  title: string;
  beamMark: string;
  widthMm: number;
  depthMm: number;
  coverMm: number;
  concreteGrade: string;
  steelGrade: string;
  topBarCount: number;
  topBarDiaMm: number;
  botBarCount: number;
  botBarDiaMm: number;
  sideBarCount?: number;
  sideBarDiaMm?: number;
  stirrupDiaMm: number;
  stirrupSpacingMm: number;
  stirrupLegs: number;
  ldTensionMm: number;
  ldCompressionMm: number;
  spans: RebarSheetSpan[];
  bbsRows: RebarSheetBbsRow[];
  codeNote?: string;
  scaleText?: string;
}

export function buildSheetModelFromMember(
  data: MemberRebarDetailOutput,
  concreteGrade = 'C25/30'
): RebarDetailingSheetModel {
  const { memberMark, detail, dimensions, lines } = data;
  const spanMm = Math.round(Math.max(0.6, dimensions.spanM) * 1000);
  const colW = 250;
  const topDia = detail.topBarDiaMm;
  const botDia = detail.bottomBarDiaMm;
  const ldTop = Math.round(topDia * (detail.lapMultiplier || 40));
  const ldBot = Math.round(botDia * 50);
  const hookMul = detail.hookMultiplier || 10;

  const extraTopLine = lines.find((l) => /extra\s*top|support/i.test(l.roleLabel || l.member || ''));
  const extraTopQty = extraTopLine ? extraTopLine.barsPerMember ?? extraTopLine.numBars : 0;

  const bbsRows: RebarSheetBbsRow[] =
    detail.manualMode && lines.length > 0
      ? lines.map((line) => {
          const role = (line.roleLabel || line.member || '').toLowerCase();
          const shape: RebarSheetBbsRow['shape'] =
            /stirrup|link/.test(role)
              ? 'stirrup'
              : /extra|support/.test(role)
              ? 'extra-bar'
              : /side|skin/.test(role)
              ? 'side-bar'
              : /top/.test(role)
              ? 'top-bar'
              : 'bot-bar';
          return {
            mark: `${line.barMark}${line.roleLabel ? ` (${line.roleLabel.replace(/\s*\(.*\)/, '')})` : ''}`,
            diaMm: line.diameterMm,
            shape,
            lengthLabel: `${Math.round((line.shapeLengthM || 0) * 1000)}`,
            qtyLabel:
              shape === 'stirrup' && (line.spacingMm || line.barSpacingMm)
                ? `@${line.spacingMm || line.barSpacingMm} c/c`
                : `${line.barsPerMember ?? line.numBars}`,
          };
        })
      : [
          {
            mark: 'B1 (Top)',
            diaMm: topDia,
            shape: 'top-bar',
            lengthLabel: `${spanMm + 2 * ldTop}`,
            qtyLabel: `${detail.topBarCount}`,
          },
          {
            mark: 'B2 (Bottom)',
            diaMm: botDia,
            shape: 'bot-bar',
            lengthLabel: `${spanMm + 2 * ldBot}`,
            qtyLabel: `${detail.bottomBarCount}`,
          },
          {
            mark: 'S1 (Stirrup)',
            diaMm: detail.stirrupDiaMm,
            shape: 'stirrup',
            lengthLabel: `${2 * Math.max(80, dimensions.bMm - 2 * detail.coverMm) + 2 * Math.max(80, dimensions.hMm - 2 * detail.coverMm) + 2 * hookMul * detail.stirrupDiaMm}`,
            qtyLabel: `@${detail.stirrupSpacingMm} c/c`,
          },
          ...(extraTopLine && extraTopQty > 0
            ? [
                {
                  mark: 'B3 (Extra Top)',
                  diaMm: extraTopLine.diameterMm || topDia,
                  shape: 'extra-bar' as const,
                  lengthLabel: `${Math.round((extraTopLine.shapeLengthM || spanMm * 0.0003) * 1000)}`,
                  qtyLabel: `${extraTopQty}`,
                },
              ]
            : []),
        ];

  return {
    title: `${memberMark} BEAM SECTION & DETAILING`,
    beamMark: memberMark,
    widthMm: dimensions.bMm,
    depthMm: dimensions.hMm,
    coverMm: detail.coverMm,
    concreteGrade,
    steelGrade: 'Fe500',
    topBarCount: detail.topBarCount,
    topBarDiaMm: topDia,
    botBarCount: detail.bottomBarCount,
    botBarDiaMm: botDia,
    stirrupDiaMm: detail.stirrupDiaMm,
    stirrupSpacingMm: detail.stirrupSpacingMm,
    stirrupLegs: detail.stirrupLegs,
    ldTensionMm: ldBot,
    ldCompressionMm: ldTop,
    spans: [
      {
        label: 'Clear Span (L)',
        clearSpanMm: spanMm,
        leftSupportMm: colW,
        rightSupportMm: colW,
        stirrupSupportSpacingMm: Math.max(75, Math.round(detail.stirrupSpacingMm * 0.75)),
        stirrupMidSpacingMm: detail.stirrupSpacingMm,
        extraTopLeftCount: extraTopQty,
        extraTopRightCount: extraTopQty,
      },
    ],
    bbsRows,
    codeNote: 'Follow ES EN 1992-1-1 (Eurocode 2) / NBC 205 for detailed design and construction.',
    scaleText: 'AS SHOWN',
  };
}

export function buildSheetModelFromContinuousGb(
  cfg: ContinuousGradeBeamConfig,
  out: ContinuousGradeBeamOutput
): RebarDetailingSheetModel {
  const spans: RebarSheetSpan[] = cfg.spans.map((sp) => ({
    label: sp.label,
    clearSpanMm: Math.round(Math.max(0.3, sp.lengthM || 0) * 1000),
    leftSupportMm: sp.leftSupportMm || 250,
    rightSupportMm: sp.rightSupportMm || 250,
    stirrupSupportSpacingMm: sp.stirrupSupportSpacingMm || 120,
    stirrupMidSpacingMm: sp.stirrupMidSpacingMm || 200,
    extraTopLeftCount: sp.extraTopLeftCount,
    extraTopRightCount: sp.extraTopRightCount,
    extraBotMidCount: sp.extraBotMidCount,
  }));

  const ldTop = Math.round(cfg.topContDiaMm * cfg.lapMultiplier);
  const ldBot = Math.round(cfg.botContDiaMm * 50);
  const totalSpanMm = Math.round(out.totalRunLengthM * 1000);
  const avgStirrup =
    spans.length > 0
      ? Math.round(spans.reduce((a, s) => a + s.stirrupMidSpacingMm, 0) / spans.length)
      : 150;

  const innerB = Math.max(80, cfg.widthMm - 2 * cfg.coverMm);
  const innerH = Math.max(80, cfg.depthMm - 2 * cfg.coverMm);
  const stirrupCut = 2 * (innerB + innerH) + 20 * cfg.stirrupDiaMm;

  const bbsRows: RebarSheetBbsRow[] = [
    {
      mark: 'B1 (Top)',
      diaMm: cfg.topContDiaMm,
      shape: 'top-bar',
      lengthLabel: `${totalSpanMm + 2 * Math.round(cfg.topContDiaMm * cfg.hookMultiplier)}`,
      qtyLabel: `${cfg.topContCount}`,
    },
    {
      mark: 'B2 (Bottom)',
      diaMm: cfg.botContDiaMm,
      shape: 'bot-bar',
      lengthLabel: `${totalSpanMm + 2 * Math.round(cfg.botContDiaMm * cfg.hookMultiplier)}`,
      qtyLabel: `${cfg.botContCount}`,
    },
    {
      mark: 'S1 (Stirrup)',
      diaMm: cfg.stirrupDiaMm,
      shape: 'stirrup',
      lengthLabel: `${stirrupCut}`,
      qtyLabel: `@${avgStirrup} c/c`,
    },
  ];

  if (cfg.sideBarCount > 0) {
    bbsRows.push({
      mark: 'B3 (Side)',
      diaMm: cfg.sideBarDiaMm,
      shape: 'side-bar',
      lengthLabel: `${totalSpanMm}`,
      qtyLabel: `${cfg.sideBarCount}`,
    });
  }

  const totalExtraTop = cfg.spans.reduce(
    (s, sp) => s + (sp.extraTopLeftCount || 0) + (sp.extraTopRightCount || 0),
    0
  );
  if (totalExtraTop > 0) {
    bbsRows.push({
      mark: 'B4 (Sup. Top)',
      diaMm: cfg.topContDiaMm,
      shape: 'extra-bar',
      lengthLabel: '0.30L per sup.',
      qtyLabel: `${totalExtraTop}`,
    });
  }

  const totalExtraBot = cfg.spans.reduce((s, sp) => s + (sp.extraBotMidCount || 0), 0);
  if (totalExtraBot > 0) {
    bbsRows.push({
      mark: 'B5 (Mid Bot.)',
      diaMm: cfg.botContDiaMm,
      shape: 'extra-bar',
      lengthLabel: '0.70L per span',
      qtyLabel: `${totalExtraBot}`,
    });
  }

  return {
    title:
      spans.length > 1
        ? `CONTINUOUS GRADE BEAM (${cfg.mark}) — SECTION & DETAILING`
        : `TYPICAL GRADE BEAM (${cfg.mark}) — SECTION & DETAILING`,
    beamMark: cfg.mark,
    widthMm: cfg.widthMm,
    depthMm: cfg.depthMm,
    coverMm: cfg.coverMm,
    concreteGrade: cfg.concreteGrade || 'C25/30',
    steelGrade: 'Fe500',
    topBarCount: cfg.topContCount,
    topBarDiaMm: cfg.topContDiaMm,
    botBarCount: cfg.botContCount,
    botBarDiaMm: cfg.botContDiaMm,
    sideBarCount: cfg.sideBarCount,
    sideBarDiaMm: cfg.sideBarDiaMm,
    stirrupDiaMm: cfg.stirrupDiaMm,
    stirrupSpacingMm: avgStirrup,
    stirrupLegs: cfg.stirrupLegs,
    ldTensionMm: ldBot,
    ldCompressionMm: ldTop,
    spans,
    bbsRows: bbsRows.slice(0, 6),
    codeNote: 'Follow ES EN 1992-1-1 (Eurocode 2) / NBC 205 for detailed design and construction.',
    scaleText: 'AS SHOWN',
  };
}

interface RebarDetailingSheetProps {
  model: RebarDetailingSheetModel;
  steelGrade?: string;
  onDownloadSvg?: () => void;
}

export const RebarDetailingSheet: React.FC<RebarDetailingSheetProps> = ({ model }) => {
  const svgRef = useRef<SVGSVGElement>(null);

  const handleDownloadSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgEl);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model.beamMark.replace(/[^a-zA-Z0-9_-]/g, '_')}_rebar_detail.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Layout geometry constants (matches crisp square engineering sheet proportions)
  const W = 980;
  const H = 840;
  const M = 18;
  const midY = 398;
  const footerH = 54;
  const footerY = H - M - footerH;

  // Derived concrete/stirrup measurements
  const innerB = Math.max(50, model.widthMm - 2 * model.coverMm);
  const innerH = Math.max(50, model.depthMm - 2 * model.coverMm);

  // Longitudinal elevation geometry (Top-Left zone)
  const spans = model.spans.length > 0 ? model.spans : [];
  const totalClearMm = Math.max(
    1000,
    spans.reduce((s, sp) => s + Math.max(300, sp.clearSpanMm), 0)
  );
  const elevLeft = 72;
  const elevRight = 648;
  const elevSpanW = elevRight - elevLeft;
  const colDrawW = spans.length > 3 ? 28 : 42;
  const totalCols = spans.length + 1;
  const usableClearPx = Math.max(260, elevSpanW - totalCols * colDrawW);
  const beamTopY = 148;
  const beamH = 74;
  const beamBotY = beamTopY + beamH;

  const colLayout = useMemo(() => {
    const arr: Array<{ x: number; w: number; labelMm: number }> = [];
    let curX = elevLeft;
    spans.forEach((sp, i) => {
      arr.push({ x: curX, w: colDrawW, labelMm: sp.leftSupportMm });
      const spW = (Math.max(300, sp.clearSpanMm) / totalClearMm) * usableClearPx;
      curX += colDrawW + spW;
      if (i === spans.length - 1) {
        arr.push({ x: curX, w: colDrawW, labelMm: sp.rightSupportMm });
      }
    });
    return arr;
  }, [spans, totalClearMm, usableClearPx, colDrawW]);

  const firstColX = colLayout[0]?.x ?? elevLeft;
  const lastCol = colLayout[colLayout.length - 1] ?? { x: elevRight - colDrawW, w: colDrawW, labelMm: 250 };
  const barStartX = firstColX + 10;
  const barEndX = lastCol.x + lastCol.w - 10;
  const topBarY = beamTopY + 11;
  const botBarY = beamBotY - 11;

  // Cross section geometry (Top-Right zone)
  const csZoneX = 768;
  const csMaxW = 92;
  const csMaxH = 196;
  const csRatio = Math.min(csMaxW / Math.max(150, model.widthMm), csMaxH / Math.max(200, model.depthMm));
  const csW = Math.max(66, model.widthMm * csRatio);
  const csH = Math.max(106, model.depthMm * csRatio);
  const csX = csZoneX - csW / 2;
  const csY = 112 + (csMaxH - csH) / 2;
  const csCov = Math.max(9, model.coverMm * csRatio);
  const csStX = csX + csCov;
  const csStY = csY + csCov;
  const csStW = Math.max(28, csW - 2 * csCov);
  const csStH = Math.max(46, csH - 2 * csCov);

  const topDotCount = Math.max(2, model.topBarCount);
  const botDotCount = Math.max(2, model.botBarCount);
  const topDotXs = Array.from({ length: topDotCount }, (_, i) =>
    csStX + 8 + (i / (topDotCount - 1)) * Math.max(0, csStW - 16)
  );
  const botDotXs = Array.from({ length: botDotCount }, (_, i) =>
    csStX + 8 + (i / (botDotCount - 1)) * Math.max(0, csStW - 16)
  );

  // Enlarged stirrup detail (Bottom-Left zone)
  const sdX = 110;
  const sdY = 602;
  const sdW = 104;
  const sdH = 82;

  return (
    <div className="bg-[#031224] border border-slate-700 rounded-lg overflow-hidden shadow-xl">
      {/* Subtle Top Utility Strip */}
      <div className="px-3 py-1.5 bg-[#071B33] border-b border-slate-700/70 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-slate-200 min-w-0">
          <span className="font-semibold text-sky-300 truncate">
            CAD Rebar Detail Sheet · {model.beamMark}
          </span>
          <span className="text-slate-400 font-mono-tabular hidden sm:inline">
            · {model.widthMm}×{model.depthMm}mm · c={model.coverMm}mm · {model.concreteGrade}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDownloadSvg}
          className="px-2 py-0.5 text-[10px] font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-[3px] flex items-center gap-1 transition-colors shrink-0"
          title="Download Vector Blueprint Sheet (.svg)"
        >
          <Download className="w-3 h-3" />
          <span>Download Sheet (.svg)</span>
        </button>
      </div>

      {/* Blueprint Vector Sheet */}
      <div className="w-full overflow-x-auto bg-[#031224]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full min-w-[680px] h-auto block select-none"
          role="img"
          aria-label={`Rebar Detailing Sheet for ${model.beamMark}`}
        >
          <defs>
            {/* Subtle concrete stipple hatch */}
            <pattern id="rds-conc-hatch" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="2.5" cy="3" r="0.65" fill="#94A3B8" opacity="0.32" />
              <circle cx="9.5" cy="6" r="0.55" fill="#CBD5E1" opacity="0.25" />
              <circle cx="5" cy="11.5" r="0.6" fill="#94A3B8" opacity="0.28" />
              <polygon points="11.5,11 13,12.5 10.8,13" fill="none" stroke="#94A3B8" strokeWidth="0.35" opacity="0.28" />
            </pattern>
            {/* Crisp white dimension arrow marker */}
            <marker id="rds-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 8 4 L 0 7 z" fill="#E2E8F0" />
            </marker>
            <marker id="rds-arr-sm" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 1.3 L 8 4 L 0 6.7 z" fill="#E2E8F0" />
            </marker>
          </defs>

          {/* Deep Blueprint Navy Background */}
          <rect x="0" y="0" width={W} height={H} fill="#031224" />

          {/* Outer Engineering Sheet Frame */}
          <rect
            x={M}
            y={M}
            width={W - 2 * M}
            height={H - 2 * M}
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />

          {/* Main Horizontal Section Divider */}
          <line x1={M} y1={midY} x2={W - M} y2={midY} stroke="#94A3B8" strokeWidth="1" />

          {/* =================================================================
              ZONE 1 (TOP-LEFT): BEAM SECTION (LONGITUDINAL VIEW)
             ================================================================= */}
          <g>
            {/* Columns with concrete stipple and crisp break-lines */}
            {colLayout.map((col, idx) => {
              const cx = col.x;
              const cw = col.w;
              const topBreakY = 86;
              const botBreakY = 278;
              return (
                <g key={`col-${idx}`}>
                  <rect
                    x={cx}
                    y={topBreakY}
                    width={cw}
                    height={botBreakY - topBreakY}
                    fill="url(#rds-conc-hatch)"
                  />
                  {/* Left & Right column edge lines */}
                  <line x1={cx} y1={topBreakY} x2={cx} y2={botBreakY} stroke="#E2E8F0" strokeWidth="1.3" />
                  <line x1={cx + cw} y1={topBreakY} x2={cx + cw} y2={botBreakY} stroke="#E2E8F0" strokeWidth="1.3" />
                  {/* Top zigzag break line */}
                  <polyline
                    points={`${cx - 8},${topBreakY} ${cx + cw * 0.38},${topBreakY} ${cx + cw * 0.48},${topBreakY - 7} ${cx + cw * 0.56},${topBreakY + 7} ${cx + cw * 0.66},${topBreakY} ${cx + cw + 8},${topBreakY}`}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="1.15"
                  />
                  {/* Bottom zigzag break line */}
                  <polyline
                    points={`${cx - 8},${botBreakY} ${cx + cw * 0.38},${botBreakY} ${cx + cw * 0.48},${botBreakY - 7} ${cx + cw * 0.56},${botBreakY + 7} ${cx + cw * 0.66},${botBreakY} ${cx + cw + 8},${botBreakY}`}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="1.15"
                  />
                </g>
              );
            })}

            {/* Continuous Beam Concrete Outline */}
            <rect
              x={firstColX + colDrawW}
              y={beamTopY}
              width={lastCol.x - (firstColX + colDrawW)}
              height={beamH}
              fill="url(#rds-conc-hatch)"
            />
            <line
              x1={firstColX}
              y1={beamTopY}
              x2={lastCol.x + lastCol.w}
              y2={beamTopY}
              stroke="#E2E8F0"
              strokeWidth="1.3"
            />
            <line
              x1={firstColX}
              y1={beamBotY}
              x2={lastCol.x + lastCol.w}
              y2={beamBotY}
              stroke="#E2E8F0"
              strokeWidth="1.3"
            />

            {/* Green Stirrups across each Clear Span */}
            {spans.map((sp, sIdx) => {
              const x0 = colLayout[sIdx].x + colLayout[sIdx].w;
              const x1 = colLayout[sIdx + 1].x;
              const clearW = x1 - x0;
              if (clearW < 20) return null;
              const zone = clearW * 0.25;
              const xs: number[] = [];
              const stepDense = Math.max(10, Math.min(22, (sp.stirrupSupportSpacingMm || 120) / 8.5));
              const stepMid = Math.max(stepDense + 3, Math.min(34, (sp.stirrupMidSpacingMm || 150) / 6.5));
              for (let x = x0 + 8; x <= x0 + zone; x += stepDense) xs.push(x);
              for (let x = x0 + zone + stepMid * 0.65; x < x1 - zone; x += stepMid) xs.push(x);
              for (let x = x1 - zone; x <= x1 - 8; x += stepDense) xs.push(x);
              return (
                <g key={`st-span-${sIdx}`}>
                  {xs.map((tx, ti) => (
                    <line
                      key={ti}
                      x1={tx}
                      y1={topBarY + 1}
                      x2={tx}
                      y2={botBarY - 1}
                      stroke="#22C55E"
                      strokeWidth="1.35"
                      opacity="0.92"
                    />
                  ))}
                </g>
              );
            })}

            {/* Continuous Red Top Bar with 90° downward hooks */}
            <polyline
              points={`${barStartX},${topBarY + 18} ${barStartX},${topBarY} ${barEndX},${topBarY} ${barEndX},${topBarY + 18}`}
              fill="none"
              stroke="#EF4444"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <polyline
              points={`${barStartX + 4},${topBarY + 18} ${barStartX + 4},${topBarY + 3.5} ${barEndX - 4},${topBarY + 3.5} ${barEndX - 4},${topBarY + 18}`}
              fill="none"
              stroke="#F87171"
              strokeWidth="1.2"
              strokeLinejoin="round"
              opacity="0.7"
            />

            {/* Continuous Red Bottom Bar with 90° upward hooks */}
            <polyline
              points={`${barStartX},${botBarY - 18} ${barStartX},${botBarY} ${barEndX},${botBarY} ${barEndX},${botBarY - 18}`}
              fill="none"
              stroke="#EF4444"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <polyline
              points={`${barStartX + 4},${botBarY - 18} ${barStartX + 4},${botBarY - 3.5} ${barEndX - 4},${botBarY - 3.5} ${barEndX - 4},${botBarY - 18}`}
              fill="none"
              stroke="#F87171"
              strokeWidth="1.2"
              strokeLinejoin="round"
              opacity="0.7"
            />

            {/* Optional Extra Negative Support Bars (Amber) */}
            {spans.map((sp, i) => {
              const x0 = colLayout[i].x + colLayout[i].w / 2;
              const x1 = colLayout[i + 1].x + colLayout[i + 1].w / 2;
              const len = x1 - x0;
              return (
                <g key={`ex-bars-${i}`}>
                  {(sp.extraTopLeftCount || 0) > 0 && (
                    <line
                      x1={x0}
                      y1={topBarY + 7.5}
                      x2={x0 + len * 0.28}
                      y2={topBarY + 7.5}
                      stroke="#FBBF24"
                      strokeWidth="2.2"
                    />
                  )}
                  {(sp.extraTopRightCount || 0) > 0 && (
                    <line
                      x1={x1 - len * 0.28}
                      y1={topBarY + 7.5}
                      x2={x1}
                      y2={topBarY + 7.5}
                      stroke="#FBBF24"
                      strokeWidth="2.2"
                    />
                  )}
                  {(sp.extraBotMidCount || 0) > 0 && (
                    <line
                      x1={x0 + len * 0.16}
                      y1={botBarY - 7.5}
                      x2={x1 - len * 0.16}
                      y2={botBarY - 7.5}
                      stroke="#A78BFA"
                      strokeWidth="2.2"
                    />
                  )}
                </g>
              );
            })}

            {/* Optional Side / Skin Bar */}
            {(model.sideBarCount || 0) > 0 && (
              <line
                x1={barStartX}
                y1={beamTopY + beamH / 2}
                x2={barEndX}
                y2={beamTopY + beamH / 2}
                stroke="#C084FC"
                strokeWidth="1.2"
                strokeDasharray="6 3"
              />
            )}

            {/* Support Axis Markers & Outer Column Callouts */}
            {colLayout.map((col, idx) => (
              <g key={`axis-top-${idx}`}>
                <circle cx={col.x + col.w / 2} cy={66} r={9} fill="#071B33" stroke="#38BDF8" strokeWidth="1.1" />
                <text
                  x={col.x + col.w / 2}
                  y={69.5}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {idx + 1}
                </text>
              </g>
            ))}

            {/* Left Column Callout */}
            <polyline
              points={`${firstColX + colDrawW * 0.35},${86} ${firstColX + colDrawW * 0.35 - 12},${52} ${firstColX + colDrawW * 0.35 - 30},${52}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
            />
            <text x={firstColX + colDrawW * 0.35 + 14} y={44} fill="#F1F5F9" fontSize="10.5" fontFamily="sans-serif">
              Col ({colLayout[0]?.labelMm || 250}×{model.widthMm})
            </text>

            {/* Right Column Callout */}
            <polyline
              points={`${lastCol.x + lastCol.w * 0.65},${86} ${lastCol.x + lastCol.w * 0.65 + 10},${52} ${lastCol.x + lastCol.w * 0.65 + 24},${52}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
            />
            <text x={lastCol.x + lastCol.w * 0.65 - 12} y={44} textAnchor="end" fill="#F1F5F9" fontSize="10.5" fontFamily="sans-serif">
              Col ({lastCol.labelMm || 250}×{model.widthMm})
            </text>

            {/* Top Bar & Stirrup Callouts (placed in separate spans so they never collide) */}
            {(() => {
              const s0Start = colLayout[0].x + colLayout[0].w;
              const s0End = colLayout[1]?.x ?? s0Start + 180;
              const s0Mid = (s0Start + s0End) / 2;

              const lastIdx = spans.length - 1;
              const sLastStart = colLayout[lastIdx].x + colLayout[lastIdx].w;
              const sLastEnd = colLayout[lastIdx + 1]?.x ?? sLastStart + 180;
              const sLastMid = (sLastStart + sLastEnd) / 2;

              const topArrowX = spans.length === 1 ? s0Start + (s0End - s0Start) * 0.28 : Math.max(s0Start + 18, s0Mid - 28);
              const stirrupArrowX = spans.length === 1 ? s0Start + (s0End - s0Start) * 0.66 : Math.min(sLastEnd - 18, sLastMid - 12);
              const botArrowX = Math.max(s0Start + 18, s0Mid - 18);
              const hasExtraTop = spans.some((s) => (s.extraTopLeftCount || 0) > 0 || (s.extraTopRightCount || 0) > 0);
              const midCol = spans.length >= 2 ? colLayout[1] : null;

              return (
                <g>
                  {/* Top Bar Callout */}
                  <polyline
                    points={`${topArrowX},${topBarY} ${topArrowX + 12},${104} ${topArrowX + 28},${104}`}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="0.95"
                    markerStart="url(#rds-arr-sm)"
                  />
                  <text x={topArrowX + 32} y={100} fill="#F8FAFC" fontSize="10" fontFamily="sans-serif">
                    Top Bar
                  </text>
                  <text x={topArrowX + 32} y={113} fill="#E2E8F0" fontSize="10" fontFamily="sans-serif">
                    {model.topBarCount}-Ø{model.topBarDiaMm} (Cont.)
                  </text>

                  {/* Stirrup Callout */}
                  <polyline
                    points={`${stirrupArrowX},${beamTopY + beamH * 0.45} ${stirrupArrowX + 14},${102} ${stirrupArrowX + 30},${102}`}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="0.95"
                    markerStart="url(#rds-arr-sm)"
                  />
                  <text x={stirrupArrowX + 34} y={98} fill="#F8FAFC" fontSize="10" fontFamily="sans-serif">
                    Stirrup
                  </text>
                  <text x={stirrupArrowX + 34} y={111} fill="#E2E8F0" fontSize="9.8" fontFamily="sans-serif">
                    Ø{model.stirrupDiaMm} @ {model.stirrupSpacingMm} c/c
                  </text>
                  <text x={stirrupArrowX + 34} y={123} fill="#CBD5E1" fontSize="9" fontFamily="sans-serif">
                    (As per design)
                  </text>

                  {/* Bottom Bar Callout */}
                  <polyline
                    points={`${botArrowX},${botBarY} ${botArrowX + 14},${246} ${botArrowX + 30},${246}`}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="0.95"
                    markerStart="url(#rds-arr-sm)"
                  />
                  <text x={botArrowX + 34} y={246} fill="#F8FAFC" fontSize="10" fontFamily="sans-serif">
                    Bottom Bar
                  </text>
                  <text x={botArrowX + 34} y={259} fill="#E2E8F0" fontSize="10" fontFamily="sans-serif">
                    {model.botBarCount}-Ø{model.botBarDiaMm} (Cont.)
                  </text>

                  {/* Extra Support Top Bar indicator on multi-span beams */}
                  {hasExtraTop && midCol && (
                    <g>
                      <polyline
                        points={`${midCol.x + midCol.w + 18},${topBarY + 7.5} ${midCol.x + midCol.w + 30},${246} ${midCol.x + midCol.w + 42},${246}`}
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="0.95"
                      />
                      <text x={midCol.x + midCol.w + 46} y={246} fill="#FDE68A" fontSize="9.8" fontFamily="sans-serif">
                        Extra Sup. Top (0.30L)
                      </text>
                    </g>
                  )}
                </g>
              );
            })()}

            {/* Bottom Dimension Chain: Ld | Clear Span(s) | Ld */}
            {(() => {
              const dimY = 308;
              return (
                <g>
                  {/* Witness ticks */}
                  <line x1={firstColX} y1={282} x2={firstColX} y2={dimY + 12} stroke="#CBD5E1" strokeWidth="0.8" />
                  <line x1={firstColX + colDrawW} y1={282} x2={firstColX + colDrawW} y2={dimY + 12} stroke="#CBD5E1" strokeWidth="0.8" />
                  <line x1={lastCol.x} y1={282} x2={lastCol.x} y2={dimY + 12} stroke="#CBD5E1" strokeWidth="0.8" />
                  <line x1={lastCol.x + lastCol.w} y1={282} x2={lastCol.x + lastCol.w} y2={dimY + 12} stroke="#CBD5E1" strokeWidth="0.8" />

                  {/* Left Ld */}
                  <line
                    x1={firstColX}
                    y1={dimY}
                    x2={firstColX + colDrawW}
                    y2={dimY}
                    stroke="#E2E8F0"
                    strokeWidth="0.9"
                    markerStart="url(#rds-arr-sm)"
                    markerEnd="url(#rds-arr-sm)"
                  />
                  <text x={firstColX + colDrawW / 2} y={dimY - 5} textAnchor="middle" fill="#F8FAFC" fontSize="10" fontFamily="sans-serif">
                    Ld
                  </text>
                  <text x={firstColX - 4} y={dimY + 15} textAnchor="start" fill="#CBD5E1" fontSize="8.8" fontFamily="sans-serif">
                    (Dev. Len)
                  </text>

                  {/* Clear Spans */}
                  {spans.map((sp, i) => {
                    const sx0 = colLayout[i].x + colLayout[i].w;
                    const sx1 = colLayout[i + 1].x;
                    return (
                      <g key={`dim-sp-${i}`}>
                        {i > 0 && (
                          <line x1={colLayout[i].x} y1={282} x2={colLayout[i].x} y2={dimY + 10} stroke="#CBD5E1" strokeWidth="0.7" />
                        )}
                        <line
                          x1={sx0}
                          y1={dimY}
                          x2={sx1}
                          y2={dimY}
                          stroke="#E2E8F0"
                          strokeWidth="0.95"
                          markerStart="url(#rds-arr)"
                          markerEnd="url(#rds-arr)"
                        />
                        <text x={(sx0 + sx1) / 2} y={dimY - 5} textAnchor="middle" fill="#F8FAFC" fontSize="10.2" fontFamily="sans-serif">
                          {spans.length === 1
                            ? `Clear Span (L = ${sp.clearSpanMm} mm)`
                            : `${sp.label}: ${(sp.clearSpanMm / 1000).toFixed(2)}m`}
                        </text>
                        {spans.length > 1 && (
                          <text x={(sx0 + sx1) / 2} y={dimY + 15} textAnchor="middle" fill="#94A3B8" fontSize="8.8" fontFamily="JetBrains Mono, monospace">
                            Ø{model.stirrupDiaMm}@{sp.stirrupSupportSpacingMm}/{sp.stirrupMidSpacingMm}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Right Ld */}
                  <line
                    x1={lastCol.x}
                    y1={dimY}
                    x2={lastCol.x + lastCol.w}
                    y2={dimY}
                    stroke="#E2E8F0"
                    strokeWidth="0.9"
                    markerStart="url(#rds-arr-sm)"
                    markerEnd="url(#rds-arr-sm)"
                  />
                  <text x={lastCol.x + lastCol.w / 2} y={dimY - 5} textAnchor="middle" fill="#F8FAFC" fontSize="10" fontFamily="sans-serif">
                    Ld
                  </text>
                  <text x={lastCol.x + lastCol.w + 4} y={dimY + 15} textAnchor="end" fill="#CBD5E1" fontSize="8.8" fontFamily="sans-serif">
                    (Dev. Len)
                  </text>
                </g>
              );
            })()}

            {/* Underlined View Title */}
            <text
              x={362}
              y={358}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="14.5"
              fontWeight="600"
              letterSpacing="0.4"
              fontFamily="sans-serif"
            >
              BEAM SECTION (LONGITUDINAL VIEW)
            </text>
            <line x1={212} y1={363} x2={512} y2={363} stroke="#E2E8F0" strokeWidth="1" />
            <text x={362} y={381} textAnchor="middle" fill="#E2E8F0" fontSize="11.5" fontFamily="sans-serif">
              Scale  1 : 25
            </text>
          </g>

          {/* =================================================================
              ZONE 2 (TOP-RIGHT): BEAM CROSS SECTION
             ================================================================= */}
          <g>
            {/* Concrete Section Rectangle */}
            <rect
              x={csX}
              y={csY}
              width={csW}
              height={csH}
              fill="url(#rds-conc-hatch)"
              stroke="#E2E8F0"
              strokeWidth="1.5"
            />

            {/* Green Closed Stirrup with 135° Seismic Hooks */}
            <rect
              x={csStX}
              y={csStY}
              width={csStW}
              height={csStH}
              rx={5}
              fill="none"
              stroke="#22C55E"
              strokeWidth="2.4"
            />
            {/* 135° hooks at top-right */}
            <line x1={csStX + csStW - 5} y1={csStY + 2} x2={csStX + csStW - 15} y2={csStY + 13} stroke="#22C55E" strokeWidth="2.1" />
            <line x1={csStX + csStW - 2} y1={csStY + 5} x2={csStX + csStW - 12} y2={csStY + 16} stroke="#22C55E" strokeWidth="2.1" />
            {/* Corner ties / bottom hook emphasis matching blueprint */}
            <line x1={csStX + 5} y1={csStY + 2} x2={csStX + 12} y2={csStY + 9} stroke="#22C55E" strokeWidth="1.6" />
            <line x1={csStX + csStW - 5} y1={csStY + csStH - 2} x2={csStX + csStW - 12} y2={csStY + csStH - 9} stroke="#22C55E" strokeWidth="1.6" />
            <line x1={csStX + 5} y1={csStY + csStH - 2} x2={csStX + 12} y2={csStY + csStH - 9} stroke="#22C55E" strokeWidth="1.6" />

            {/* Red Top Bar Dots */}
            {topDotXs.map((cx, i) => (
              <circle
                key={`cs-top-${i}`}
                cx={cx}
                cy={csStY + 7.5}
                r={Math.max(4.5, Math.min(6.5, model.topBarDiaMm * 0.34))}
                fill="#EF4444"
                stroke="#FECACA"
                strokeWidth="0.6"
              />
            ))}

            {/* Optional Side Bar Dots */}
            {(model.sideBarCount || 0) >= 2 && (
              <>
                <circle cx={csStX + 6.5} cy={csStY + csStH / 2} r={4} fill="#C084FC" />
                <circle cx={csStX + csStW - 6.5} cy={csStY + csStH / 2} r={4} fill="#C084FC" />
              </>
            )}

            {/* Red Bottom Bar Dots */}
            {botDotXs.map((cx, i) => (
              <circle
                key={`cs-bot-${i}`}
                cx={cx}
                cy={csStY + csStH - 7.5}
                r={Math.max(4.5, Math.min(6.8, model.botBarDiaMm * 0.34))}
                fill="#EF4444"
                stroke="#FECACA"
                strokeWidth="0.6"
              />
            ))}

            {/* Top Bar Leader Callout */}
            <polyline
              points={`${topDotXs[0]},${csStY + 3} ${csZoneX + 16},${64} ${csZoneX + 46},${64}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
            />
            <polyline
              points={`${topDotXs[topDotXs.length - 1]},${csStY + 3} ${csZoneX + 16},${64}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
            />
            <text x={csZoneX + 51} y={62} fill="#F8FAFC" fontSize="11.5" fontFamily="sans-serif">
              {model.topBarCount}-Ø{model.topBarDiaMm}
            </text>
            <text x={csZoneX + 51} y={76} fill="#CBD5E1" fontSize="10.5" fontFamily="sans-serif">
              (Top Bar)
            </text>

            {/* Stirrup Inside Text Callout */}
            <text x={csZoneX} y={csY + csH * 0.5 - 6} textAnchor="middle" fill="#F1F5F9" fontSize="9.5" fontFamily="sans-serif">
              Stirrup
            </text>
            <text x={csZoneX} y={csY + csH * 0.5 + 6} textAnchor="middle" fill="#E2E8F0" fontSize="9" fontFamily="sans-serif">
              Ø{model.stirrupDiaMm} @ {model.stirrupSpacingMm} c/c
            </text>
            <text x={csZoneX} y={csY + csH * 0.5 + 17} textAnchor="middle" fill="#CBD5E1" fontSize="7.5" fontFamily="sans-serif">
              ({model.stirrupLegs}-leg links)
            </text>

            {/* Bottom Bar Leader Callout */}
            <polyline
              points={`${botDotXs[botDotXs.length - 1]},${csStY + csStH - 2} ${csX + csW + 22},${csY + csH + 8} ${csX + csW + 38},${csY + csH + 8}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
            />
            <text x={csX + csW + 42} y={csY + csH + 5} fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              {model.botBarCount}-Ø{model.botBarDiaMm}
            </text>
            <text x={csX + csW + 42} y={csY + csH + 18} fill="#CBD5E1" fontSize="9.8" fontFamily="sans-serif">
              (Bottom Bar)
            </text>

            {/* Depth Dimension (D) on Right */}
            <line x1={csX + csW + 10} y1={csY} x2={csX + csW + 46} y2={csY} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={csX + csW + 10} y1={csY + csH} x2={csX + csW + 46} y2={csY + csH} stroke="#CBD5E1" strokeWidth="0.8" />
            <line
              x1={csX + csW + 38}
              y1={csY}
              x2={csX + csW + 38}
              y2={csY + csH}
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
              markerEnd="url(#rds-arr-sm)"
            />
            <text x={csX + csW + 46} y={csY + csH / 2 - 4} fill="#F8FAFC" fontSize="10.5" fontFamily="sans-serif">
              Beam Depth
            </text>
            <text x={csX + csW + 46} y={csY + csH / 2 + 10} fill="#CBD5E1" fontSize="10" fontFamily="sans-serif">
              (D = {model.depthMm})
            </text>

            {/* Width Dimension (b) underneath */}
            <line x1={csX} y1={csY + csH + 6} x2={csX} y2={csY + csH + 26} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={csX + csW} y1={csY + csH + 6} x2={csX + csW} y2={csY + csH + 26} stroke="#CBD5E1" strokeWidth="0.8" />
            <line
              x1={csX}
              y1={csY + csH + 18}
              x2={csX + csW}
              y2={csY + csH + 18}
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
              markerEnd="url(#rds-arr-sm)"
            />
            <text x={csZoneX} y={csY + csH + 34} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontFamily="sans-serif">
              Width ({model.widthMm})
            </text>

            {/* Underlined View Title */}
            <text
              x={csZoneX + 12}
              y={358}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="14.5"
              fontWeight="600"
              letterSpacing="0.4"
              fontFamily="sans-serif"
            >
              BEAM CROSS SECTION
            </text>
            <line x1={csZoneX - 78} y1={363} x2={csZoneX + 102} y2={363} stroke="#E2E8F0" strokeWidth="1" />
            <text x={csZoneX + 12} y={381} textAnchor="middle" fill="#E2E8F0" fontSize="11.5" fontFamily="sans-serif">
              Scale  1 : 10
            </text>
          </g>

          {/* =================================================================
              ZONE 3 (BOTTOM-LEFT): EXTRACTED BAR SHAPES & STIRRUP DETAIL
             ================================================================= */}
          <g>
            {/* Pulled-out Top Bar Shape */}
            <text x={246} y={429} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              Top Bar : {model.topBarCount}-Ø{model.topBarDiaMm} (Continuous)
            </text>
            <polyline
              points="58,448 53,453 53,458 452,458 452,472"
              fill="none"
              stroke="#EF4444"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Top Bar Ld Dimension */}
            <line x1={398} y1={464} x2={398} y2={486} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={452} y1={474} x2={452} y2={486} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={398} y1={480} x2={452} y2={480} stroke="#E2E8F0" strokeWidth="0.9" markerStart="url(#rds-arr-sm)" markerEnd="url(#rds-arr-sm)" />
            <text x={425} y={475} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontFamily="sans-serif">
              Ld ({model.ldCompressionMm})
            </text>

            {/* Pulled-out Bottom Bar Shape */}
            <text x={246} y={505} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              Bottom Bar : {model.botBarCount}-Ø{model.botBarDiaMm} (Continuous)
            </text>
            <polyline
              points="60,515 53,515 53,529 452,529 452,515 445,515"
              fill="none"
              stroke="#EF4444"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Bottom Bar Ld Dimension */}
            <line x1={398} y1={534} x2={398} y2={556} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={452} y1={534} x2={452} y2={556} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={398} y1={549} x2={452} y2={549} stroke="#E2E8F0" strokeWidth="0.9" markerStart="url(#rds-arr-sm)" markerEnd="url(#rds-arr-sm)" />
            <text x={425} y={544} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontFamily="sans-serif">
              Ld ({model.ldTensionMm})
            </text>

            {/* Enlarged Green Stirrup Detail */}
            <text x={sdX + sdW / 2} y={575} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              Stirrup : Ø{model.stirrupDiaMm} @ {model.stirrupSpacingMm} c/c
            </text>
            <text x={sdX + sdW / 2} y={589} textAnchor="middle" fill="#CBD5E1" fontSize="9.5" fontFamily="sans-serif">
              (As per design)
            </text>
            <rect
              x={sdX}
              y={sdY}
              width={sdW}
              height={sdH}
              rx={9}
              fill="none"
              stroke="#22C55E"
              strokeWidth="3.2"
            />
            {/* Double-stroke inner accent + 135° seismic hooks */}
            <rect
              x={sdX + 4}
              y={sdY + 4}
              width={sdW - 8}
              height={sdH - 8}
              rx={6}
              fill="none"
              stroke="#4ADE80"
              strokeWidth="1.2"
              opacity="0.7"
            />
            <line x1={sdX + sdW - 8} y1={sdY + 3} x2={sdX + sdW - 22} y2={sdY + 18} stroke="#22C55E" strokeWidth="2.6" />
            <line x1={sdX + sdW - 3} y1={sdY + 8} x2={sdX + sdW - 17} y2={sdY + 23} stroke="#22C55E" strokeWidth="2.6" />
            <line x1={sdX + 8} y1={sdY + 3} x2={sdX + 18} y2={sdY + 13} stroke="#22C55E" strokeWidth="2" />
            <line x1={sdX + 8} y1={sdY + sdH - 3} x2={sdX + 18} y2={sdY + sdH - 13} stroke="#22C55E" strokeWidth="2" />
            <line x1={sdX + sdW - 8} y1={sdY + sdH - 3} x2={sdX + sdW - 18} y2={sdY + sdH - 13} stroke="#22C55E" strokeWidth="2" />

            {/* Right Dimension: h - 2 cover */}
            <line x1={sdX + sdW + 10} y1={sdY} x2={sdX + sdW + 56} y2={sdY} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={sdX + sdW + 10} y1={sdY + sdH} x2={sdX + sdW + 56} y2={sdY + sdH} stroke="#CBD5E1" strokeWidth="0.8" />
            <line
              x1={sdX + sdW + 46}
              y1={sdY}
              x2={sdX + sdW + 46}
              y2={sdY + sdH}
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
              markerEnd="url(#rds-arr-sm)"
            />
            <text x={sdX + sdW + 56} y={sdY + 28} fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              h - 2 cover
            </text>
            <text x={sdX + sdW + 56} y={sdY + 43} fill="#CBD5E1" fontSize="9.8" fontFamily="sans-serif">
              ({model.depthMm} - 2×{model.coverMm}
            </text>
            <text x={sdX + sdW + 56} y={sdY + 56} fill="#4ADE80" fontSize="10.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              = {innerH} mm)
            </text>

            {/* Bottom Dimension: b - 2 cover */}
            <line x1={sdX} y1={sdY + sdH + 8} x2={sdX} y2={sdY + sdH + 28} stroke="#CBD5E1" strokeWidth="0.8" />
            <line x1={sdX + sdW} y1={sdY + sdH + 8} x2={sdX + sdW} y2={sdY + sdH + 28} stroke="#CBD5E1" strokeWidth="0.8" />
            <line
              x1={sdX}
              y1={sdY + sdH + 20}
              x2={sdX + sdW}
              y2={sdY + sdH + 20}
              stroke="#E2E8F0"
              strokeWidth="0.95"
              markerStart="url(#rds-arr-sm)"
              markerEnd="url(#rds-arr-sm)"
            />
            <text x={sdX + sdW / 2} y={sdY + sdH + 37} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="sans-serif">
              b - 2 cover
            </text>
            <text x={sdX + sdW / 2} y={sdY + sdH + 51} textAnchor="middle" fill="#4ADE80" fontSize="10" fontFamily="JetBrains Mono, monospace">
              ({model.widthMm} - 2×{model.coverMm} = {innerB} mm)
            </text>

            {/* Stirrup Detail Title */}
            <text x={sdX + sdW / 2} y={744} textAnchor="middle" fill="#F8FAFC" fontSize="13.5" fontWeight="600" letterSpacing="0.4" fontFamily="sans-serif">
              STIRRUP DETAIL
            </text>
            <line x1={sdX - 6} y1={749} x2={sdX + sdW + 6} y2={749} stroke="#E2E8F0" strokeWidth="1" />
          </g>

          {/* =================================================================
              ZONE 4 (BOTTOM-RIGHT): BAR BENDING SCHEDULE (TYPICAL) + NOTES
             ================================================================= */}
          <g>
            {/* Title */}
            <text x={502} y={423} fill="#F8FAFC" fontSize="12.5" fontWeight="600" letterSpacing="0.4" fontFamily="sans-serif">
              BAR BENDING SCHEDULE (TYPICAL)
            </text>
            <line x1={502} y1={428} x2={742} y2={428} stroke="#E2E8F0" strokeWidth="0.9" />

            {/* CAD Table */}
            {(() => {
              const tx = 502;
              const ty = 435;
              const colWidths = [102, 52, 104, 108, 74];
              const tableW = colWidths.reduce((a, b) => a + b, 0);
              const headerH = 30;
              const rowH = model.bbsRows.length > 4 ? 24 : 28;
              const rows = model.bbsRows;
              const tableH = headerH + rows.length * rowH;

              const colXs = [tx];
              colWidths.forEach((cw) => colXs.push(colXs[colXs.length - 1] + cw));

              return (
                <g>
                  <rect x={tx} y={ty} width={tableW} height={tableH} fill="#071B33" stroke="#E2E8F0" strokeWidth="1.2" />
                  <line x1={tx} y1={ty + headerH} x2={tx + tableW} y2={ty + headerH} stroke="#E2E8F0" strokeWidth="1" />

                  {/* Vertical column lines */}
                  {colXs.slice(1, -1).map((vx, i) => (
                    <line key={`v-${i}`} x1={vx} y1={ty} x2={vx} y2={ty + tableH} stroke="#94A3B8" strokeWidth="0.9" />
                  ))}

                  {/* Header labels */}
                  <text x={(colXs[0] + colXs[1]) / 2} y={ty + 19} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontWeight="600">
                    Bar Mark
                  </text>
                  <text x={(colXs[1] + colXs[2]) / 2} y={ty + 13} textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="600">
                    Dia
                  </text>
                  <text x={(colXs[1] + colXs[2]) / 2} y={ty + 25} textAnchor="middle" fill="#CBD5E1" fontSize="9">
                    (mm)
                  </text>
                  <text x={(colXs[2] + colXs[3]) / 2} y={ty + 19} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontWeight="600">
                    Shape
                  </text>
                  <text x={(colXs[3] + colXs[4]) / 2} y={ty + 13} textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="600">
                    Length
                  </text>
                  <text x={(colXs[3] + colXs[4]) / 2} y={ty + 25} textAnchor="middle" fill="#CBD5E1" fontSize="9">
                    (mm)
                  </text>
                  <text x={(colXs[4] + colXs[5]) / 2} y={ty + 19} textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontWeight="600">
                    Qty
                  </text>

                  {/* Body rows */}
                  {rows.map((row, rIdx) => {
                    const ry = ty + headerH + rIdx * rowH;
                    const midRy = ry + rowH / 2;
                    return (
                      <g key={`bbs-r-${rIdx}`}>
                        {rIdx > 0 && (
                          <line x1={tx} y1={ry} x2={tx + tableW} y2={ry} stroke="#64748B" strokeWidth="0.8" />
                        )}
                        <text x={colXs[0] + 6} y={midRy + 3.5} fill="#F1F5F9" fontSize="10" fontFamily="sans-serif">
                          {row.mark}
                        </text>
                        <text x={(colXs[1] + colXs[2]) / 2} y={midRy + 3.5} textAnchor="middle" fill="#F8FAFC" fontSize="10" fontFamily="JetBrains Mono, monospace">
                          {row.diaMm}
                        </text>

                        {/* Actual Mini Rebar Shape Sketch */}
                        {row.shape === 'stirrup' ? (
                          <g>
                            <rect
                              x={colXs[2] + 38}
                              y={midRy - 8.5}
                              width={26}
                              height={17}
                              rx={2.5}
                              fill="none"
                              stroke="#22C55E"
                              strokeWidth="1.8"
                            />
                            <line x1={colXs[2] + 62} y1={midRy - 7.5} x2={colXs[2] + 56} y2={midRy - 1.5} stroke="#22C55E" strokeWidth="1.4" />
                          </g>
                        ) : (
                          <polyline
                            points={
                              row.shape === 'top-bar'
                                ? `${colXs[2] + 16},${midRy + 3.5} ${colXs[2] + 16},${midRy - 2} ${colXs[3] - 16},${midRy - 2} ${colXs[3] - 16},${midRy + 3.5}`
                                : row.shape === 'bot-bar'
                                ? `${colXs[2] + 16},${midRy - 3.5} ${colXs[2] + 16},${midRy + 2} ${colXs[3] - 16},${midRy + 2} ${colXs[3] - 16},${midRy - 3.5}`
                                : `${colXs[2] + 16},${midRy} ${colXs[3] - 16},${midRy}`
                            }
                            fill="none"
                            stroke={
                              row.shape === 'extra-bar'
                                ? '#FBBF24'
                                : row.shape === 'side-bar'
                                ? '#C084FC'
                                : '#EF4444'
                            }
                            strokeWidth="2"
                            strokeLinejoin="round"
                          />
                        )}

                        <text x={(colXs[3] + colXs[4]) / 2} y={midRy + 3.5} textAnchor="middle" fill="#E2E8F0" fontSize="9.8" fontFamily="JetBrains Mono, monospace">
                          {row.lengthLabel}
                        </text>
                        <text x={(colXs[4] + colXs[5]) / 2} y={midRy + 3.5} textAnchor="middle" fill="#F8FAFC" fontSize="9.8" fontFamily="JetBrains Mono, monospace">
                          {row.qtyLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()}

            {/* Engineering NOTES Block */}
            {(() => {
              const rowH = model.bbsRows.length > 4 ? 24 : 28;
              const tableBottom = 435 + 30 + model.bbsRows.length * rowH;
              const notesY = Math.min(646, Math.max(588, tableBottom + 18));
              const notes = [
                '1. All dimensions are in millimeters unless otherwise specified.',
                `2. Concrete grade : ${model.concreteGrade} (nominal / structural design).`,
                `3. Steel grade : ${model.steelGrade} deformed reinforcement bars.`,
                `4. Clear cover : ${model.coverMm} mm (unless otherwise specified).`,
                `5. Lap length : 50Ø tension (${50 * model.botBarDiaMm} mm), 40Ø compression (${40 * model.topBarDiaMm} mm).`,
                '6. Stirrups spacing may be adjusted as per structural design.',
                `7. ${model.codeNote || 'Follow ES EN 1992-1-1 / NBC 205 for detailing.'}`,
              ];
              return (
                <g>
                  <text x={502} y={notesY} fill="#F8FAFC" fontSize="11.5" fontWeight="600" fontFamily="sans-serif">
                    NOTES:
                  </text>
                  <line x1={502} y1={notesY + 3} x2={546} y2={notesY + 3} stroke="#E2E8F0" strokeWidth="0.9" />
                  {notes.map((line, i) => (
                    <text
                      key={`note-${i}`}
                      x={502}
                      y={notesY + 18 + i * 14}
                      fill="#DCE5F0"
                      fontSize="9.8"
                      fontFamily="sans-serif"
                    >
                      {line}
                    </text>
                  ))}
                </g>
              );
            })()}
          </g>

          {/* =================================================================
              BOTTOM DRAWING TITLE BLOCK BAR
             ================================================================= */}
          <g>
            <line x1={M} y1={footerY} x2={W - M} y2={footerY} stroke="#CBD5E1" strokeWidth="1.2" />
            <line x1={636} y1={footerY} x2={636} y2={H - M} stroke="#94A3B8" strokeWidth="1" />
            <line x1={876} y1={footerY} x2={876} y2={H - M} stroke="#94A3B8" strokeWidth="1" />

            {/* Left Title */}
            <text
              x={38}
              y={footerY + 33}
              fill="#F8FAFC"
              fontSize="17"
              fontWeight="500"
              letterSpacing="0.8"
              fontFamily="sans-serif"
            >
              {model.title}
            </text>

            {/* Scale Label */}
            <text
              x={756}
              y={footerY + 32}
              textAnchor="middle"
              fill="#E2E8F0"
              fontSize="12"
              letterSpacing="0.5"
              fontFamily="sans-serif"
            >
              SCALE  :  {model.scaleText || 'AS SHOWN'}
            </text>

            {/* North Arrow */}
            <g transform={`translate(919, ${footerY + 29})`}>
              <circle cx="0" cy="0" r="11" fill="none" stroke="#E2E8F0" strokeWidth="1.1" />
              <polygon points="0,-16 -5,2 0,-2" fill="#E2E8F0" />
              <polygon points="0,-16 5,2 0,-2" fill="none" stroke="#E2E8F0" strokeWidth="0.9" />
              <line x1="0" y1="11" x2="0" y2="16" stroke="#E2E8F0" strokeWidth="1" />
              <line x1="-11" y1="0" x2="-15" y2="0" stroke="#E2E8F0" strokeWidth="1" />
              <line x1="11" y1="0" x2="15" y2="0" stroke="#E2E8F0" strokeWidth="1" />
              <text x="0" y="-19" textAnchor="middle" fill="#F8FAFC" fontSize="9.5" fontWeight="700" fontFamily="sans-serif">
                N
              </text>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
};
