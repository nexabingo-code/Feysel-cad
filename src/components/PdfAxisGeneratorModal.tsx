import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Crosshair,
  FileSearch,
  Loader2,
  RefreshCw,
  ScanLine,
  Sliders,
  X,
} from 'lucide-react';
import { PlanSheet, Point, StructuralGridConfig } from '../types/takeoff';
import {
  buildGridConfigFromDetectedAxes,
  DetectedAxisLine,
  extractAxesFromPdfGeometry,
  extractAxesFromSheetImage,
  getCachedPdfPageGeometry,
  PdfAxisExtractionOptions,
  PdfAxisExtractionResult,
} from '../utils/pdfGridExtractor';

interface PdfAxisGeneratorModalProps {
  isOpen: boolean;
  sheet: PlanSheet | null;
  onClose: () => void;
  onApplyGrid: (sheetId: string, grid: StructuralGridConfig) => void;
  onCalibrateScale?: (
    sheetId: string,
    pixelsPerMeter: number,
    pts: [Point, Point],
    meters: number
  ) => void;
  onFallbackManualXY?: () => void;
}

export const PdfAxisGeneratorModal: React.FC<PdfAxisGeneratorModalProps> = ({
  isOpen,
  sheet,
  onClose,
  onApplyGrid,
  onCalibrateScale,
  onFallbackManualXY,
}) => {
  const [sensitivity, setSensitivity] = useState<'strict' | 'balanced' | 'sensitive'>('balanced');
  const [minSpanPct, setMinSpanPct] = useState<number>(35);
  const [minGapPx, setMinGapPx] = useState<number>(42);
  const [preferDashed, setPreferDashed] = useState<boolean>(true);
  const [swapXYLabels, setSwapXYLabels] = useState<boolean>(false);
  const [yUpward, setYUpward] = useState<boolean>(false);
  const [forceImageScan, setForceImageScan] = useState<boolean>(false);
  const [scanNonce, setScanNonce] = useState<number>(0);

  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfAxisExtractionResult | null>(null);

  // Scale calibration options (Axis-to-Axis pair or PDF dimension auto-estimate)
  const [calibrateFromAxisPair, setCalibrateFromAxisPair] = useState<boolean>(false);
  const [calAxisType, setCalAxisType] = useState<'xAxes' | 'yAxes'>('xAxes');
  const [calFromId, setCalFromId] = useState<string>('');
  const [calToId, setCalToId] = useState<string>('');
  const [axisSpanMetersInput, setAxisSpanMetersInput] = useState<string>('4.50');
  const [applySuggestedScale, setApplySuggestedScale] = useState<boolean>(false);

  const hasPdfVectorCache = Boolean(sheet && getCachedPdfPageGeometry(sheet.id));

  // Reset calibration choice cleanly when opening for a new sheet
  useEffect(() => {
    if (!isOpen || !sheet) return;
    setScanError(null);
    setForceImageScan(false);
    setCalibrateFromAxisPair(false);
    setApplySuggestedScale(!sheet.pixelsPerMeter);
  }, [isOpen, sheet?.id]);

  // Run deterministic PDF vector or raster image axis extraction
  useEffect(() => {
    if (!isOpen || !sheet) return;
    let cancelled = false;

    const options: PdfAxisExtractionOptions = {
      sensitivity,
      minSpanRatio: minSpanPct / 100,
      minGapPx,
      preferDashed,
      swapXYLabels,
      yUpward,
    };

    const cachedGeom = !forceImageScan ? getCachedPdfPageGeometry(sheet.id) : null;

    if (cachedGeom && cachedGeom.segments.length > 0) {
      setScanning(false);
      setScanError(null);
      const vectorRes = extractAxesFromPdfGeometry(cachedGeom, options);
      setResult(vectorRes);
      return;
    }

    setScanning(true);
    setScanError(null);

    extractAxesFromSheetImage(sheet.imageDataUrl, sheet.width, sheet.height, options)
      .then((imgRes) => {
        if (cancelled) return;
        setResult(imgRes);
        setScanning(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setScanning(false);
        setScanError(err instanceof Error ? err.message : 'Unable to scan drawing image for axes.');
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    sheet,
    sensitivity,
    minSpanPct,
    minGapPx,
    preferDashed,
    swapXYLabels,
    yUpward,
    forceImageScan,
    scanNonce,
  ]);

  const parsedAxisSpanM = useMemo(() => {
    const v = parseFloat(axisSpanMetersInput);
    return Number.isFinite(v) && v > 0.2 ? v : undefined;
  }, [axisSpanMetersInput]);

  const activeX = useMemo(() => (result?.xAxes || []).filter((a) => a.enabled), [result]);
  const activeY = useMemo(() => (result?.yAxes || []).filter((a) => a.enabled), [result]);

  const calPool = useMemo(() => {
    const raw = calAxisType === 'xAxes' ? activeX : activeY;
    return [...raw].sort((a, b) => (calAxisType === 'yAxes' && yUpward ? b.posPx - a.posPx : a.posPx - b.posPx));
  }, [calAxisType, activeX, activeY, yUpward]);

  // Keep selected From/To axis IDs valid as axes update
  useEffect(() => {
    if (calPool.length < 2) {
      if (calAxisType === 'xAxes' && activeY.length >= 2) {
        setCalAxisType('yAxes');
      } else if (calAxisType === 'yAxes' && activeX.length >= 2) {
        setCalAxisType('xAxes');
      }
      return;
    }
    const validFrom = calPool.some((a) => a.id === calFromId);
    const effectiveFromId = validFrom ? calFromId : calPool[0].id;
    if (!validFrom) setCalFromId(effectiveFromId);
    const validTo = calPool.some((a) => a.id === calToId && a.id !== effectiveFromId);
    if (!validTo) {
      const fallbackTo = calPool.find((a) => a.id !== effectiveFromId) || calPool[1];
      setCalToId(fallbackTo.id);
    }
  }, [calPool, calFromId, calToId, calAxisType, activeX.length, activeY.length]);

  const selectedCalSpanPx = useMemo(() => {
    const a0 = calPool.find((a) => a.id === calFromId);
    const a1 = calPool.find((a) => a.id === calToId);
    if (!a0 || !a1 || a0.id === a1.id) return null;
    return { a0, a1, px: Math.abs(a1.posPx - a0.posPx) };
  }, [calPool, calFromId, calToId]);

  const effectivePreviewPpm = useMemo(() => {
    if (!sheet) return 72;
    if (calibrateFromAxisPair && parsedAxisSpanM && selectedCalSpanPx && selectedCalSpanPx.px > 8) {
      return selectedCalSpanPx.px / parsedAxisSpanM;
    }
    if (applySuggestedScale && result?.suggestedPixelsPerMeter) {
      return result.suggestedPixelsPerMeter;
    }
    return sheet.pixelsPerMeter || result?.suggestedPixelsPerMeter || 72;
  }, [sheet, calibrateFromAxisPair, parsedAxisSpanM, selectedCalSpanPx, applySuggestedScale, result]);

  const toggleAxisEnabled = (axisType: 'xAxes' | 'yAxes', id: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [axisType]: prev[axisType].map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
      };
    });
  };

  const renameAxis = (axisType: 'xAxes' | 'yAxes', id: string, label: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [axisType]: prev[axisType].map((a) => (a.id === id ? { ...a, label } : a)),
      };
    });
  };

  const setAllAxisEnabled = (axisType: 'xAxes' | 'yAxes', enabled: boolean) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [axisType]: prev[axisType].map((a) => ({ ...a, enabled })),
      };
    });
  };

  const computeAxisPreviewSpacings = (
    axes: DetectedAxisLine[],
    isY: boolean
  ): Map<string, number> => {
    const map = new Map<string, number>();
    const enabledOnes = axes
      .filter((a) => a.enabled)
      .sort((a, b) => (isY && yUpward ? b.posPx - a.posPx : a.posPx - b.posPx));
    for (let i = 0; i < enabledOnes.length; i++) {
      if (i === 0) {
        map.set(enabledOnes[i].id, 0);
      } else {
        const distM = Math.abs(enabledOnes[i].posPx - enabledOnes[i - 1].posPx) / effectivePreviewPpm;
        map.set(enabledOnes[i].id, Number(distM.toFixed(2)));
      }
    }
    return map;
  };

  const xSpacings = useMemo(
    () => computeAxisPreviewSpacings(result?.xAxes || [], false),
    [result?.xAxes, effectivePreviewPpm]
  );
  const ySpacings = useMemo(
    () => computeAxisPreviewSpacings(result?.yAxes || [], true),
    [result?.yAxes, effectivePreviewPpm, yUpward]
  );

  const canApply = Boolean(result && (activeX.length >= 2 || activeY.length >= 2));

  const handleApplyAxes = () => {
    if (!sheet || !result || !canApply) return;
    const basePpm =
      applySuggestedScale && result.suggestedPixelsPerMeter
        ? result.suggestedPixelsPerMeter
        : sheet.pixelsPerMeter || result.suggestedPixelsPerMeter || 72;

    const usePairCal = Boolean(
      calibrateFromAxisPair && parsedAxisSpanM && selectedCalSpanPx && selectedCalSpanPx.px > 8
    );

    const built = buildGridConfigFromDetectedAxes(result, basePpm, {
      yUpward,
      axisCalibration: usePairCal
        ? {
            axisType: calAxisType,
            fromId: selectedCalSpanPx!.a0.id,
            toId: selectedCalSpanPx!.a1.id,
            distanceM: parsedAxisSpanM!,
          }
        : undefined,
    });
    if (!built) return;

    if (onCalibrateScale) {
      if (usePairCal && selectedCalSpanPx) {
        const pt1 =
          calAxisType === 'xAxes'
            ? { x: selectedCalSpanPx.a0.posPx, y: built.grid.originY }
            : { x: built.grid.originX, y: selectedCalSpanPx.a0.posPx };
        const pt2 =
          calAxisType === 'xAxes'
            ? { x: selectedCalSpanPx.a1.posPx, y: built.grid.originY }
            : { x: built.grid.originX, y: selectedCalSpanPx.a1.posPx };
        onCalibrateScale(sheet.id, built.computedPixelsPerMeter, [pt1, pt2], parsedAxisSpanM!);
      } else if (applySuggestedScale && result.suggestedPixelsPerMeter) {
        const ox = built.grid.originX;
        const oy = built.grid.originY;
        onCalibrateScale(
          sheet.id,
          result.suggestedPixelsPerMeter,
          [
            { x: ox, y: oy },
            { x: ox + result.suggestedPixelsPerMeter, y: oy },
          ],
          1.0
        );
      }
    }

    onApplyGrid(sheet.id, built.grid);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !sheet) return null;

  const minSheetDim = Math.min(sheet.width, sheet.height);
  const bubbleR = Math.max(10, Math.round(minSheetDim * 0.015));
  const labelFontSize = Math.max(9, Math.round(bubbleR * 0.85));
  const strokeW = Math.max(1.5, Math.round(minSheetDim * 0.0022));
  const hitW = Math.max(14, Math.round(minSheetDim * 0.018));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSearch className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight truncate">
                From PDF Generate Axis — Structural Grid Extractor
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {sheet.sheetCode ? `${sheet.sheetCode} — ` : ''}
                {sheet.title || sheet.fileName} · Click any detected line or bubble in the preview to toggle it on/off
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {result && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                  result.method === 'pdf-vector'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                }`}
              >
                {result.method === 'pdf-vector' ? 'PDF Vector + Text' : 'Image Line Scan'}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white rounded"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Live SVG Plan Overlay Preview */}
          <div className="lg:col-span-7 bg-slate-950 flex flex-col min-h-[300px] border-b lg:border-b-0 lg:border-r border-slate-200 relative overflow-hidden">
            <div className="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-300 shrink-0">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                  <span>X Axes ({activeX.length})</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                  <span>Y Axes ({activeY.length})</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {hasPdfVectorCache && (
                  <button
                    type="button"
                    onClick={() => setForceImageScan((v) => !v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      forceImageScan
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {forceImageScan ? 'Using Image Scan' : 'Force Image Scan'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScanNonce((n) => n + 1)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
                  <span>Re-Scan Drawing</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 p-3 flex items-center justify-center relative overflow-hidden">
              {scanning && (
                <div className="absolute inset-0 z-10 bg-slate-950/70 flex flex-col items-center justify-center gap-2 text-slate-200 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
                  <span>Scanning plan geometry for structural gridlines...</span>
                </div>
              )}

              {scanError && (
                <div className="text-xs text-rose-400 bg-rose-950/60 border border-rose-800 rounded-lg px-3 py-2">
                  {scanError}
                </div>
              )}

              <svg
                viewBox={`0 0 ${sheet.width} ${sheet.height}`}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-full max-h-[58vh] select-none bg-white rounded shadow-inner"
              >
                <image
                  href={sheet.imageDataUrl}
                  x={0}
                  y={0}
                  width={sheet.width}
                  height={sheet.height}
                  opacity={0.78}
                />

                {/* Detected X Axes (Vertical) */}
                {(result?.xAxes || []).map((ax) => {
                  const y1 = Math.max(bubbleR * 2, (result?.boundsMinY ?? sheet.height * 0.1) - bubbleR * 1.6);
                  const y2 = Math.min(
                    sheet.height - bubbleR * 2,
                    (result?.boundsMaxY ?? sheet.height * 0.9) + bubbleR * 1.6
                  );
                  const strokeCol = ax.enabled ? '#0284C7' : '#94A3B8';
                  const bubbleFill = ax.enabled ? '#0284C7' : '#E2E8F0';
                  const bubbleText = ax.enabled ? '#FFFFFF' : '#64748B';
                  return (
                    <g
                      key={ax.id}
                      className="cursor-pointer"
                      onClick={() => toggleAxisEnabled('xAxes', ax.id)}
                    >
                      <line
                        x1={ax.posPx}
                        y1={y1}
                        x2={ax.posPx}
                        y2={y2}
                        stroke="transparent"
                        strokeWidth={hitW}
                      />
                      <line
                        x1={ax.posPx}
                        y1={y1}
                        x2={ax.posPx}
                        y2={y2}
                        stroke={strokeCol}
                        strokeWidth={ax.enabled ? strokeW * 1.2 : strokeW * 0.8}
                        strokeDasharray={`${strokeW * 7} ${strokeW * 3}`}
                        strokeOpacity={ax.enabled ? 0.95 : 0.4}
                      />
                      {[y1, y2].map((by, bi) => (
                        <g key={bi} transform={`translate(${ax.posPx}, ${by})`}>
                          <circle
                            cx={0}
                            cy={0}
                            r={bubbleR}
                            fill={bubbleFill}
                            stroke="#FFFFFF"
                            strokeWidth={strokeW * 0.9}
                            opacity={ax.enabled ? 1 : 0.65}
                          />
                          <text
                            x={0}
                            y={labelFontSize * 0.36}
                            textAnchor="middle"
                            fill={bubbleText}
                            fontSize={labelFontSize}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {ax.label}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })}

                {/* Detected Y Axes (Horizontal) */}
                {(result?.yAxes || []).map((ay) => {
                  const x1 = Math.max(bubbleR * 2, (result?.boundsMinX ?? sheet.width * 0.1) - bubbleR * 1.6);
                  const x2 = Math.min(
                    sheet.width - bubbleR * 2,
                    (result?.boundsMaxX ?? sheet.width * 0.9) + bubbleR * 1.6
                  );
                  const strokeCol = ay.enabled ? '#059669' : '#94A3B8';
                  const bubbleFill = ay.enabled ? '#059669' : '#E2E8F0';
                  const bubbleText = ay.enabled ? '#FFFFFF' : '#64748B';
                  return (
                    <g
                      key={ay.id}
                      className="cursor-pointer"
                      onClick={() => toggleAxisEnabled('yAxes', ay.id)}
                    >
                      <line
                        x1={x1}
                        y1={ay.posPx}
                        x2={x2}
                        y2={ay.posPx}
                        stroke="transparent"
                        strokeWidth={hitW}
                      />
                      <line
                        x1={x1}
                        y1={ay.posPx}
                        x2={x2}
                        y2={ay.posPx}
                        stroke={strokeCol}
                        strokeWidth={ay.enabled ? strokeW * 1.2 : strokeW * 0.8}
                        strokeDasharray={`${strokeW * 7} ${strokeW * 3}`}
                        strokeOpacity={ay.enabled ? 0.95 : 0.4}
                      />
                      {[x1, x2].map((bx, bi) => (
                        <g key={bi} transform={`translate(${bx}, ${ay.posPx})`}>
                          <circle
                            cx={0}
                            cy={0}
                            r={bubbleR}
                            fill={bubbleFill}
                            stroke="#FFFFFF"
                            strokeWidth={strokeW * 0.9}
                            opacity={ay.enabled ? 1 : 0.65}
                          />
                          <text
                            x={0}
                            y={labelFontSize * 0.36}
                            textAnchor="middle"
                            fill={bubbleText}
                            fontSize={labelFontSize}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {ay.label}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })}
              </svg>
            </div>

            {result && (
              <div className="px-3 py-1.5 bg-slate-900 border-t border-slate-800 text-[11px] text-slate-300 flex items-center justify-between gap-2 shrink-0">
                <span className="truncate">{result.confidenceLabel}</span>
                <span className="font-mono tabular-nums text-sky-300 shrink-0">
                  Scale: {effectivePreviewPpm.toFixed(1)} px/m
                </span>
              </div>
            )}
          </div>

          {/* Right: Detection Controls, Scale Helper & Axis Lists */}
          <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto p-4 space-y-3.5 text-xs bg-white">
            {/* Sensitivity & Filter Tuning */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-blue-600" />
                  <span>Detection Sensitivity</span>
                </span>
                <div className="flex items-center bg-white border border-slate-200 rounded-md p-0.5">
                  {(['strict', 'balanced', 'sensitive'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSensitivity(lvl)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize transition-colors whitespace-nowrap ${
                        sensitivity === lvl
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Min Line Span</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {minSpanPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={75}
                    step={5}
                    value={minSpanPct}
                    onChange={(e) => setMinSpanPct(parseInt(e.target.value, 10))}
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Min Axis Gap</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {minGapPx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={120}
                    step={5}
                    value={minGapPx}
                    onChange={(e) => setMinGapPx(parseInt(e.target.value, 10))}
                    className="w-full accent-blue-600"
                  />
                </label>
              </div>

              <div className="flex items-center flex-wrap gap-x-4 gap-y-1.5 pt-1 border-t border-slate-200/70">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferDashed}
                    onChange={(e) => setPreferDashed(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span className="text-[11px] text-slate-700">Prefer Dashed Centerlines</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={swapXYLabels}
                    onChange={(e) => setSwapXYLabels(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span className="text-[11px] text-slate-700">Swap X/Y (1,2,3 vs A,B,C)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={yUpward}
                    onChange={(e) => setYUpward(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span className="text-[11px] text-slate-700">Y Upward (ETABS)</span>
                </label>
              </div>
            </div>

            {/* Scale Calibration from Axis-to-Axis Measurement or PDF Dimensions */}
            <div className="bg-sky-50/70 border border-sky-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sky-950 flex items-center gap-1.5">
                  <ScanLine className="w-3.5 h-3.5 text-sky-600" />
                  <span>PDF Scale Calibration (Axis-to-Axis)</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-sky-800">
                  {sheet.pixelsPerMeter
                    ? `Sheet: ${sheet.pixelsPerMeter.toFixed(1)} px/m`
                    : 'Sheet uncalibrated'}
                </span>
              </div>

              {result?.suggestedPixelsPerMeter && (
                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-sky-900">
                  <input
                    type="checkbox"
                    checked={applySuggestedScale && !calibrateFromAxisPair}
                    onChange={(e) => {
                      setApplySuggestedScale(e.target.checked);
                      if (e.target.checked) setCalibrateFromAxisPair(false);
                    }}
                    className="accent-sky-600"
                  />
                  <span>
                    Use detected PDF dimension scale (
                    <strong className="font-mono tabular-nums">
                      {result.suggestedPixelsPerMeter.toFixed(1)} px/m
                    </strong>
                    )
                  </span>
                </label>
              )}

              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-800 font-medium">
                  <input
                    type="checkbox"
                    checked={calibrateFromAxisPair}
                    onChange={(e) => setCalibrateFromAxisPair(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Calibrate from Axis-to-Axis measurement:</span>
                </label>

                {calibrateFromAxisPair && (
                  <div className="grid grid-cols-12 gap-1.5 items-center bg-white border border-sky-200 rounded-md p-2">
                    <select
                      value={calAxisType}
                      onChange={(e) => setCalAxisType(e.target.value as 'xAxes' | 'yAxes')}
                      className="col-span-3 px-1.5 py-1 text-[11px] font-medium border border-slate-300 rounded bg-white"
                    >
                      <option value="xAxes" disabled={activeX.length < 2}>
                        X Axes
                      </option>
                      <option value="yAxes" disabled={activeY.length < 2}>
                        Y Axes
                      </option>
                    </select>
                    <select
                      value={calFromId}
                      onChange={(e) => setCalFromId(e.target.value)}
                      className="col-span-3 px-1.5 py-1 text-[11px] font-mono font-bold border border-slate-300 rounded bg-white"
                    >
                      {calPool.map((ax) => (
                        <option key={ax.id} value={ax.id} disabled={ax.id === calToId}>
                          {ax.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={calToId}
                      onChange={(e) => setCalToId(e.target.value)}
                      className="col-span-3 px-1.5 py-1 text-[11px] font-mono font-bold border border-slate-300 rounded bg-white"
                    >
                      {calPool.map((ax) => (
                        <option key={ax.id} value={ax.id} disabled={ax.id === calFromId}>
                          {ax.label}
                        </option>
                      ))}
                    </select>
                    <div className="col-span-3 flex items-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        min={0.2}
                        value={axisSpanMetersInput}
                        onChange={(e) => setAxisSpanMetersInput(e.target.value)}
                        className="w-full px-1.5 py-1 text-right font-mono tabular-nums text-[11px] border border-slate-300 rounded bg-white"
                      />
                      <span className="text-[10px] text-slate-500">m</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Detected X & Y Axis Tables */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-h-[180px]">
              {/* X Axes */}
              <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                <div className="px-2.5 py-1.5 bg-sky-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-semibold text-sky-900 text-[11px]">
                    X Axes ({activeX.length})
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setAllAxisEnabled('xAxes', true)}
                      className="text-sky-700 hover:underline"
                    >
                      All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setAllAxisEnabled('xAxes', false)}
                      className="text-slate-500 hover:underline"
                    >
                      None
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {(result?.xAxes || []).length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-400 text-center">
                      No X lines found. Try lowering Min Line Span or choosing Sensitive.
                    </div>
                  ) : (
                    (result?.xAxes || []).map((ax) => {
                      const sp = xSpacings.get(ax.id);
                      return (
                        <div
                          key={ax.id}
                          className={`px-2 py-1.5 flex items-center gap-1.5 ${
                            ax.enabled ? 'bg-white' : 'bg-slate-50 opacity-55'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={ax.enabled}
                            onChange={() => toggleAxisEnabled('xAxes', ax.id)}
                            className="accent-sky-600 shrink-0"
                          />
                          <input
                            type="text"
                            value={ax.label}
                            onChange={(e) => renameAxis('xAxes', ax.id, e.target.value)}
                            className="w-11 px-1 py-0.5 text-center font-mono font-bold border border-slate-300 rounded text-[11px]"
                          />
                          <div className="flex-1 min-w-0 flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums text-slate-600">
                            {ax.matchedBubble && (
                              <span className="px-1 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[9px] font-sans font-semibold">
                                PDF
                              </span>
                            )}
                            {ax.isDashed && (
                              <span className="px-1 py-0.2 bg-sky-100 text-sky-800 rounded text-[9px] font-sans font-semibold">
                                Dash
                              </span>
                            )}
                            <span>{ax.enabled && sp && sp > 0 ? `+${sp.toFixed(2)}m` : 'Origin'}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Y Axes */}
              <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                <div className="px-2.5 py-1.5 bg-emerald-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-semibold text-emerald-900 text-[11px]">
                    Y Axes ({activeY.length})
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setAllAxisEnabled('yAxes', true)}
                      className="text-emerald-700 hover:underline"
                    >
                      All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setAllAxisEnabled('yAxes', false)}
                      className="text-slate-500 hover:underline"
                    >
                      None
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {(result?.yAxes || []).length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-400 text-center">
                      No Y lines found. Try lowering Min Line Span or choosing Sensitive.
                    </div>
                  ) : (
                    (result?.yAxes || []).map((ay) => {
                      const sp = ySpacings.get(ay.id);
                      return (
                        <div
                          key={ay.id}
                          className={`px-2 py-1.5 flex items-center gap-1.5 ${
                            ay.enabled ? 'bg-white' : 'bg-slate-50 opacity-55'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={ay.enabled}
                            onChange={() => toggleAxisEnabled('yAxes', ay.id)}
                            className="accent-emerald-600 shrink-0"
                          />
                          <input
                            type="text"
                            value={ay.label}
                            onChange={(e) => renameAxis('yAxes', ay.id, e.target.value)}
                            className="w-11 px-1 py-0.5 text-center font-mono font-bold border border-slate-300 rounded text-[11px]"
                          />
                          <div className="flex-1 min-w-0 flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums text-slate-600">
                            {ay.matchedBubble && (
                              <span className="px-1 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[9px] font-sans font-semibold">
                                PDF
                              </span>
                            )}
                            {ay.isDashed && (
                              <span className="px-1 py-0.2 bg-sky-100 text-sky-800 rounded text-[9px] font-sans font-semibold">
                                Dash
                              </span>
                            )}
                            <span>{ay.enabled && sp && sp > 0 ? `+${sp.toFixed(2)}m` : 'Origin'}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2">
            {onFallbackManualXY && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFallbackManualXY();
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 border border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-3.5 h-3.5 text-blue-600" />
                <span>Manual XY Click Instead</span>
              </button>
            )}
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Need at least 2 axes in X or Y to build grid.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canApply || scanning}
              onClick={handleApplyAxes}
              className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Apply Axes to Plan ({activeX.length}×{activeY.length})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
