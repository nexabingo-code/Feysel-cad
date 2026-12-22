import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  FileCode2,
  Layers,
  Ruler,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COMPONENT_PRESETS,
  PlanSheet,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  buildCadLayerSummaries,
  buildTakeoffItemsFromCadSelection,
  CadDrawingData,
  CadLayerEstimateMapping,
  CadLayerSummary,
  getCachedCadDrawing,
} from '../utils/cadLoader';

interface CadEstimatorModalProps {
  isOpen: boolean;
  sheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  existingItems: TakeoffItem[];
  onClose: () => void;
  onAddMultipleItems: (itemsData: Array<Omit<TakeoffItem, 'id'>>) => void;
  onOpenPdfAxisModal?: () => void;
}

const STRUCTURAL_DEFAULT_SET = new Set<StructuralComponentType>([
  'grade-beam',
  'intermediate-beam',
  'top-tie-beam',
  'beam',
  'column',
  'footing',
  'slab',
  'hcb-wall',
  'truss',
  'roofing',
  'door',
  'window',
]);

export const CadEstimatorModal: React.FC<CadEstimatorModalProps> = ({
  isOpen,
  sheet,
  classifications,
  existingItems,
  onClose,
  onAddMultipleItems,
  onOpenPdfAxisModal,
}) => {
  const cadData: CadDrawingData | null = useMemo(
    () => (isOpen && sheet ? getCachedCadDrawing(sheet.id) : null),
    [isOpen, sheet?.id]
  );

  const layerSummaries: CadLayerSummary[] = useMemo(() => {
    if (!cadData || !sheet) return [];
    return buildCadLayerSummaries(cadData, sheet.pixelsPerMeter);
  }, [cadData, sheet]);

  const [mappings, setMappings] = useState<CadLayerEstimateMapping[]>([]);

  // Initialize per-layer suggested mappings whenever CAD sheet changes
  useEffect(() => {
    if (!isOpen || layerSummaries.length === 0) {
      setMappings([]);
      return;
    }
    setMappings(
      layerSummaries.map((ls) => ({
        layer: ls.layer,
        enabled: !/DIM|TEXT|ANNO|HATCH|DEFPOINTS|BORDER|TITLE|AXIS|GRID|FURN/i.test(ls.layer),
        componentType: ls.suggestedComponent,
        importMode: 'auto',
      }))
    );
  }, [isOpen, layerSummaries]);

  const mappingByLayer = useMemo(
    () => new Map(mappings.map((m) => [m.layer, m])),
    [mappings]
  );

  const previewItems = useMemo(() => {
    if (!sheet || !cadData) return [];
    return buildTakeoffItemsFromCadSelection(
      sheet,
      cadData,
      mappings,
      existingItems,
      classifications
    );
  }, [sheet, cadData, mappings, existingItems, classifications]);

  const toggleLayer = (layer: string) => {
    setMappings((prev) =>
      prev.map((m) => (m.layer === layer ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const updateLayerComponent = (layer: string, componentType: StructuralComponentType) => {
    setMappings((prev) =>
      prev.map((m) => (m.layer === layer ? { ...m, componentType, enabled: true } : m))
    );
  };

  const updateLayerImportMode = (
    layer: string,
    importMode: 'auto' | 'linear' | 'polygon' | 'count'
  ) => {
    setMappings((prev) =>
      prev.map((m) => (m.layer === layer ? { ...m, importMode } : m))
    );
  };

  const selectPresetFilter = (mode: 'all' | 'none' | 'structural') => {
    setMappings((prev) =>
      prev.map((m) => {
        if (mode === 'all') return { ...m, enabled: true };
        if (mode === 'none') return { ...m, enabled: false };
        const isNoise = /DIM|TEXT|ANNO|HATCH|DEFPOINTS|BORDER|TITLE|AXIS|GRID|FURN/i.test(m.layer);
        return {
          ...m,
          enabled: !isNoise && STRUCTURAL_DEFAULT_SET.has(m.componentType),
        };
      })
    );
  };

  const handleApplyEstimation = () => {
    if (previewItems.length === 0) return;
    onAddMultipleItems(previewItems);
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

  const activeLayerCount = mappings.filter((m) => m.enabled).length;
  const strokeW = Math.max(1.6, Math.round(Math.min(sheet.width, sheet.height) * 0.0022));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-4 h-4 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight truncate">
                CAD Layer Estimator (.DWG / .DXF / .BIN → Structural Takeoff & BOQ)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {sheet.title || sheet.fileName} · Map CAD layers to structural members for instant quantity takeoff & rebar scheduling
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cadData && (
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 whitespace-nowrap">
                {cadData.format} · Units: {cadData.unitLabel}
                {(cadData.removedDuplicates ?? 0) > 0
                  ? ` · ${cadData.removedDuplicates} dupes cleaned`
                  : ''}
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

        {!cadData ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center mx-auto">
              <FileCode2 className="w-6 h-6" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Active Sheet Is Not a CAD Vector File
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Upload an AutoCAD <span className="font-mono font-semibold">.DWG</span>,{' '}
                <span className="font-mono font-semibold">.DXF</span>, or{' '}
                <span className="font-mono font-semibold">.BIN</span> file from the left sidebar to extract its layers, blocks, lengths, and areas directly into estimation items.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              {onOpenPdfAxisModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPdfAxisModal();
                  }}
                  className="px-3.5 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-md whitespace-nowrap"
                >
                  Detect Axes on This PDF/Image Instead
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Body */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Left: Live Highlighted CAD Preview */}
              <div className="lg:col-span-6 bg-slate-950 flex flex-col min-h-[280px] border-b lg:border-b-0 lg:border-r border-slate-200 overflow-hidden">
                <div className="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-300 shrink-0">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-400" />
                    <span>
                      Highlighted Layers ({activeLayerCount}/{layerSummaries.length})
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    Scale: {(sheet.pixelsPerMeter || cadData.pixelsPerMeter).toFixed(2)} px/m
                  </span>
                </div>

                <div className="flex-1 min-h-0 p-3 flex items-center justify-center overflow-hidden">
                  <svg
                    viewBox={`0 0 ${sheet.width} ${sheet.height}`}
                    preserveAspectRatio="xMidYMid meet"
                    className="w-full h-full max-h-[60vh] bg-white rounded shadow-inner select-none"
                  >
                    <image
                      href={sheet.imageDataUrl}
                      x={0}
                      y={0}
                      width={sheet.width}
                      height={sheet.height}
                      opacity={0.55}
                    />

                    {cadData.entities.map((ent, idx) => {
                      if (ent.kind === 'text') return null;
                      const cfg = mappingByLayer.get(ent.layer);
                      if (!cfg?.enabled) return null;
                      const cls = classifications.find(
                        (c) =>
                          c.id ===
                          (COMPONENT_PRESETS.find((p) => p.type === cfg.componentType)
                            ?.classificationId || '')
                      );
                      const strokeColor = cls?.color || '#2563EB';

                      if (ent.kind === 'polyline' && ent.points.length >= 2) {
                        const ptsAttr = ent.points.map((p) => `${p.x},${p.y}`).join(' ');
                        return ent.closed ? (
                          <polygon
                            key={idx}
                            points={ptsAttr}
                            fill={strokeColor}
                            fillOpacity={0.18}
                            stroke={strokeColor}
                            strokeWidth={strokeW}
                          />
                        ) : (
                          <polyline
                            key={idx}
                            points={ptsAttr}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={strokeW}
                          />
                        );
                      }

                      if (ent.kind === 'circle') {
                        return (
                          <circle
                            key={idx}
                            cx={ent.center.x}
                            cy={ent.center.y}
                            r={ent.radius}
                            fill={strokeColor}
                            fillOpacity={0.22}
                            stroke={strokeColor}
                            strokeWidth={strokeW}
                          />
                        );
                      }

                      if (ent.kind === 'insert') {
                        return (
                          <circle
                            key={idx}
                            cx={ent.center.x}
                            cy={ent.center.y}
                            r={Math.max(6, strokeW * 2.5)}
                            fill={strokeColor}
                            fillOpacity={0.85}
                            stroke="#FFFFFF"
                            strokeWidth={strokeW * 0.6}
                          />
                        );
                      }
                      return null;
                    })}
                  </svg>
                </div>

                <div className="px-3 py-1.5 bg-slate-900 border-t border-slate-800 text-[11px] text-slate-300 flex items-center justify-between gap-2 shrink-0">
                  <span>
                    {cadData.entities.length.toLocaleString()} CAD entities · Colored overlay = items to be imported
                  </span>
                </div>
              </div>

              {/* Right: CAD Layer Assignment Table */}
              <div className="lg:col-span-6 flex flex-col min-h-0 bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Assign CAD Layers to Structural Components</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => selectPresetFilter('structural')}
                      className="px-2 py-1 text-[11px] font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded whitespace-nowrap"
                    >
                      Structural Only
                    </button>
                    <button
                      type="button"
                      onClick={() => selectPresetFilter('all')}
                      className="px-2 py-1 text-[11px] font-medium bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 rounded whitespace-nowrap"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => selectPresetFilter('none')}
                      className="px-2 py-1 text-[11px] font-medium bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 rounded whitespace-nowrap"
                    >
                      None
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-3 space-y-2">
                  {layerSummaries.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      No convertible geometric layers detected in this CAD drawing.
                    </div>
                  ) : (
                    layerSummaries.map((ls) => {
                      const cfg = mappingByLayer.get(ls.layer);
                      const enabled = Boolean(cfg?.enabled);
                      const compType = cfg?.componentType || ls.suggestedComponent;
                      const importMode = cfg?.importMode || 'auto';

                      return (
                        <div
                          key={ls.layer}
                          className={`rounded-lg border p-2.5 transition-colors ${
                            enabled
                              ? 'border-indigo-200 bg-indigo-50/30'
                              : 'border-slate-200 bg-slate-50/60 opacity-70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => toggleLayer(ls.layer)}
                                className="accent-indigo-600 shrink-0"
                              />
                              <span
                                className="w-3 h-3 rounded-sm border border-black/15 shrink-0"
                                style={{ backgroundColor: ls.color }}
                              />
                              <span className="text-xs font-semibold text-slate-900 truncate font-mono">
                                {ls.layer}
                              </span>
                            </label>

                            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                              {ls.totalLengthM > 0.05 && (
                                <span>{ls.totalLengthM.toFixed(1)} m</span>
                              )}
                              {ls.totalAreaM2 > 0.05 && (
                                <span className="text-indigo-700 font-semibold">
                                  {ls.totalAreaM2.toFixed(1)} m²
                                </span>
                              )}
                              <span className="text-slate-400">
                                ({ls.totalEntities} obj)
                              </span>
                            </div>
                          </div>

                          <div className="mt-2 grid grid-cols-12 gap-2 items-center pl-5">
                            <div className="col-span-7">
                              <select
                                value={compType}
                                onChange={(e) =>
                                  updateLayerComponent(
                                    ls.layer,
                                    e.target.value as StructuralComponentType
                                  )
                                }
                                className="w-full px-2 py-1 text-xs font-medium border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-indigo-500"
                              >
                                {COMPONENT_PRESETS.map((p) => (
                                  <option key={p.type} value={p.type}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="col-span-5">
                              <select
                                value={importMode}
                                onChange={(e) =>
                                  updateLayerImportMode(
                                    ls.layer,
                                    e.target.value as 'auto' | 'linear' | 'polygon' | 'count'
                                  )
                                }
                                className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-700 outline-none focus:border-indigo-500"
                              >
                                <option value="auto">Auto by Member</option>
                                <option value="linear">Import as Linear (m)</option>
                                <option value="polygon">Import as Area (m²)</option>
                                <option value="count">Import as Count (ea)</option>
                              </select>
                            </div>
                          </div>

                          <div className="mt-1.5 pl-5 flex items-center gap-3 text-[10px] text-slate-500">
                            {ls.openLinesCount > 0 && <span>Lines/Arcs: {ls.openLinesCount}</span>}
                            {ls.closedPolysCount > 0 && <span>Closed Polys: {ls.closedPolysCount}</span>}
                            {ls.circlesCount > 0 && <span>Circles: {ls.circlesCount}</span>}
                            {ls.insertsCount > 0 && <span>Blocks: {ls.insertsCount}</span>}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Ruler className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>
                  Ready to generate{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {previewItems.length}
                  </strong>{' '}
                  takeoff items into BOQ, 3D Viewer & Rebar Detailing (supports Undo).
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
                  disabled={previewItems.length === 0}
                  onClick={handleApplyEstimation}
                  className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Generate Estimation ({previewItems.length} items)</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
