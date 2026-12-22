import React, { useEffect, useMemo, useState } from 'react';
import { Check, Crosshair, FileSearch, Grid, Ruler, X } from 'lucide-react';
import { PlanSheet, Point } from '../types/takeoff';
import { computeAxisPairSpanPx } from '../utils/gridSystem';

interface AxisCalibrationModalProps {
  isOpen: boolean;
  sheet: PlanSheet | null;
  onClose: () => void;
  onCalibrateScale: (
    sheetId: string,
    pixelsPerMeter: number,
    pts: [Point, Point],
    meters: number
  ) => void;
  onSwitchToTwoPointPick: () => void;
  onOpenPdfAxisModal?: () => void;
  onStartDrawXYGrid?: () => void;
}

export const AxisCalibrationModal: React.FC<AxisCalibrationModalProps> = ({
  isOpen,
  sheet,
  onClose,
  onCalibrateScale,
  onSwitchToTwoPointPick,
  onOpenPdfAxisModal,
  onStartDrawXYGrid,
}) => {
  const grid = sheet?.structuralGrid || null;
  const hasX = Boolean(grid && grid.xAxes.length >= 2);
  const hasY = Boolean(grid && grid.yAxes.length >= 2);
  const hasGrid = hasX || hasY;

  const [axisType, setAxisType] = useState<'xAxes' | 'yAxes'>('xAxes');
  const [fromIdx, setFromIdx] = useState<number>(0);
  const [toIdx, setToIdx] = useState<number>(1);
  const [distanceInput, setDistanceInput] = useState<string>('4.50');

  useEffect(() => {
    if (!isOpen || !sheet) return;
    const g = sheet.structuralGrid;
    const nextType: 'xAxes' | 'yAxes' =
      g && g.xAxes.length >= 2 ? 'xAxes' : g && g.yAxes.length >= 2 ? 'yAxes' : 'xAxes';
    setAxisType(nextType);
    setFromIdx(0);
    setToIdx(1);
    if (g) {
      const span = computeAxisPairSpanPx(g, sheet.pixelsPerMeter, nextType, 0, 1);
      if (span && span.currentMeters > 0) {
        setDistanceInput(span.currentMeters.toFixed(2));
      } else {
        setDistanceInput('4.50');
      }
    }
  }, [isOpen, sheet?.id]);

  const axesList = useMemo(() => {
    if (!grid) return [];
    return axisType === 'xAxes' ? grid.xAxes : grid.yAxes;
  }, [grid, axisType]);

  // Keep indices valid when switching between X and Y axes
  useEffect(() => {
    if (axesList.length < 2) return;
    if (fromIdx >= axesList.length) setFromIdx(0);
    if (toIdx >= axesList.length || toIdx === fromIdx) {
      setToIdx(fromIdx === 0 ? 1 : 0);
    }
  }, [axesList.length, fromIdx, toIdx]);

  const span = useMemo(() => {
    if (!grid || !sheet || axesList.length < 2) return null;
    if (fromIdx === toIdx) return null;
    return computeAxisPairSpanPx(grid, sheet.pixelsPerMeter, axisType, fromIdx, toIdx);
  }, [grid, sheet, axesList.length, axisType, fromIdx, toIdx]);

  const parsedMeters = parseFloat(distanceInput);
  const validMeters = Number.isFinite(parsedMeters) && parsedMeters > 0.05;
  const computedPpm =
    span && span.pixelDist > 2 && validMeters
      ? Number((span.pixelDist / parsedMeters).toFixed(3))
      : null;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !sheet) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!span || !computedPpm || !validMeters) return;
    onCalibrateScale(sheet.id, computedPpm, [span.p1, span.p2], parsedMeters);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ruler className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold tracking-tight">
              Calibrate PDF Scale by Axis-to-Axis Measurement
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!hasGrid ? (
          <div className="p-5 space-y-4 text-xs">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-amber-900 leading-relaxed">
              No structural grid axes exist on this sheet yet. Generate axes from your PDF or
              assign your first XY grid so you can calibrate directly using any Axis-to-Axis
              dimension, or pick two axis points manually on the drawing.
            </div>

            <div className="grid grid-cols-1 gap-2">
              {onOpenPdfAxisModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPdfAxisModal();
                  }}
                  className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <FileSearch className="w-4 h-4" />
                  <span>From PDF Generate Axis (Auto-Detect Grid)</span>
                </button>
              )}
              {onStartDrawXYGrid && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartDrawXYGrid();
                  }}
                  className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Crosshair className="w-4 h-4" />
                  <span>Assign First Grid (XY) on Plan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToTwoPointPick();
                }}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Ruler className="w-4 h-4 text-slate-600" />
                <span>Pick 2 Axis Points Manually on Drawing</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            {/* Direction Switcher */}
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Select Grid Direction</span>
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                <button
                  type="button"
                  disabled={!hasX}
                  onClick={() => {
                    setAxisType('xAxes');
                    setFromIdx(0);
                    setToIdx(1);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                    axisType === 'xAxes'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  X Axes (A, B, C...)
                </button>
                <button
                  type="button"
                  disabled={!hasY}
                  onClick={() => {
                    setAxisType('yAxes');
                    setFromIdx(0);
                    setToIdx(1);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                    axisType === 'yAxes'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Y Axes (1, 2, 3...)
                </button>
              </div>
            </div>

            {/* Quick Bay / Overall Span Buttons */}
            {axesList.length >= 2 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-slate-500 block">
                  Quick Axis Span Selection:
                </span>
                <div className="flex items-center flex-wrap gap-1.5">
                  {axesList.slice(0, -1).map((ax, i) => {
                    const next = axesList[i + 1];
                    const active =
                      Math.min(fromIdx, toIdx) === i && Math.max(fromIdx, toIdx) === i + 1;
                    return (
                      <button
                        key={ax.id}
                        type="button"
                        onClick={() => {
                          setFromIdx(i);
                          setToIdx(i + 1);
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {ax.label}–{next.label}
                      </button>
                    );
                  })}
                  {axesList.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromIdx(0);
                        setToIdx(axesList.length - 1);
                      }}
                      className={`px-2 py-1 rounded-md border text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                        Math.min(fromIdx, toIdx) === 0 &&
                        Math.max(fromIdx, toIdx) === axesList.length - 1
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {axesList[0].label}–{axesList[axesList.length - 1].label} (Total)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* From Axis -> To Axis Selectors */}
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">From Axis</span>
                <select
                  value={fromIdx}
                  onChange={(e) => setFromIdx(parseInt(e.target.value, 10))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono font-semibold bg-white text-slate-900"
                >
                  {axesList.map((ax, i) => (
                    <option key={ax.id} value={i} disabled={i === toIdx}>
                      Axis {ax.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">To Axis</span>
                <select
                  value={toIdx}
                  onChange={(e) => setToIdx(parseInt(e.target.value, 10))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono font-semibold bg-white text-slate-900"
                >
                  {axesList.map((ax, i) => (
                    <option key={ax.id} value={i} disabled={i === fromIdx}>
                      Axis {ax.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Measured Value Input */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  Measured Span:{' '}
                  <strong className="font-mono text-slate-900">
                    {span ? `${span.fromLabel} ↔ ${span.toLabel}` : '—'}
                  </strong>
                </span>
                <span className="font-mono tabular-nums text-slate-700">
                  {span ? `${span.pixelDist.toFixed(1)} px on PDF` : 'Select two distinct axes'}
                </span>
              </div>

              <label className="block space-y-1">
                <span className="block text-xs font-semibold text-slate-800">
                  Actual Axis-to-Axis Distance (meters)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  autoFocus
                  value={distanceInput}
                  onChange={(e) => setDistanceInput(e.target.value)}
                  placeholder="e.g. 4.50 or 14.20"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md bg-white focus:border-blue-500 outline-none"
                />
              </label>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px]">
                <span className="text-slate-500">
                  Current Scale:{' '}
                  <span className="font-mono tabular-nums text-slate-700">
                    {sheet.pixelsPerMeter ? `${sheet.pixelsPerMeter.toFixed(2)} px/m` : 'Uncalibrated'}
                  </span>
                </span>
                <span className="font-semibold text-emerald-700 font-mono tabular-nums">
                  New Scale: {computedPpm ? `${computedPpm.toFixed(2)} px/m` : '—'}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-[11px] text-sky-900">
              <Grid className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
              <span>
                All existing structural grid lines remain anchored to their exact positions on the
                PDF drawing, and all C/C bay spacings update automatically to match this scale.
              </span>
            </div>

            {/* Footer */}
            <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToTwoPointPick();
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-3.5 h-3.5 text-slate-600" />
                <span>Pick 2 Points Instead</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!computedPpm}
                  className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Axis Scale</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
