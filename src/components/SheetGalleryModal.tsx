import React, { useMemo, useState } from 'react';
import { CheckCircle2, GitCompare, Grid, Layers, X } from 'lucide-react';
import { PlanSheet, TakeoffItem } from '../types/takeoff';

interface SheetGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  sheets: PlanSheet[];
  activeSheetId: string | null;
  items: TakeoffItem[];
  onSelectSheet: (sheetId: string) => void;
}

export const SheetGalleryModal: React.FC<SheetGalleryModalProps> = ({
  isOpen,
  onClose,
  sheets,
  activeSheetId,
  items,
  onSelectSheet,
}) => {
  const [tab, setTab] = useState<'gallery' | 'compare'>('gallery');
  const [baseId, setBaseId] = useState<string>('');
  const [overlayId, setOverlayId] = useState<string>('');
  const [blendOpacity, setBlendOpacity] = useState(50);
  const [compareMode, setCompareMode] = useState<'overlay' | 'side-by-side'>('overlay');

  const resolvedBase = useMemo(
    () => sheets.find((s) => s.id === baseId) || sheets[0] || null,
    [sheets, baseId]
  );
  const resolvedOverlay = useMemo(
    () =>
      sheets.find((s) => s.id === overlayId) ||
      sheets.find((s) => s.id !== resolvedBase?.id) ||
      sheets[0] ||
      null,
    [sheets, overlayId, resolvedBase]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[88vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Sheet Gallery &amp; Revision Compare
            </h2>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setTab('gallery')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5 transition-colors ${
                  tab === 'gallery'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>Gallery ({sheets.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('compare')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5 transition-colors ${
                  tab === 'compare'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>Revision Compare</span>
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md"
            aria-label="Close sheet gallery"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        {tab === 'gallery' ? (
          <div className="flex-1 overflow-y-auto p-5 bg-slate-50">
            {sheets.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                No drawing sheets uploaded yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {sheets.map((sheet) => {
                  const isActive = sheet.id === activeSheetId;
                  const count = items.filter((i) => i.sheetId === sheet.id).length;
                  return (
                    <button
                      key={sheet.id}
                      type="button"
                      onClick={() => {
                        onSelectSheet(sheet.id);
                        onClose();
                      }}
                      className={`text-left rounded-xl border bg-white overflow-hidden transition-all hover:shadow-md ${
                        isActive
                          ? 'border-blue-500 ring-2 ring-blue-500/20'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="aspect-[4/3] bg-slate-100 border-b border-slate-100 p-2 flex items-center justify-center">
                        <img
                          src={sheet.thumbnailUrl}
                          alt={sheet.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-mono-tabular font-semibold text-blue-700 truncate">
                            {sheet.sheetCode}
                          </span>
                          {sheet.pixelsPerMeter ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="text-[10px] text-amber-600 font-medium">Scale</span>
                          )}
                        </div>
                        <div className="text-xs font-medium text-slate-800 truncate">
                          {sheet.title}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular flex items-center gap-1.5">
                          <span>P.{sheet.pageNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{count} items</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col bg-slate-50">
            {sheets.length < 2 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-10 text-xs text-slate-500">
                <Layers className="w-8 h-8 text-slate-300 mb-2" />
                <p className="font-medium text-slate-700">Upload at least two sheets to compare revisions</p>
                <p className="text-slate-400 mt-1">
                  Overlay base and revised drawings to spot moved walls, doors, or structural grid shifts.
                </p>
              </div>
            ) : (
              <>
                <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-4 flex-wrap text-xs">
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-1.5 text-slate-600">
                      <span>Base</span>
                      <select
                        value={resolvedBase?.id || ''}
                        onChange={(e) => setBaseId(e.target.value)}
                        className="border border-slate-200 rounded-md px-2 py-1 text-xs bg-white text-slate-800"
                      >
                        {sheets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.sheetCode} — {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-600">
                      <span>Revision</span>
                      <select
                        value={resolvedOverlay?.id || ''}
                        onChange={(e) => setOverlayId(e.target.value)}
                        className="border border-slate-200 rounded-md px-2 py-1 text-xs bg-white text-slate-800"
                      >
                        {sheets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.sheetCode} — {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center bg-slate-100 p-0.5 rounded-md">
                      <button
                        type="button"
                        onClick={() => setCompareMode('overlay')}
                        className={`px-2 py-1 rounded text-[11px] font-medium ${
                          compareMode === 'overlay'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        Overlay
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareMode('side-by-side')}
                        className={`px-2 py-1 rounded text-[11px] font-medium ${
                          compareMode === 'side-by-side'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        Side-by-Side
                      </button>
                    </div>
                    {compareMode === 'overlay' && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span>Blend</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={blendOpacity}
                          onChange={(e) => setBlendOpacity(Number(e.target.value))}
                          className="w-24 accent-blue-600"
                        />
                        <span className="font-mono-tabular w-8 text-right">{blendOpacity}%</span>
                      </label>
                    )}
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center">
                  {compareMode === 'overlay' ? (
                    <div className="relative w-full h-full min-h-[420px] bg-white border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center">
                      {resolvedBase && (
                        <img
                          src={resolvedBase.imageDataUrl}
                          alt={resolvedBase.title}
                          referrerPolicy="no-referrer"
                          className="max-w-full max-h-[65vh] object-contain"
                        />
                      )}
                      {resolvedOverlay && (
                        <img
                          src={resolvedOverlay.imageDataUrl}
                          alt={resolvedOverlay.title}
                          referrerPolicy="no-referrer"
                          className="absolute max-w-full max-h-[65vh] object-contain mix-blend-multiply pointer-events-none"
                          style={{ opacity: blendOpacity / 100, filter: 'hue-rotate(180deg) saturate(1.8)' }}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full h-full">
                      {[
                        { label: 'Base', sheet: resolvedBase },
                        { label: 'Revision', sheet: resolvedOverlay },
                      ].map(({ label, sheet }) => (
                        <div
                          key={label}
                          className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
                        >
                          <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-medium text-slate-600 flex items-center justify-between">
                            <span>{label}</span>
                            <span className="font-mono-tabular text-blue-700">{sheet?.sheetCode}</span>
                          </div>
                          <div className="flex-1 min-h-[340px] p-3 flex items-center justify-center bg-slate-50/60">
                            {sheet && (
                              <img
                                src={sheet.imageDataUrl}
                                alt={sheet.title}
                                referrerPolicy="no-referrer"
                                className="max-w-full max-h-[58vh] object-contain"
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
