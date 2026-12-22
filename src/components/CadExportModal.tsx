import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Download,
  FileCode2,
  Grid,
  Layers,
  Table2,
  X,
} from 'lucide-react';
import {
  isRcDetailComponentType,
  PlanSheet,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { DxfExportOptions, exportProjectToDxf } from '../utils/dxfExport';
import { getCachedCadDrawing } from '../utils/cadLoader';
import { resolveItemComponentType } from '../utils/rebarDetailing';

interface CadExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectName: string;
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  onExportIfc?: () => void;
}

export const CadExportModal: React.FC<CadExportModalProps> = ({
  isOpen,
  onClose,
  projectName,
  sheets,
  activeSheet,
  classifications,
  items,
  rebarEntries,
  onExportIfc,
}) => {
  const [units, setUnits] = useState<'m' | 'mm'>('m');
  const [sheetScope, setSheetScope] = useState<'active' | 'all'>('active');
  const [includePlanAndGrid, setIncludePlanAndGrid] = useState(true);
  const [includeRawCadEntities, setIncludeRawCadEntities] = useState(true);
  const [includeRebarDetails, setIncludeRebarDetails] = useState(true);
  const [includeBbsTable, setIncludeBbsTable] = useState(true);
  const [includeTitleBlock, setIncludeTitleBlock] = useState(true);
  const [downloadedFlash, setDownloadedFlash] = useState(false);

  const clsMap = useMemo(() => new Map(classifications.map((c) => [c.id, c])), [classifications]);

  const stats = useMemo(() => {
    const scopedSheets =
      sheetScope === 'all' && sheets.length > 0
        ? sheets
        : activeSheet
        ? [activeSheet]
        : sheets.slice(0, 1);
    const sheetIds = new Set(scopedSheets.map((s) => s.id));
    const scopedItems = items.filter((it) => sheetIds.has(it.sheetId));
    const rcCount = scopedItems.filter((it) =>
      isRcDetailComponentType(resolveItemComponentType(it, clsMap.get(it.classificationId)))
    ).length;
    const gridAxisCount = scopedSheets.reduce(
      (sum, s) =>
        sum +
        (s.structuralGrid?.enabled
          ? s.structuralGrid.xAxes.length + s.structuralGrid.yAxes.length
          : 0),
      0
    );
    const bbsCount = rebarEntries.filter((r) => !r.sheetId || sheetIds.has(r.sheetId)).length;
    const cadEntityCount = scopedSheets.reduce((sum, s) => {
      const cad = getCachedCadDrawing(s.id);
      return sum + (cad ? cad.entities.filter((e) => e.kind !== 'insert').length : 0);
    }, 0);
    return {
      sheetCount: scopedSheets.length,
      itemCount: scopedItems.length,
      rcCount,
      gridAxisCount,
      bbsCount,
      cadEntityCount,
    };
  }, [sheetScope, sheets, activeSheet, items, clsMap, rebarEntries]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canExport =
    (includePlanAndGrid || includeRebarDetails || includeBbsTable) &&
    (stats.itemCount > 0 ||
      stats.gridAxisCount > 0 ||
      stats.bbsCount > 0 ||
      (includeRawCadEntities && stats.cadEntityCount > 0));

  const handleDownload = () => {
    const options: DxfExportOptions = {
      units,
      includePlanAndGrid,
      includeRawCadEntities,
      includeRebarDetails,
      includeBbsTable,
      includeTitleBlock,
      sheetScope,
    };
    exportProjectToDxf({
      projectName,
      sheets,
      activeSheet,
      classifications,
      items,
      rebarEntries,
      options,
    });
    setDownloadedFlash(true);
    window.setTimeout(() => setDownloadedFlash(false), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                Export Project to AutoCAD (.DXF)
              </h2>
              <p className="text-[11px] text-slate-400">
                AutoCAD R12 (AC1009) layered vector drawing — compatible with AutoCAD, BricsCAD, LibreCAD & ETABS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CAD Export Modal"
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 text-xs">
          {/* Units & Scope */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                CAD Drawing Units
              </label>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setUnits('m')}
                  className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors ${
                    units === 'm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Meters (1:1)
                </button>
                <button
                  type="button"
                  onClick={() => setUnits('mm')}
                  className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors ${
                    units === 'mm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Millimeters
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Sheet Scope
              </label>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSheetScope('active')}
                  className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors ${
                    sheetScope === 'active'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Active Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setSheetScope('all')}
                  className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors ${
                    sheetScope === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({sheets.length})
                </button>
              </div>
            </div>
          </div>

          {/* Export Layers Checklist */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-700">
              Included CAD Geometry & Schedules
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={includePlanAndGrid}
                onChange={(e) => setIncludePlanAndGrid(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Grid className="w-3.5 h-3.5 text-blue-600" />
                    Structural Plan, Grid Axes & C/C Dimensions
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {stats.itemCount} items · {stats.gridAxisCount} axes
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Exports Columns, Footings, Beams, Slabs, HCB Walls, Doors/Windows, Trusses & Grids onto standard S-*/A-* CAD layers.
                </p>
              </div>
            </label>

            {stats.cadEntityCount > 0 && (
              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-sky-200 bg-sky-50/50 hover:bg-sky-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRawCadEntities}
                  onChange={(e) => setIncludeRawCadEntities(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-sky-600" />
                      Include Edited CAD Drawing Entities
                    </span>
                    <span className="font-mono-tabular text-[11px] text-sky-700 font-semibold">
                      {stats.cadEntityCount.toLocaleString()} entities
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Saves all opened DWG/DXF lines, arcs, circles, text, and your new/edited CAD geometry on their original layers.
                  </p>
                </div>
              </label>
            )}

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRebarDetails}
                onChange={(e) => setIncludeRebarDetails(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-amber-600" />
                    Rebar Detailing Sections & Elevations
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {stats.rcCount} RC detail sheets
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Draws CAD detail frames with cross-sections, 135° stirrups, main bars, and longitudinal/plan views onto S-REBAR* layers.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBbsTable}
                onChange={(e) => setIncludeBbsTable(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Table2 className="w-3.5 h-3.5 text-emerald-600" />
                    Bar Bending Schedule (BBS) CAD Table
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {stats.bbsCount > 0 ? `${stats.bbsCount} BBS rows` : 'Auto from RC'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Places a formatted Bar Bending Schedule table with shape codes, cut lengths, and steel tonnage on layer S-BBS-TABLE.
                </p>
              </div>
            </label>

            <label className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTitleBlock}
                onChange={(e) => setIncludeTitleBlock(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="font-medium text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                Include Drawing Border & Title Block (G-ANNO-TTLB)
              </span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500">
            {downloadedFlash ? (
              <span className="text-emerald-700 font-semibold flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                DXF exported! Run ZOOM → Extents in CAD.
              </span>
            ) : (
              <span>Tip: Run ZOOM → Extents after opening in AutoCAD.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-md"
            >
              Cancel
            </button>
            {onExportIfc && (
              <button
                type="button"
                onClick={onExportIfc}
                disabled={items.length === 0}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white rounded-md flex items-center gap-1.5 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                <span>Export IFC4</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={!canExport}
              className="px-3.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-md flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .DXF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
