import React, { useEffect, useState } from 'react';
import { Crosshair, FileSearch, Grid, Plus, Ruler, Trash2, X } from 'lucide-react';
import { GridAxisItem, PlanSheet, StructuralGridConfig } from '../types/takeoff';
import { createDefaultStructuralGrid, createUniformAxes, renumberGridAxes } from '../utils/gridSystem';

interface GridSetupModalProps {
  isOpen: boolean;
  sheet: PlanSheet | null;
  onClose: () => void;
  onApplyGrid: (grid: StructuralGridConfig) => void;
  onStartPickOrigin: (draftGrid: StructuralGridConfig) => void;
  onStartInteractiveXYGrid: () => void;
  onOpenPdfAxisModal?: () => void;
  onOpenAxisCalibration?: () => void;
}

export const GridSetupModal: React.FC<GridSetupModalProps> = ({
  isOpen,
  sheet,
  onClose,
  onApplyGrid,
  onStartPickOrigin,
  onStartInteractiveXYGrid,
  onOpenPdfAxisModal,
  onOpenAxisCalibration,
}) => {
  const [draft, setDraft] = useState<StructuralGridConfig | null>(null);
  const [dataMode, setDataMode] = useState<'spacing' | 'ordinate'>('spacing');
  const [quickXCount, setQuickXCount] = useState(4);
  const [quickXSpacing, setQuickXSpacing] = useState(4.5);
  const [quickYCount, setQuickYCount] = useState(4);
  const [quickYSpacing, setQuickYSpacing] = useState(4.0);
  const [xPrefix, setXPrefix] = useState('A');
  const [xStart, setXStart] = useState(1);
  const [yPrefix, setYPrefix] = useState('G');
  const [yStart, setYStart] = useState(1);

  useEffect(() => {
    if (!isOpen || !sheet) return;
    const base = sheet.structuralGrid
      ? JSON.parse(JSON.stringify(sheet.structuralGrid)) as StructuralGridConfig
      : createDefaultStructuralGrid(sheet);
    setDraft(base);
    setQuickXCount(base.xAxes.length);
    setQuickYCount(base.yAxes.length);
  }, [isOpen, sheet]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !sheet || !draft) return null;

  const computeOrdinates = (axes: GridAxisItem[]): number[] => {
    let acc = 0;
    return axes.map((a, idx) => {
      if (idx > 0) acc += Math.max(0.1, a.spacingFromPrevM);
      return Number(acc.toFixed(3));
    });
  };

  const xOrdinates = computeOrdinates(draft.xAxes);
  const yOrdinates = computeOrdinates(draft.yAxes);

  const handleAxisLabelChange = (axis: 'xAxes' | 'yAxes', index: number, label: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev[axis]];
      next[index] = { ...next[index], label };
      return { ...prev, [axis]: next };
    });
  };

  const handleAxisValueChange = (axis: 'xAxes' | 'yAxes', index: number, value: number) => {
    if (!Number.isFinite(value)) return;
    setDraft((prev) => {
      if (!prev) return prev;
      const list = [...prev[axis]];
      if (dataMode === 'spacing') {
        if (index === 0) return prev;
        list[index] = { ...list[index], spacingFromPrevM: Math.max(0.2, value) };
      } else {
        // Convert ordinate update into updated spacing from previous & next axis
        const ords = computeOrdinates(list);
        const oldOrd = ords[index];
        const prevOrd = index > 0 ? ords[index - 1] : 0;
        if (index === 0) return prev;
        const nextSpacing = Math.max(0.2, value - prevOrd);
        list[index] = { ...list[index], spacingFromPrevM: Number(nextSpacing.toFixed(3)) };
        if (index + 1 < list.length) {
          const nextOrd = ords[index + 1];
          const delta = nextOrd - value;
          if (delta >= 0.2) {
            list[index + 1] = {
              ...list[index + 1],
              spacingFromPrevM: Number(delta.toFixed(3)),
            };
          } else {
            // Shift remaining axes uniformly when ordinate pushes past next
            list[index + 1] = {
              ...list[index + 1],
              spacingFromPrevM: Math.max(0.2, list[index + 1].spacingFromPrevM),
            };
          }
        }
        void oldOrd;
      }
      return { ...prev, [axis]: list };
    });
  };

  const handleAddAxis = (axis: 'xAxes' | 'yAxes') => {
    setDraft((prev) => {
      if (!prev) return prev;
      const list = prev[axis];
      const last = list[list.length - 1];
      let nextLabel = '';
      if (axis === 'xAxes') {
        const code = last?.label?.charCodeAt(0) || 64;
        nextLabel = code >= 65 && code < 90 ? String.fromCharCode(code + 1) : `X${list.length + 1}`;
      } else {
        const num = parseInt(last?.label || '0', 10);
        nextLabel = Number.isFinite(num) ? String(num + 1) : String(list.length + 1);
      }
      return {
        ...prev,
        [axis]: [
          ...list,
          {
            id: `${axis}-${Date.now()}`,
            label: nextLabel,
            spacingFromPrevM: last?.spacingFromPrevM || 4.0,
          },
        ],
      };
    });
  };

  const handleRemoveAxis = (axis: 'xAxes' | 'yAxes', index: number) => {
    setDraft((prev) => {
      if (!prev || prev[axis].length <= 2) return prev;
      const next = prev[axis].filter((_, i) => i !== index);
      if (next.length > 0) {
        next[0] = { ...next[0], spacingFromPrevM: 0 };
      }
      return { ...prev, [axis]: next };
    });
  };

  const handleGenerateUniform = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        enabled: true,
        xAxes: createUniformAxes(quickXCount, quickXSpacing, 'alpha'),
        yAxes: createUniformAxes(quickYCount, quickYSpacing, 'numeric'),
      };
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Grid className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold tracking-tight">
              Structural Grid System & C/C Dimension Overlay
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Quick Uniform Bay Generator */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-semibold text-slate-800">Quick Bay Spacing Generator</span>
              <div className="flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-md">
                <span className="text-[11px] text-slate-500 px-1.5">Display Grid Data as:</span>
                <button
                  type="button"
                  onClick={() => setDataMode('spacing')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    dataMode === 'spacing'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  C/C Spacing (m)
                </button>
                <button
                  type="button"
                  onClick={() => setDataMode('ordinate')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    dataMode === 'ordinate'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ordinates (m)
                </button>
              </div>
            </div>

            <div className="flex items-end gap-2.5 flex-wrap">
              <label className="space-y-1">
                <span className="block text-[11px] text-slate-600">X Grid Lines</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={quickXCount}
                  onChange={(e) => setQuickXCount(Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-20 px-2 py-1 font-mono tabular-nums border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-slate-600">X C/C Spacing (m)</span>
                <input
                  type="number"
                  min={0.5}
                  step={0.1}
                  value={quickXSpacing}
                  onChange={(e) => setQuickXSpacing(Math.max(0.5, parseFloat(e.target.value) || 4))}
                  className="w-24 px-2 py-1 font-mono tabular-nums border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-slate-600">Y Grid Lines</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={quickYCount}
                  onChange={(e) => setQuickYCount(Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-20 px-2 py-1 font-mono tabular-nums border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-slate-600">Y C/C Spacing (m)</span>
                <input
                  type="number"
                  min={0.5}
                  step={0.1}
                  value={quickYSpacing}
                  onChange={(e) => setQuickYSpacing(Math.max(0.5, parseFloat(e.target.value) || 4))}
                  className="w-24 px-2 py-1 font-mono tabular-nums border border-slate-300 rounded bg-white"
                />
              </label>
              <button
                type="button"
                onClick={handleGenerateUniform}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-semibold whitespace-nowrap shrink-0"
              >
                Generate Grid
              </button>
            </div>
          </div>

          {/* X-Grid & Y-Grid ETABS Tables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* X Grid Data */}
            <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-slate-800">X Grid Data (Vertical Axes)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'xAxes', 'alpha', 'A', 1) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-white hover:bg-blue-50 border border-slate-300 rounded text-[10px] font-mono font-semibold text-slate-700"
                    title="Auto-label X axes A, B, C..."
                  >
                    A,B,C
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'xAxes', 'numeric', '', xStart) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-white hover:bg-blue-50 border border-slate-300 rounded text-[10px] font-mono font-semibold text-slate-700"
                    title="Auto-label X axes 1, 2, 3..."
                  >
                    1,2,3
                  </button>
                  <input
                    type="text"
                    value={xPrefix}
                    onChange={(e) => setXPrefix(e.target.value)}
                    placeholder="Pfx"
                    title="Custom prefix (e.g. A', X)"
                    className="w-9 px-1 py-0.5 text-[10px] font-mono border border-slate-300 rounded bg-white text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    value={xStart}
                    onChange={(e) => setXStart(parseInt(e.target.value, 10) || 1)}
                    title="Starting number"
                    className="w-10 px-1 py-0.5 text-[10px] font-mono border border-slate-300 rounded bg-white text-center"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'xAxes', 'prefix', xPrefix, xStart) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-semibold"
                    title="Apply prefix + starting number to X axes"
                  >
                    Set
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddAxis('xAxes')}
                    className="px-2 py-0.5 bg-white hover:bg-slate-50 border border-slate-300 rounded text-[11px] font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                <div className="grid grid-cols-12 px-3 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50">
                  <span className="col-span-3">Grid ID</span>
                  <span className="col-span-5 text-right">
                    {dataMode === 'spacing' ? 'C/C From Prev (m)' : 'X Ordinate (m)'}
                  </span>
                  <span className="col-span-3 text-right">
                    {dataMode === 'spacing' ? 'Ordinate' : 'C/C'}
                  </span>
                  <span className="col-span-1" />
                </div>
                {draft.xAxes.map((ax, idx) => (
                  <div key={ax.id} className="grid grid-cols-12 items-center gap-1.5 px-3 py-1.5">
                    <input
                      type="text"
                      value={ax.label}
                      onChange={(e) => handleAxisLabelChange('xAxes', idx, e.target.value)}
                      className="col-span-3 px-2 py-1 font-mono font-semibold text-center border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      step="0.05"
                      min={idx === 0 ? 0 : 0.2}
                      disabled={idx === 0}
                      value={dataMode === 'spacing' ? ax.spacingFromPrevM : xOrdinates[idx]}
                      onChange={(e) =>
                        handleAxisValueChange('xAxes', idx, parseFloat(e.target.value))
                      }
                      className="col-span-5 px-2 py-1 font-mono tabular-nums text-right border border-slate-300 rounded bg-white disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <span className="col-span-3 text-right font-mono tabular-nums text-slate-500">
                      {dataMode === 'spacing'
                        ? `${xOrdinates[idx].toFixed(2)}m`
                        : idx === 0
                        ? '—'
                        : `${ax.spacingFromPrevM.toFixed(2)}m`}
                    </span>
                    <button
                      type="button"
                      disabled={draft.xAxes.length <= 2}
                      onClick={() => handleRemoveAxis('xAxes', idx)}
                      className="col-span-1 p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Y Grid Data */}
            <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-slate-800">Y Grid Data (Horizontal Axes)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'yAxes', 'numeric', '', yStart) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-white hover:bg-blue-50 border border-slate-300 rounded text-[10px] font-mono font-semibold text-slate-700"
                    title="Auto-label Y axes 1, 2, 3..."
                  >
                    1,2,3
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'yAxes', 'alpha', 'A', 1) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-white hover:bg-blue-50 border border-slate-300 rounded text-[10px] font-mono font-semibold text-slate-700"
                    title="Auto-label Y axes A, B, C..."
                  >
                    A,B,C
                  </button>
                  <input
                    type="text"
                    value={yPrefix}
                    onChange={(e) => setYPrefix(e.target.value)}
                    placeholder="Pfx"
                    title="Custom prefix (e.g. G, Y)"
                    className="w-9 px-1 py-0.5 text-[10px] font-mono border border-slate-300 rounded bg-white text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    value={yStart}
                    onChange={(e) => setYStart(parseInt(e.target.value, 10) || 1)}
                    title="Starting number"
                    className="w-10 px-1 py-0.5 text-[10px] font-mono border border-slate-300 rounded bg-white text-center"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? renumberGridAxes(prev, 'yAxes', 'prefix', yPrefix, yStart) : prev
                      )
                    }
                    className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-semibold"
                    title="Apply prefix + starting number to Y axes"
                  >
                    Set
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddAxis('yAxes')}
                    className="px-2 py-0.5 bg-white hover:bg-slate-50 border border-slate-300 rounded text-[11px] font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                <div className="grid grid-cols-12 px-3 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50">
                  <span className="col-span-3">Grid ID</span>
                  <span className="col-span-5 text-right">
                    {dataMode === 'spacing' ? 'C/C From Prev (m)' : 'Y Ordinate (m)'}
                  </span>
                  <span className="col-span-3 text-right">
                    {dataMode === 'spacing' ? 'Ordinate' : 'C/C'}
                  </span>
                  <span className="col-span-1" />
                </div>
                {draft.yAxes.map((ax, idx) => (
                  <div key={ax.id} className="grid grid-cols-12 items-center gap-1.5 px-3 py-1.5">
                    <input
                      type="text"
                      value={ax.label}
                      onChange={(e) => handleAxisLabelChange('yAxes', idx, e.target.value)}
                      className="col-span-3 px-2 py-1 font-mono font-semibold text-center border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      step="0.05"
                      min={idx === 0 ? 0 : 0.2}
                      disabled={idx === 0}
                      value={dataMode === 'spacing' ? ax.spacingFromPrevM : yOrdinates[idx]}
                      onChange={(e) =>
                        handleAxisValueChange('yAxes', idx, parseFloat(e.target.value))
                      }
                      className="col-span-5 px-2 py-1 font-mono tabular-nums text-right border border-slate-300 rounded bg-white disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <span className="col-span-3 text-right font-mono tabular-nums text-slate-500">
                      {dataMode === 'spacing'
                        ? `${yOrdinates[idx].toFixed(2)}m`
                        : idx === 0
                        ? '—'
                        : `${ax.spacingFromPrevM.toFixed(2)}m`}
                    </span>
                    <button
                      type="button"
                      disabled={draft.yAxes.length <= 2}
                      onClick={() => handleRemoveAxis('yAxes', idx)}
                      className="col-span-1 p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Origin Alignment & C/C Overlay Options */}
          <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onStartInteractiveXYGrid()}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Assign First Grid (XY) & Draw on Plan</span>
                </button>
                {onOpenPdfAxisModal && (
                  <button
                    type="button"
                    onClick={() => onOpenPdfAxisModal()}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileSearch className="w-3.5 h-3.5" />
                    <span>From PDF Generate Axis</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPickOrigin({ ...draft, enabled: true })}
                  className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-md font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Align Existing Table Origin ({draft.xAxes[0]?.label || 'A'}-{draft.yAxes[0]?.label || '1'})</span>
                </button>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-600">Rotation (°):</span>
                  <input
                    type="number"
                    step="1"
                    min={-180}
                    max={180}
                    value={draft.rotationDeg}
                    onChange={(e) =>
                      setDraft((p) => (p ? { ...p, rotationDeg: parseFloat(e.target.value) || 0 } : p))
                    }
                    className="w-16 px-2 py-1 font-mono tabular-nums border border-slate-300 rounded bg-white text-right"
                  />
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.yInvert)}
                    onChange={(e) =>
                      setDraft((p) => (p ? { ...p, yInvert: e.target.checked } : p))
                    }
                    className="accent-blue-600"
                  />
                  <span className="font-medium text-slate-700">Y Upward (ETABS)</span>
                </label>
              </div>
            </div>

            <div className="flex items-center gap-4 flex-wrap pt-1 border-t border-slate-100">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, enabled: e.target.checked } : p))
                  }
                  className="accent-blue-600"
                />
                <span className="font-medium text-slate-700">Show Grid</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.showCcDimensions}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, showCcDimensions: e.target.checked } : p))
                  }
                  className="accent-blue-600"
                />
                <span className="font-medium text-slate-700">Show C/C Dimensions</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.snapToGrid}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, snapToGrid: e.target.checked } : p))
                  }
                  className="accent-blue-600"
                />
                <span className="font-medium text-slate-700">Snap to Grid</span>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              Total Span: {xOrdinates[xOrdinates.length - 1]?.toFixed(2) ?? '0.00'} m ×{' '}
              {yOrdinates[yOrdinates.length - 1]?.toFixed(2) ?? '0.00'} m
              {!sheet.pixelsPerMeter && ' · Using 72 px/m preview scale until calibrated'}
            </div>
            {onOpenAxisCalibration && (
              <button
                type="button"
                onClick={() => onOpenAxisCalibration()}
                className="px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Ruler className="w-3 h-3" />
                <span>Calibrate Scale (Axis-to-Axis)</span>
              </button>
            )}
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
              onClick={() => {
                onApplyGrid(draft);
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md whitespace-nowrap"
            >
              Apply Grid & C/C Overlay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
