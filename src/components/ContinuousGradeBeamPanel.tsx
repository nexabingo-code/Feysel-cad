import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { RebarEntry } from '../types/takeoff';
import {
  computeContinuousGradeBeamRebar,
  ContinuousGradeBeamConfig,
  ContinuousGradeBeamOutput,
  ContinuousGradeBeamSpan,
  makeDefaultSpan,
} from '../utils/continuousGradeBeam';
import {
  buildSheetModelFromContinuousGb,
  RebarDetailingSheet,
} from './RebarDetailingSheet';

const REBAR_DIAS = [8, 10, 12, 14, 16, 20, 24, 25, 32];
const LINK_DIAS = [6, 8, 10, 12];
const CONCRETE_GRADES = ['C20/25', 'C25/30', 'C30/37', 'C35/45', 'C40/50'];

interface ContinuousGradeBeamPanelProps {
  config: ContinuousGradeBeamConfig;
  sheetId: string;
  planGradeBeamCount: number;
  isSynced: boolean;
  syncFlash: string | null;
  onChangeConfig: (next: ContinuousGradeBeamConfig) => void;
  onReloadFromPlan: () => void;
  onSyncToBbs: (out: ContinuousGradeBeamOutput, entries: Array<Omit<RebarEntry, 'id'>>) => void;
}

const ContinuousElevationSvg: React.FC<{
  cfg: ContinuousGradeBeamConfig;
  out: ContinuousGradeBeamOutput;
}> = ({ cfg, out }) => {
  const W = 760;
  const H = 264;
  const padL = 44;
  const padR = 44;
  const beamY = 64;
  const beamH = 74;
  const usableW = W - padL - padR;

  const spans = cfg.spans.length > 0 ? cfg.spans : [makeDefaultSpan(0, 4.0)];
  const totalSpanM = Math.max(0.5, spans.reduce((s, sp) => s + Math.max(0.3, sp.lengthM || 0), 0));
  const scaleX = usableW / totalSpanM;

  // Compute cumulative X positions for each support
  const supportXs: number[] = [padL];
  let acc = padL;
  spans.forEach((sp) => {
    acc += Math.max(0.3, sp.lengthM || 0) * scaleX;
    supportXs.push(acc);
  });

  const colW = 14;
  const topBarY = beamY + 12;
  const botBarY = beamY + beamH - 12;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[250px] block">
      <defs>
        <pattern id="cgb-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1E293B" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="#031224" />
      <rect width={W} height={H} fill="url(#cgb-grid)" opacity="0.65" />

      {/* Support columns / pedestals */}
      {supportXs.map((sx, idx) => (
        <g key={`sup-${idx}`}>
          <rect
            x={sx - colW / 2}
            y={beamY - 20}
            width={colW}
            height={beamH + 46}
            fill="#0F172A"
            stroke="#64748B"
            strokeWidth={1.1}
          />
          {/* Support axis bubble */}
          <circle cx={sx} cy={22} r={10} fill="#071B33" stroke="#38BDF8" strokeWidth={1.2} />
          <text
            x={sx}
            y={25.5}
            textAnchor="middle"
            fill="#E0F2FE"
            fontSize={9}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {idx + 1}
          </text>
          <line
            x1={sx}
            y1={32}
            x2={sx}
            y2={beamY - 20}
            stroke="#38BDF8"
            strokeWidth={0.7}
            strokeDasharray="3 3"
            opacity={0.55}
          />
        </g>
      ))}

      {/* Continuous concrete grade beam body */}
      <rect
        x={padL - colW / 2}
        y={beamY}
        width={usableW + colW}
        height={beamH}
        fill="#0F1E33"
        fillOpacity={0.78}
        stroke="#CBD5E1"
        strokeWidth={1.3}
      />

      {/* Stirrup zones (dense at L/4 support zones, wider at L/2 midspan) */}
      {spans.map((sp, i) => {
        const x0 = supportXs[i] + colW / 2;
        const x1 = supportXs[i + 1] - colW / 2;
        const clearW = x1 - x0;
        if (clearW < 18) return null;
        const endZone = clearW * 0.25;
        const ticks: number[] = [];
        const denseStep = Math.max(5, Math.min(11, (sp.stirrupSupportSpacingMm || 120) / 18));
        const midStep = Math.max(denseStep + 3, Math.min(20, (sp.stirrupMidSpacingMm || 200) / 16));
        for (let x = x0 + 3; x <= x0 + endZone; x += denseStep) ticks.push(x);
        for (let x = x0 + endZone + midStep * 0.7; x < x1 - endZone; x += midStep) ticks.push(x);
        for (let x = x1 - endZone; x <= x1 - 3; x += denseStep) ticks.push(x);
        return (
          <g key={`st-${sp.id}`} opacity={0.85}>
            {ticks.map((tx, ti) => (
              <line
                key={ti}
                x1={tx}
                y1={beamY + 6}
                x2={tx}
                y2={beamY + beamH - 6}
                stroke="#22C55E"
                strokeWidth={1}
              />
            ))}
          </g>
        );
      })}

      {/* Continuous Top Main Bar (Red) with 90° outer hooks */}
      <polyline
        points={`${padL - 3},${topBarY + 22} ${padL - 3},${topBarY} ${supportXs[supportXs.length - 1] + 3},${topBarY} ${supportXs[supportXs.length - 1] + 3},${topBarY + 22}`}
        fill="none"
        stroke="#EF4444"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />

      {/* Continuous Bottom Main Bar (Red) with 90° outer hooks */}
      <polyline
        points={`${padL - 3},${botBarY - 22} ${padL - 3},${botBarY} ${supportXs[supportXs.length - 1] + 3},${botBarY} ${supportXs[supportXs.length - 1] + 3},${botBarY - 22}`}
        fill="none"
        stroke="#EF4444"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />

      {/* Optional Side / Skin Bars */}
      {cfg.sideBarCount > 0 && (
        <line
          x1={padL - 2}
          y1={beamY + beamH / 2}
          x2={supportXs[supportXs.length - 1] + 2}
          y2={beamY + beamH / 2}
          stroke="#C084FC"
          strokeWidth={1.4}
          strokeDasharray="6 3"
        />
      )}

      {/* Lap Splice markers when continuous run > stock bar length */}
      {out.splicePositionsM.map((posM, idx) => {
        const sx = padL + Math.min(totalSpanM, posM) * scaleX;
        return (
          <g key={`lap-${idx}`}>
            <line x1={sx - 9} y1={topBarY - 5} x2={sx + 9} y2={topBarY - 5} stroke="#38BDF8" strokeWidth={2} />
            <text x={sx} y={topBarY - 8} textAnchor="middle" fill="#7DD3FC" fontSize={7.5} fontFamily="JetBrains Mono, monospace">
              LAP
            </text>
          </g>
        );
      })}

      {/* Extra Top Negative Support Bars (Amber) & Midspan Extra Bottom Bars (Violet) */}
      {spans.map((sp, i) => {
        const x0 = supportXs[i];
        const x1 = supportXs[i + 1];
        const lenPx = x1 - x0;
        const leftExtra = sp.extraTopLeftCount > 0 ? (
          <line
            key={`etl-${sp.id}`}
            x1={i === 0 ? x0 - 2 : x0}
            y1={topBarY + 7}
            x2={x0 + lenPx * 0.3}
            y2={topBarY + 7}
            stroke="#FBBF24"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ) : null;
        const rightExtra = sp.extraTopRightCount > 0 ? (
          <line
            key={`etr-${sp.id}`}
            x1={x1 - lenPx * 0.3}
            y1={topBarY + 7}
            x2={i === spans.length - 1 ? x1 + 2 : x1}
            y2={topBarY + 7}
            stroke="#FBBF24"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ) : null;
        const midExtra = sp.extraBotMidCount > 0 ? (
          <line
            key={`ebm-${sp.id}`}
            x1={x0 + lenPx * 0.15}
            y1={botBarY - 7}
            x2={x1 - lenPx * 0.15}
            y2={botBarY - 7}
            stroke="#A78BFA"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ) : null;
        return (
          <g key={`ex-${sp.id}`}>
            {leftExtra}
            {rightExtra}
            {midExtra}
          </g>
        );
      })}

      {/* Per-Span Dimension Labels (Band y=176..196) */}
      {spans.map((sp, i) => {
        const x0 = supportXs[i];
        const x1 = supportXs[i + 1];
        const midX = (x0 + x1) / 2;
        const dimY = beamY + beamH + 40;
        return (
          <g key={`dim-${sp.id}`}>
            <line x1={x0 + 2} y1={dimY} x2={x1 - 2} y2={dimY} stroke="#64748B" strokeWidth={1} />
            <circle cx={x0} cy={dimY} r={2} fill="#38BDF8" />
            <circle cx={x1} cy={dimY} r={2} fill="#38BDF8" />
            <text
              x={midX}
              y={dimY - 4}
              textAnchor="middle"
              fill="#F1F5F9"
              fontSize={9.2}
              fontWeight={600}
              fontFamily="JetBrains Mono, monospace"
            >
              {sp.label}: {sp.lengthM.toFixed(2)}m
            </text>
            <text
              x={midX}
              y={dimY + 12}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize={8}
              fontFamily="JetBrains Mono, monospace"
            >
              Ø{cfg.stirrupDiaMm}@{sp.stirrupSupportSpacingMm}/{sp.stirrupMidSpacingMm}
            </text>
          </g>
        );
      })}

      {/* Overall Total Run Dimension Bar (Band y=214..226) */}
      <line x1={padL} y1={216} x2={padL} y2={228} stroke="#38BDF8" strokeWidth={1} />
      <line
        x1={supportXs[supportXs.length - 1]}
        y1={216}
        x2={supportXs[supportXs.length - 1]}
        y2={228}
        stroke="#38BDF8"
        strokeWidth={1}
      />
      <line
        x1={padL}
        y1={224}
        x2={supportXs[supportXs.length - 1]}
        y2={224}
        stroke="#38BDF8"
        strokeWidth={1.1}
      />
      <text
        x={W / 2}
        y={219}
        textAnchor="middle"
        fill="#7DD3FC"
        fontSize={9.2}
        fontWeight={700}
        fontFamily="JetBrains Mono, monospace"
      >
        TOTAL RUN L = {out.totalRunLengthM.toFixed(2)}m · {cfg.topContCount}Φ{cfg.topContDiaMm}T + {cfg.botContCount}Φ{cfg.botContDiaMm}B
      </text>

      {/* Dedicated Bottom Legend Strip (Band y=248, completely separated) */}
      <g transform={`translate(${padL}, 249)`}>
        <rect x={0} y={-5} width={10} height={3} fill="#EF4444" />
        <text x={14} y={-1} fill="#CBD5E1" fontSize={8}>Top &amp; Bot Main</text>
        <rect x={102} y={-5} width={10} height={3} fill="#22C55E" />
        <text x={116} y={-1} fill="#CBD5E1" fontSize={8}>Stirrups</text>
        <rect x={168} y={-5} width={10} height={3} fill="#FBBF24" />
        <text x={182} y={-1} fill="#CBD5E1" fontSize={8}>Extra Top (Sup.)</text>
        <rect x={274} y={-5} width={10} height={3} fill="#A78BFA" />
        <text x={288} y={-1} fill="#CBD5E1" fontSize={8}>Extra Bot (Mid)</text>
      </g>
    </svg>
  );
};

const ContinuousCrossSectionSvg: React.FC<{ cfg: ContinuousGradeBeamConfig }> = ({ cfg }) => {
  const b = Math.max(150, cfg.widthMm);
  const h = Math.max(250, cfg.depthMm);
  const W = 210;
  const H = 264;
  const maxBox = 138;
  const sc = Math.min(maxBox / b, maxBox / h);
  const bw = b * sc;
  const bh = h * sc;
  const bx = (W - bw) / 2 + 6;
  const by = (H - bh) / 2 - 8;
  const cov = Math.max(7, cfg.coverMm * sc);

  const spreadX = (count: number) => {
    const out: number[] = [];
    if (count <= 0) return out;
    if (count === 1) return [bx + bw / 2];
    const x0 = bx + cov + 5;
    const x1 = bx + bw - cov - 5;
    for (let i = 0; i < count; i++) out.push(x0 + ((x1 - x0) * i) / (count - 1));
    return out;
  };

  const topXs = spreadX(Math.min(8, cfg.topContCount));
  const botXs = spreadX(Math.min(8, cfg.botContCount));
  const sidePairs = Math.floor(Math.min(6, cfg.sideBarCount) / 2);
  const stX = bx + cov;
  const stY = by + cov;
  const stW = Math.max(14, bw - cov * 2);
  const stH = Math.max(14, bh - cov * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[250px] block">
      <rect width={W} height={H} fill="#031224" />
      <rect x={bx} y={by} width={bw} height={bh} fill="#0F1E33" stroke="#CBD5E1" strokeWidth={1.5} />
      {/* Closed Stirrup + 135° Seismic Hooks */}
      <rect
        x={stX}
        y={stY}
        width={stW}
        height={stH}
        rx={4}
        fill="none"
        stroke="#22C55E"
        strokeWidth={2}
      />
      <line x1={stX + stW - 4} y1={stY + 2} x2={stX + stW - 12} y2={stY + 10} stroke="#22C55E" strokeWidth={1.8} />
      <line x1={stX + stW - 2} y1={stY + 4} x2={stX + stW - 10} y2={stY + 12} stroke="#22C55E" strokeWidth={1.8} />

      {topXs.map((cx, i) => (
        <circle key={`t-${i}`} cx={cx} cy={stY + 5.5} r={4.2} fill="#EF4444" stroke="#FECACA" strokeWidth={0.6} />
      ))}
      {botXs.map((cx, i) => (
        <circle key={`b-${i}`} cx={cx} cy={stY + stH - 5.5} r={4.2} fill="#EF4444" stroke="#FECACA" strokeWidth={0.6} />
      ))}
      {Array.from({ length: sidePairs }).map((_, i) => {
        const y = stY + (stH * (i + 1)) / (sidePairs + 1);
        return (
          <g key={`s-${i}`}>
            <circle cx={stX + 4.5} cy={y} r={3.2} fill="#C084FC" />
            <circle cx={stX + stW - 4.5} cy={y} r={3.2} fill="#C084FC" />
          </g>
        );
      })}
      <text x={bx + bw / 2} y={by - 10} textAnchor="middle" fill="#F1F5F9" fontSize={10} fontWeight={600} fontFamily="JetBrains Mono, monospace">
        b = {cfg.widthMm}mm
      </text>
      <text
        x={bx - 12}
        y={by + bh / 2}
        textAnchor="middle"
        fill="#F1F5F9"
        fontSize={10}
        fontWeight={600}
        fontFamily="JetBrains Mono, monospace"
        transform={`rotate(-90 ${bx - 12} ${by + bh / 2})`}
      >
        h = {cfg.depthMm}mm
      </text>
      <text x={W / 2} y={H - 16} textAnchor="middle" fill="#7DD3FC" fontSize={9.2} fontFamily="JetBrains Mono, monospace">
        {cfg.topContCount}Φ{cfg.topContDiaMm}T · {cfg.botContCount}Φ{cfg.botContDiaMm}B · Φ{cfg.stirrupDiaMm}
      </text>
    </svg>
  );
};

export const ContinuousGradeBeamPanel: React.FC<ContinuousGradeBeamPanelProps> = ({
  config,
  sheetId,
  planGradeBeamCount,
  isSynced,
  syncFlash,
  onChangeConfig,
  onReloadFromPlan,
  onSyncToBbs,
}) => {
  const out = useMemo(() => computeContinuousGradeBeamRebar(config, sheetId), [config, sheetId]);
  const [diagramView, setDiagramView] = useState<'sheet' | 'compact'>('sheet');
  const sheetModel = useMemo(
    () => buildSheetModelFromContinuousGb(config, out),
    [config, out]
  );

  const updateField = <K extends keyof ContinuousGradeBeamConfig>(
    key: K,
    val: ContinuousGradeBeamConfig[K]
  ) => {
    onChangeConfig({ ...config, [key]: val });
  };

  const updateSpan = (spanId: string, patch: Partial<ContinuousGradeBeamSpan>) => {
    onChangeConfig({
      ...config,
      spans: config.spans.map((sp) => (sp.id === spanId ? { ...sp, ...patch } : sp)),
    });
  };

  const addSpan = () => {
    const last = config.spans[config.spans.length - 1];
    const nextSp = makeDefaultSpan(config.spans.length, last?.lengthM || 4.0, {
      label: `Span ${config.spans.length + 1}`,
      extraTopLeftCount: 2,
      extraTopLeftDiaMm: config.topContDiaMm,
      extraTopRightCount: 0,
      extraTopRightDiaMm: config.topContDiaMm,
      extraBotMidCount: last?.extraBotMidCount || 0,
      extraBotMidDiaMm: config.botContDiaMm,
      stirrupSupportSpacingMm: last?.stirrupSupportSpacingMm || 120,
      stirrupMidSpacingMm: last?.stirrupMidSpacingMm || 200,
    });
    const updatedPrev = config.spans.map((sp, i) =>
      i === config.spans.length - 1 && sp.extraTopRightCount === 0
        ? { ...sp, extraTopRightCount: 2, extraTopRightDiaMm: config.topContDiaMm }
        : sp
    );
    onChangeConfig({ ...config, spans: [...updatedPrev, nextSp] });
  };

  const removeSpan = (spanId: string) => {
    if (config.spans.length <= 1) return;
    onChangeConfig({ ...config, spans: config.spans.filter((sp) => sp.id !== spanId) });
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-slate-100 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {/* Top Banner & Action Strip */}
        <div className="bg-slate-900 text-white rounded-lg px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                Continuous Grade Beam
              </span>
              <span className="text-xs font-semibold truncate">{config.mark}</span>
              <span className="text-[11px] text-slate-400 font-mono-tabular">
                · {config.spans.length} Span{config.spans.length === 1 ? '' : 's'} · {out.totalRunLengthM.toFixed(2)}m run
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              All grade beams unified as one continuous beam — edit every span, support extra top bars, midspan bottom bars, laps & stirrups manually.
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {syncFlash && (
              <span className="text-[11px] font-medium text-emerald-300 flex items-center gap-1 mr-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {syncFlash}
              </span>
            )}
            <button
              type="button"
              onClick={onReloadFromPlan}
              className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 rounded flex items-center gap-1"
              title="Re-import all traced Grade Beams from the drawing as continuous spans"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Load from Plan ({planGradeBeamCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onSyncToBbs(out, out.rebarEntries)}
              className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isSynced ? 'Re-Sync to BBS' : 'Sync to BBS'}</span>
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-5 gap-2 font-mono-tabular">
          <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
            <div className="text-[10px] font-sans text-slate-500">Mark & Spans</div>
            <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
              {config.mark} · {config.spans.length} sp
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
            <div className="text-[10px] font-sans text-slate-500">Total Run / Sec</div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5">
              {out.totalRunLengthM.toFixed(2)}m · {config.widthMm}×{config.depthMm}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
            <div className="text-[10px] font-sans text-slate-500">Concrete Vol</div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5">
              {out.concreteVolumeM3.toFixed(2)} m³{config.timesing > 1 ? ` (×${config.timesing})` : ''}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
            <div className="text-[10px] font-sans text-slate-500">Total Rebar Steel</div>
            <div className="text-xs font-bold text-blue-700 mt-0.5">
              {out.totalWeightKg.toFixed(1)} kg
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
            <div className="text-[10px] font-sans text-slate-500">EC2 Steel Ratio</div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5">
              {out.steelRatioKgPerM3.toFixed(1)} kg/m³
            </div>
          </div>
        </div>

        {/* Live Blueprint Detailing Sheet / Compact Split Toggle */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Rebar Detailing Drawing
            </span>
            <div className="inline-flex rounded border border-slate-300 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDiagramView('sheet')}
                className={`px-2.5 py-0.5 rounded-sm font-medium transition-colors ${
                  diagramView === 'sheet'
                    ? 'bg-[#031224] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Detail Sheet
              </button>
              <button
                type="button"
                onClick={() => setDiagramView('compact')}
                className={`px-2.5 py-0.5 rounded-sm font-medium transition-colors ${
                  diagramView === 'compact'
                    ? 'bg-[#031224] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Compact View
              </button>
            </div>
          </div>

          {diagramView === 'sheet' ? (
            <RebarDetailingSheet model={sheetModel} />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_230px] gap-3">
              <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-emerald-300 tracking-wide">
                    CONTINUOUS GRADE BEAM ELEVATION — ALL SPANS (NTS)
                  </span>
                  <span className="font-mono-tabular text-slate-400">
                    Stock {config.stockLengthM}m · Lap {config.lapMultiplier}d · Hook {config.hookMultiplier}d
                  </span>
                </div>
                <ContinuousElevationSvg cfg={config} out={out} />
              </div>

              <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-sky-300">SEC A-A</span>
                  <span className="font-mono-tabular text-slate-400">c={config.coverMm}</span>
                </div>
                <ContinuousCrossSectionSvg cfg={config} />
              </div>
            </div>
          )}
        </div>

        {/* Manual Section & Continuous Main Bar Inputs */}
        <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5 text-[11px]">
          <div className="font-semibold text-slate-800 text-xs">
            Manual Continuous Grade Beam Data
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Mark</span>
              <input
                type="text"
                value={config.mark}
                onChange={(e) => updateField('mark', e.target.value)}
                className="w-full px-1.5 py-1 font-mono font-semibold border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Width b (mm)</span>
              <input
                type="number"
                step={25}
                min={150}
                value={config.widthMm}
                onChange={(e) => updateField('widthMm', Math.max(150, parseInt(e.target.value, 10) || 250))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Depth h (mm)</span>
              <input
                type="number"
                step={25}
                min={200}
                value={config.depthMm}
                onChange={(e) => updateField('depthMm', Math.max(200, parseInt(e.target.value, 10) || 450))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Cover c (mm)</span>
              <input
                type="number"
                step={5}
                min={15}
                max={75}
                value={config.coverMm}
                onChange={(e) => updateField('coverMm', Math.max(15, Math.min(75, parseInt(e.target.value, 10) || 40)))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Grade</span>
              <select
                value={config.concreteGrade}
                onChange={(e) => updateField('concreteGrade', e.target.value)}
                className="w-full px-1 py-1 font-mono border border-slate-300 rounded bg-white"
              >
                {CONCRETE_GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Stock L (m)</span>
              <input
                type="number"
                step={0.5}
                min={6}
                max={18}
                value={config.stockLengthM}
                onChange={(e) => updateField('stockLengthM', Math.max(6, parseFloat(e.target.value) || 12))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Lap (×d)</span>
              <input
                type="number"
                step={5}
                min={25}
                max={60}
                value={config.lapMultiplier}
                onChange={(e) => updateField('lapMultiplier', Math.max(25, parseInt(e.target.value, 10) || 40))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Hook (×d)</span>
              <input
                type="number"
                step={1}
                min={6}
                max={20}
                value={config.hookMultiplier}
                onChange={(e) => updateField('hookMultiplier', Math.max(6, parseInt(e.target.value, 10) || 10))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-500">Timesing (×)</span>
              <input
                type="number"
                min={1}
                value={config.timesing}
                onChange={(e) => updateField('timesing', Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
            <div className="bg-sky-50/70 border border-sky-200 rounded px-2 py-1.5">
              <div className="text-[10px] font-semibold text-sky-800 mb-1">Continuous Top Bars</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={config.topContCount}
                  onChange={(e) => updateField('topContCount', Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-12 px-1 py-0.5 font-mono text-right border border-sky-300 rounded bg-white"
                />
                <span className="text-slate-500 font-mono">× Φ</span>
                <select
                  value={config.topContDiaMm}
                  onChange={(e) => updateField('topContDiaMm', parseInt(e.target.value, 10))}
                  className="flex-1 px-1 py-0.5 font-mono border border-sky-300 rounded bg-white"
                >
                  {REBAR_DIAS.map((d) => <option key={d} value={d}>{d} mm</option>)}
                </select>
              </div>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded px-2 py-1.5">
              <div className="text-[10px] font-semibold text-emerald-800 mb-1">Continuous Bottom Bars</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={config.botContCount}
                  onChange={(e) => updateField('botContCount', Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-12 px-1 py-0.5 font-mono text-right border border-emerald-300 rounded bg-white"
                />
                <span className="text-slate-500 font-mono">× Φ</span>
                <select
                  value={config.botContDiaMm}
                  onChange={(e) => updateField('botContDiaMm', parseInt(e.target.value, 10))}
                  className="flex-1 px-1 py-0.5 font-mono border border-emerald-300 rounded bg-white"
                >
                  {REBAR_DIAS.map((d) => <option key={d} value={d}>{d} mm</option>)}
                </select>
              </div>
            </div>

            <div className="bg-violet-50/70 border border-violet-200 rounded px-2 py-1.5">
              <div className="text-[10px] font-semibold text-violet-800 mb-1">Side / Skin Bars</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={8}
                  step={2}
                  value={config.sideBarCount}
                  onChange={(e) => updateField('sideBarCount', Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-12 px-1 py-0.5 font-mono text-right border border-violet-300 rounded bg-white"
                />
                <span className="text-slate-500 font-mono">× Φ</span>
                <select
                  value={config.sideBarDiaMm}
                  onChange={(e) => updateField('sideBarDiaMm', parseInt(e.target.value, 10))}
                  className="flex-1 px-1 py-0.5 font-mono border border-violet-300 rounded bg-white"
                >
                  {REBAR_DIAS.map((d) => <option key={d} value={d}>{d} mm</option>)}
                </select>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
              <div className="text-[10px] font-semibold text-slate-700 mb-1">Stirrups (Dia & Legs)</div>
              <div className="flex items-center gap-1.5">
                <select
                  value={config.stirrupDiaMm}
                  onChange={(e) => updateField('stirrupDiaMm', parseInt(e.target.value, 10))}
                  className="flex-1 px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                >
                  {LINK_DIAS.map((d) => <option key={d} value={d}>Φ{d}</option>)}
                </select>
                <select
                  value={config.stirrupLegs}
                  onChange={(e) => updateField('stirrupLegs', parseInt(e.target.value, 10))}
                  className="w-20 px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                >
                  <option value={2}>2-leg</option>
                  <option value={4}>4-leg</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Editable Continuous Spans Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">
                Continuous Spans & Manual Extra Reinforcement ({config.spans.length} spans)
              </h3>
              <p className="text-[10px] text-slate-500">
                Edit each span length, support column width, negative extra top bars, positive midspan bars & stirrup spacing (c/c mm).
              </p>
            </div>
            <button
              type="button"
              onClick={addSpan}
              className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Add Span</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] min-w-[820px]">
              <thead className="bg-slate-100 text-[10px] text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-1.5 px-2">#</th>
                  <th className="py-1.5 px-2">Span Label</th>
                  <th className="py-1.5 px-1.5 text-right">Length (m)</th>
                  <th className="py-1.5 px-1.5 text-right">Sup L/R (mm)</th>
                  <th className="py-1.5 px-1.5 text-center">Extra Top L</th>
                  <th className="py-1.5 px-1.5 text-center">Extra Top R</th>
                  <th className="py-1.5 px-1.5 text-center">Extra Bot Mid</th>
                  <th className="py-1.5 px-1.5 text-center">Link Sup/Mid (c/c)</th>
                  <th className="py-1.5 px-1" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {config.spans.map((sp, idx) => (
                  <tr key={sp.id} className="hover:bg-slate-50">
                    <td className="py-1 px-2 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-1 px-2">
                      <input
                        type="text"
                        value={sp.label}
                        onChange={(e) => updateSpan(sp.id, { label: e.target.value })}
                        className="w-24 px-1.5 py-0.5 font-mono font-semibold border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-1 px-1.5 text-right">
                      <input
                        type="number"
                        step={0.1}
                        min={0.5}
                        value={sp.lengthM}
                        onChange={(e) => updateSpan(sp.id, { lengthM: Math.max(0.5, parseFloat(e.target.value) || 0.5) })}
                        className="w-16 px-1 py-0.5 font-mono text-right border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-1 px-1.5">
                      <div className="flex items-center justify-end gap-1">
                        <input
                          type="number"
                          step={50}
                          min={150}
                          value={sp.leftSupportMm}
                          onChange={(e) => updateSpan(sp.id, { leftSupportMm: Math.max(150, parseInt(e.target.value, 10) || 300) })}
                          className="w-12 px-1 py-0.5 font-mono text-right border border-slate-300 rounded"
                          title="Left support column width (mm)"
                        />
                        <input
                          type="number"
                          step={50}
                          min={150}
                          value={sp.rightSupportMm}
                          onChange={(e) => updateSpan(sp.id, { rightSupportMm: Math.max(150, parseInt(e.target.value, 10) || 300) })}
                          className="w-12 px-1 py-0.5 font-mono text-right border border-slate-300 rounded"
                          title="Right support column width (mm)"
                        />
                      </div>
                    </td>
                    <td className="py-1 px-1.5">
                      <div className="flex items-center justify-center gap-0.5">
                        <input
                          type="number"
                          min={0}
                          max={8}
                          value={sp.extraTopLeftCount}
                          onChange={(e) => updateSpan(sp.id, { extraTopLeftCount: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          className="w-10 px-1 py-0.5 font-mono text-right border border-amber-300 rounded bg-amber-50/40"
                        />
                        <select
                          value={sp.extraTopLeftDiaMm}
                          onChange={(e) => updateSpan(sp.id, { extraTopLeftDiaMm: parseInt(e.target.value, 10) })}
                          className="px-0.5 py-0.5 font-mono border border-amber-300 rounded bg-white"
                        >
                          {REBAR_DIAS.map((d) => <option key={d} value={d}>Φ{d}</option>)}
                        </select>
                      </div>
                    </td>
                    <td className="py-1 px-1.5">
                      <div className="flex items-center justify-center gap-0.5">
                        <input
                          type="number"
                          min={0}
                          max={8}
                          value={sp.extraTopRightCount}
                          onChange={(e) => updateSpan(sp.id, { extraTopRightCount: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          className="w-10 px-1 py-0.5 font-mono text-right border border-amber-300 rounded bg-amber-50/40"
                        />
                        <select
                          value={sp.extraTopRightDiaMm}
                          onChange={(e) => updateSpan(sp.id, { extraTopRightDiaMm: parseInt(e.target.value, 10) })}
                          className="px-0.5 py-0.5 font-mono border border-amber-300 rounded bg-white"
                        >
                          {REBAR_DIAS.map((d) => <option key={d} value={d}>Φ{d}</option>)}
                        </select>
                      </div>
                    </td>
                    <td className="py-1 px-1.5">
                      <div className="flex items-center justify-center gap-0.5">
                        <input
                          type="number"
                          min={0}
                          max={8}
                          value={sp.extraBotMidCount}
                          onChange={(e) => updateSpan(sp.id, { extraBotMidCount: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          className="w-10 px-1 py-0.5 font-mono text-right border border-violet-300 rounded bg-violet-50/40"
                        />
                        <select
                          value={sp.extraBotMidDiaMm}
                          onChange={(e) => updateSpan(sp.id, { extraBotMidDiaMm: parseInt(e.target.value, 10) })}
                          className="px-0.5 py-0.5 font-mono border border-violet-300 rounded bg-white"
                        >
                          {REBAR_DIAS.map((d) => <option key={d} value={d}>Φ{d}</option>)}
                        </select>
                      </div>
                    </td>
                    <td className="py-1 px-1.5">
                      <div className="flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step={10}
                          min={75}
                          max={300}
                          value={sp.stirrupSupportSpacingMm}
                          onChange={(e) => updateSpan(sp.id, { stirrupSupportSpacingMm: Math.max(75, parseInt(e.target.value, 10) || 120) })}
                          className="w-12 px-1 py-0.5 font-mono text-right border border-slate-300 rounded"
                          title="Support zone L/4 stirrup c/c (mm)"
                        />
                        <input
                          type="number"
                          step={10}
                          min={75}
                          max={400}
                          value={sp.stirrupMidSpacingMm}
                          onChange={(e) => updateSpan(sp.id, { stirrupMidSpacingMm: Math.max(75, parseInt(e.target.value, 10) || 200) })}
                          className="w-12 px-1 py-0.5 font-mono text-right border border-slate-300 rounded"
                          title="Midspan L/2 stirrup c/c (mm)"
                        />
                      </div>
                    </td>
                    <td className="py-1 px-1 text-center">
                      <button
                        type="button"
                        onClick={() => removeSpan(sp.id)}
                        disabled={config.spans.length <= 1}
                        className="p-0.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        title="Remove span"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Continuous Grade Beam BBS Output */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">
                Continuous Grade Beam Bar Bending Schedule (BBS)
              </h3>
              <p className="text-[10px] text-slate-500 font-mono-tabular">
                {out.summaryText}
              </p>
            </div>
            <span className="text-xs font-mono-tabular font-bold text-slate-900">
              {out.totalWeightKg.toFixed(1)} kg
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-1.5 px-3">Bar Mark</th>
                  <th className="py-1.5 px-2">Role / Layer</th>
                  <th className="py-1.5 px-2 text-center">Dia</th>
                  <th className="py-1.5 px-2 text-center">SC</th>
                  <th className="py-1.5 px-2 text-right">Cut Len (m)</th>
                  <th className="py-1.5 px-2 text-right">No. Bars</th>
                  <th className="py-1.5 px-2 text-right">Total Len (m)</th>
                  <th className="py-1.5 px-3 text-right">Weight (kg)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {out.lines.map((ln) => (
                  <tr key={ln.barMark} className="hover:bg-slate-50">
                    <td className="py-1.5 px-3 font-mono-tabular font-semibold text-slate-900">{ln.barMark}</td>
                    <td className="py-1.5 px-2">
                      <div className="font-medium text-slate-800">{ln.roleLabel}</div>
                      <div className="text-[10px] text-slate-400 font-mono-tabular">{ln.shapeDiagramText}</div>
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono-tabular font-semibold text-blue-700">Φ{ln.diameterMm}</td>
                    <td className="py-1.5 px-2 text-center font-mono-tabular text-slate-600">{ln.shapeCode}</td>
                    <td className="py-1.5 px-2 text-right font-mono-tabular">{ln.shapeLengthM.toFixed(2)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-tabular">{ln.numBars}</td>
                    <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-700">{ln.totalLengthM.toFixed(1)}</td>
                    <td className="py-1.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">{ln.totalWeightKg.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
