import React, { useMemo, useState } from 'react';
import {
  Compass,
  Copy,
  Download,
  FileCode2,
  Plus,
  Search,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  PlanSheet,
  RebarEntry,
  TakeoffItem,
} from '../types/takeoff';
import { computeRebarRows, rebarUnitWeightKgPerM } from '../utils/geometry';
import { DEFAULT_PAYMENT_META, PaymentSheetMeta } from '../utils/paymentFormat';
import { PaymentRebarMatrixSheet } from './PaymentWorkbookView';

interface BarScheduleWorkspaceProps {
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  onAddRebarEntry: (entry: Omit<RebarEntry, 'id'>) => void;
  onUpdateRebarEntry: (id: string, patch: Partial<RebarEntry>) => void;
  onDeleteRebarEntry: (id: string) => void;
  onOpenRebarDetail: (itemId?: string | null) => void;
  onAutoDetailAllRc: (scope?: 'sheet' | 'all') => number;
  onOpenCadExport: () => void;
  onExportExcel: () => void;
  onSwitchToDrafting: () => void;
  paymentMeta?: PaymentSheetMeta;
  onOpenWorkbookSheet?: (tab: 'boq' | 'takeoff' | 'bbs') => void;
}

const REBAR_DIAMETERS = [6, 8, 10, 12, 14, 16, 20, 24, 25, 32];
const STEEL_GRADES = ['B500B', 'S-400', 'S-500', 'R250'];
const SHAPE_CODES = [
  { code: '00', name: '00 — Straight Bar' },
  { code: '11', name: '11 — L-Bar (90° Bend)' },
  { code: '21', name: '21 — U-Bar (2×90°)' },
  { code: '31', name: '31 — Cranked / Z-Bar' },
  { code: '51', name: '51 — Closed Stirrup' },
  { code: '99', name: '99 — Custom Shape' },
];

function computeCutLengthFromLegsMm(
  shapeCode: string | undefined,
  legs: { a?: number; b?: number; c?: number; d?: number } | undefined,
  diameterMm: number
): number | null {
  if (!legs) return null;
  const a = legs.a && legs.a > 0 ? legs.a : 0;
  const b = legs.b && legs.b > 0 ? legs.b : 0;
  const c = legs.c && legs.c > 0 ? legs.c : 0;
  const d = legs.d && legs.d > 0 ? legs.d : 0;
  if (a === 0 && b === 0 && c === 0 && d === 0) return null;

  const code = shapeCode || '00';
  let totalMm = 0;
  if (code === '00') {
    totalMm = a;
  } else if (code === '11') {
    totalMm = a + b - 2 * diameterMm;
  } else if (code === '21') {
    totalMm = a + b + c - 4 * diameterMm;
  } else if (code === '51') {
    // Closed stirrup perimeter + 2 seismic 10d hooks (min 150mm total hook allowance)
    const hook = Math.max(150, 20 * diameterMm);
    totalMm = 2 * (a + b) + hook;
  } else {
    totalMm = a + b + c + d;
  }
  return totalMm > 0 ? Number((totalMm / 1000).toFixed(3)) : null;
}

const ShapeDiagramIcon: React.FC<{ code?: string }> = ({ code = '00' }) => {
  return (
    <svg
      width="36"
      height="18"
      viewBox="0 0 36 18"
      fill="none"
      className="shrink-0 text-slate-700"
    >
      {code === '00' && (
        <line x1="3" y1="9" x2="33" y2="9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      )}
      {code === '11' && (
        <polyline points="4,5 28,5 28,15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {code === '21' && (
        <polyline points="6,14 6,5 30,5 30,14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {code === '31' && (
        <polyline points="3,13 13,13 21,5 33,5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {code === '51' && (
        <g>
          <rect x="8" y="3" width="20" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
          <line x1="8" y1="3" x2="13" y2="7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="8" y1="3" x2="12" y2="3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}
      {code === '99' && (
        <polyline points="3,13 10,5 22,5 26,13 33,13" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
};

export const BarScheduleWorkspace: React.FC<BarScheduleWorkspaceProps> = ({
  sheets,
  activeSheet,
  items,
  rebarEntries,
  onAddRebarEntry,
  onUpdateRebarEntry,
  onDeleteRebarEntry,
  onOpenRebarDetail,
  onAutoDetailAllRc,
  onOpenCadExport,
  onExportExcel,
  onSwitchToDrafting,
  paymentMeta,
  onOpenWorkbookSheet,
}) => {
  const [scope, setScope] = useState<'sheet' | 'all'>(activeSheet ? 'sheet' : 'all');
  const [viewMode, setViewMode] = useState<'edit' | 'sheet'>('edit');
  const [searchQuery, setSearchQuery] = useState('');
  const [diaFilter, setDiaFilter] = useState<number | 'all'>('all');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const sheetMap = useMemo(() => new Map(sheets.map((s) => [s.id, s])), [sheets]);

  const scopedItemIds = useMemo(() => {
    if (scope === 'all' || !activeSheet) return new Set(items.map((i) => i.id));
    return new Set(items.filter((i) => i.sheetId === activeSheet.id).map((i) => i.id));
  }, [items, scope, activeSheet]);

  const memberSuggestions = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.memberMark) set.add(`${it.memberMark} — ${it.label}`);
      else set.add(it.label);
    });
    return Array.from(set).slice(0, 40);
  }, [items]);

  const scopedEntries = useMemo(() => {
    return rebarEntries.filter((r) => {
      if (scope === 'sheet' && activeSheet) {
        const matchesSheet = r.sheetId
          ? r.sheetId === activeSheet.id
          : !r.memberItemId || scopedItemIds.has(r.memberItemId);
        if (!matchesSheet) return false;
      }
      if (diaFilter !== 'all' && r.diameterMm !== diaFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${r.member} ${r.barMark} ${r.shapeCode || ''} ${r.steelGrade || ''} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rebarEntries, scope, activeSheet, scopedItemIds, diaFilter, searchQuery]);

  const computedRows = useMemo(() => computeRebarRows(scopedEntries), [scopedEntries]);

  const totals = useMemo(() => {
    let totalBars = 0;
    let totalLenM = 0;
    let totalKg = 0;
    const byDia = new Map<number, { lengthM: number; weightKg: number; bars: number }>();

    for (const row of computedRows) {
      totalBars += row.numBars;
      totalLenM += row.totalLengthM;
      totalKg += row.totalWeightKg;
      const cur = byDia.get(row.diameterMm) || { lengthM: 0, weightKg: 0, bars: 0 };
      cur.lengthM += row.totalLengthM;
      cur.weightKg += row.totalWeightKg;
      cur.bars += row.numBars;
      byDia.set(row.diameterMm, cur);
    }

    const diaSummary = Array.from(byDia.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([dia, stats]) => ({ dia, ...stats }));

    return {
      totalBars,
      totalLenM,
      totalKg,
      totalTons: totalKg / 1000,
      diaSummary,
    };
  }, [computedRows]);

  const handleAddManualRow = () => {
    const nextMarkNum = rebarEntries.length + 1;
    onAddRebarEntry({
      sheetId: activeSheet?.id,
      member: 'Beam GB1',
      barMark: `B${nextMarkNum}`,
      diameterMm: 16,
      shapeCode: '00',
      shapeLengthM: 4.5,
      numBars: 6,
      memberCount: 1,
      barsPerMember: 6,
      steelGrade: 'B500B',
      legsMm: { a: 4500 },
    });
    setStatusNote(null);
  };

  const handleDuplicateRow = (row: RebarEntry) => {
    onAddRebarEntry({
      sheetId: row.sheetId ?? activeSheet?.id,
      memberItemId: row.memberItemId,
      member: row.member,
      barMark: `${row.barMark}-copy`,
      diameterMm: row.diameterMm,
      shapeCode: row.shapeCode || '00',
      shapeLengthM: row.shapeLengthM,
      numBars: row.numBars,
      memberCount: row.memberCount,
      barsPerMember: row.barsPerMember,
      legsMm: row.legsMm ? { ...row.legsMm } : undefined,
      spacingMm: row.spacingMm,
      steelGrade: row.steelGrade || 'B500B',
      notes: row.notes,
    });
  };

  const handleLegsChange = (
    row: RebarEntry,
    legKey: 'a' | 'b' | 'c',
    rawValue: string
  ) => {
    const parsed = rawValue === '' ? undefined : Math.max(0, parseInt(rawValue, 10) || 0);
    const nextLegs = { ...(row.legsMm || {}), [legKey]: parsed };
    const computedLen = computeCutLengthFromLegsMm(row.shapeCode, nextLegs, row.diameterMm);
    onUpdateRebarEntry(row.id, {
      legsMm: nextLegs,
      ...(computedLen !== null ? { shapeLengthM: computedLen } : {}),
    });
  };

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-slate-50 overflow-hidden">
      {/* Top Bar Schedule Command Bar */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="min-w-0">
          <h1 className="font-display text-sm font-semibold text-slate-900 tracking-tight">
            Bar Bending Schedule
          </h1>
          <p className="text-[11px] text-slate-500">
            EC2 / BS 8666 unit weight (d² / 162 kg/m) · Manual marks, shapes, legs &amp; bar counts
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenRebarDetail(null)}
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            title="Open visual RC Cross-Section & Stirrup Studio"
          >
            <Compass className="w-3.5 h-3.5 text-slate-500" />
            <span>Rebar Studio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const count = onAutoDetailAllRc(scope === 'sheet' && activeSheet ? 'sheet' : 'all');
              setStatusNote(
                count > 0
                  ? `Generated detailing rows for ${count} RC member${count === 1 ? '' : 's'}. You can manually edit or delete any row below.`
                  : 'No traced RC beams, columns, footings, or slabs found in this scope.'
              );
            }}
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            title="Optional helper: populate BBS entries from traced RC members"
          >
            <Wand2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Import RC</span>
          </button>

          <button
            type="button"
            onClick={onOpenCadExport}
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
            <span>CAD .dxf</span>
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Excel</span>
          </button>

          <div className="w-px h-5 bg-slate-200 mx-0.5 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={handleAddManualRow}
            className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Bar Entry</span>
          </button>
        </div>
      </div>

      {/* Filter & Summary Metrics Strip */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          {activeSheet && (
            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setScope('sheet')}
                className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                  scope === 'sheet'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sheet ({activeSheet.sheetCode})
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Sheets
              </button>
            </div>
          )}

          <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                viewMode === 'edit'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Edit Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                viewMode === 'sheet'
                  ? 'bg-white text-emerald-700 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sheet Format
            </button>
          </div>

          {onOpenWorkbookSheet && (
            <button
              type="button"
              onClick={() => onOpenWorkbookSheet('bbs')}
              className="px-2.5 py-1 text-[11px] font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md whitespace-nowrap transition-colors"
            >
              Full Workbook
            </button>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter member, mark, grade..."
              className="pl-8 pr-3 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-blue-500 outline-none w-52"
            />
          </div>

          <select
            value={diaFilter}
            onChange={(e) =>
              setDiaFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-2 py-1 text-xs font-mono-tabular border border-slate-200 rounded-md bg-white text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="all">All Diameters</option>
            {REBAR_DIAMETERS.map((d) => (
              <option key={d} value={d}>
                Ø{d} mm
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono-tabular">
          <div className="text-slate-500">
            Entries <span className="font-semibold text-slate-900 ml-1">{computedRows.length}</span>
          </div>
          <div className="text-slate-500">
            Bars <span className="font-semibold text-slate-900 ml-1">{totals.totalBars.toLocaleString()}</span>
          </div>
          <div className="text-slate-500">
            Length <span className="font-semibold text-slate-900 ml-1">{totals.totalLenM.toFixed(1)} m</span>
          </div>
          <div className="w-px h-4 bg-slate-200" aria-hidden="true" />
          <div className="text-slate-600">
            Total Steel{' '}
            <span className="font-semibold text-blue-700 ml-1">{totals.totalKg.toFixed(1)} kg</span>{' '}
            <span className="text-slate-400">({totals.totalTons.toFixed(3)} t)</span>
          </div>
        </div>
      </div>

      {statusNote && (
        <div className="px-4 py-1.5 bg-blue-50 border-b border-blue-200 text-blue-800 text-xs flex items-center justify-between">
          <span>{statusNote}</span>
          <button
            type="button"
            onClick={() => setStatusNote(null)}
            className="text-blue-700 hover:text-blue-900 font-semibold px-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Bar Schedule Grid or WPS/Excel Diameter-Matrix Sheet Format */}
      <div className="flex-1 min-h-0 overflow-auto p-4">
        {viewMode === 'sheet' ? (
          <div className="bg-white border border-slate-300 rounded-lg shadow-sm overflow-x-auto max-w-[1200px] mx-auto">
            <PaymentRebarMatrixSheet
              meta={paymentMeta || DEFAULT_PAYMENT_META}
              rebarEntries={scopedEntries}
              showProjectHeader
            />
          </div>
        ) : computedRows.length === 0 ? (
          <div className="max-w-lg mx-auto my-12 bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h2 className="font-display text-base font-semibold text-slate-900">
              No Bar Schedule Rows Yet
            </h2>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Add reinforcement bars manually with full control over bar marks, shape codes, bending legs (A/B/C), diameters, and bar counts — or draft members first in Drafting mode.
            </p>
            <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handleAddManualRow}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Bar Entry</span>
              </button>
              <button
                type="button"
                onClick={onSwitchToDrafting}
                className="px-3.5 py-2 text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg"
              >
                Go to Drafting
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <datalist id="bbs-member-suggestions">
              {memberSuggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-2 px-2.5 w-9 text-center">#</th>
                    <th className="py-2 px-2.5 min-w-[140px]">Member</th>
                    <th className="py-2 px-2 w-20">Mark</th>
                    <th className="py-2 px-2 w-20">Grade</th>
                    <th className="py-2 px-2 min-w-[170px]">Shape Code</th>
                    <th className="py-2 px-2 w-20">Dia</th>
                    <th className="py-2 px-2 min-w-[180px]">Legs A / B / C (mm)</th>
                    <th className="py-2 px-2 w-24 text-right">Cut Len (m)</th>
                    <th className="py-2 px-2 w-28 text-center">Mbrs × Bars</th>
                    <th className="py-2 px-2 w-20 text-right">Total No.</th>
                    <th className="py-2 px-2 w-24 text-right">Total (m)</th>
                    <th className="py-2 px-2 w-20 text-right">kg/m</th>
                    <th className="py-2 px-2.5 w-24 text-right">Weight (kg)</th>
                    <th className="py-2 px-2 w-16 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computedRows.map((row, idx) => {
                    const sheetLabel = row.sheetId ? sheetMap.get(row.sheetId)?.sheetCode : undefined;
                    const unitWt = rebarUnitWeightKgPerM(row.diameterMm);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/90">
                        <td className="py-1.5 px-2.5 text-center font-mono-tabular text-[11px] text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            list="bbs-member-suggestions"
                            value={row.member}
                            onChange={(e) =>
                              onUpdateRebarEntry(row.id, { member: e.target.value })
                            }
                            className="w-full px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-blue-400 rounded text-slate-900 font-medium outline-none"
                          />
                          {sheetLabel && (
                            <div className="px-1.5 text-[10px] text-slate-400 font-mono-tabular">
                              Sheet {sheetLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.barMark}
                            onChange={(e) =>
                              onUpdateRebarEntry(row.id, { barMark: e.target.value })
                            }
                            className="w-full px-1.5 py-1 font-mono-tabular font-semibold bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-blue-400 rounded text-slate-800 outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.steelGrade || 'B500B'}
                            onChange={(e) =>
                              onUpdateRebarEntry(row.id, { steelGrade: e.target.value })
                            }
                            className="w-full px-1 py-1 text-[11px] font-mono-tabular bg-transparent hover:bg-white border border-slate-200 rounded text-slate-700 outline-none focus:border-blue-400"
                          >
                            {STEEL_GRADES.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="flex items-center gap-1.5">
                            <ShapeDiagramIcon code={row.shapeCode || '00'} />
                            <select
                              value={row.shapeCode || '00'}
                              onChange={(e) => {
                                const nextCode = e.target.value;
                                const calcLen = computeCutLengthFromLegsMm(
                                  nextCode,
                                  row.legsMm,
                                  row.diameterMm
                                );
                                onUpdateRebarEntry(row.id, {
                                  shapeCode: nextCode,
                                  ...(calcLen !== null ? { shapeLengthM: calcLen } : {}),
                                });
                              }}
                              className="flex-1 min-w-0 px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-700 outline-none focus:border-blue-400"
                            >
                              {SHAPE_CODES.map((sc) => (
                                <option key={sc.code} value={sc.code}>
                                  {sc.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.diameterMm}
                            onChange={(e) => {
                              const nextDia = Number(e.target.value);
                              const calcLen = computeCutLengthFromLegsMm(
                                row.shapeCode,
                                row.legsMm,
                                nextDia
                              );
                              onUpdateRebarEntry(row.id, {
                                diameterMm: nextDia,
                                ...(calcLen !== null ? { shapeLengthM: calcLen } : {}),
                              });
                            }}
                            className="w-full px-1.5 py-1 font-mono-tabular font-semibold bg-white border border-slate-200 rounded text-slate-800 outline-none focus:border-blue-400"
                          >
                            {REBAR_DIAMETERS.map((d) => (
                              <option key={d} value={d}>
                                Ø{d}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="10"
                              placeholder="A"
                              title="Leg A (mm)"
                              value={row.legsMm?.a ?? ''}
                              onChange={(e) => handleLegsChange(row, 'a', e.target.value)}
                              className="w-14 px-1 py-1 text-right font-mono-tabular text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-blue-400"
                            />
                            <input
                              type="number"
                              min="0"
                              step="10"
                              placeholder="B"
                              title="Leg B (mm)"
                              value={row.legsMm?.b ?? ''}
                              onChange={(e) => handleLegsChange(row, 'b', e.target.value)}
                              className="w-12 px-1 py-1 text-right font-mono-tabular text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-blue-400"
                            />
                            <input
                              type="number"
                              min="0"
                              step="10"
                              placeholder="C"
                              title="Leg C (mm)"
                              value={row.legsMm?.c ?? ''}
                              onChange={(e) => handleLegsChange(row, 'c', e.target.value)}
                              className="w-12 px-1 py-1 text-right font-mono-tabular text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-blue-400"
                            />
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            step="0.05"
                            min="0.05"
                            value={row.shapeLengthM}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (Number.isFinite(v)) {
                                onUpdateRebarEntry(row.id, {
                                  shapeLengthM: Math.max(0.05, v),
                                });
                              }
                            }}
                            className="w-20 px-1.5 py-1 text-right font-mono-tabular font-semibold border border-slate-200 rounded bg-white text-slate-900 outline-none focus:border-blue-400"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              title="Number of Members"
                              value={row.memberCount ?? 1}
                              onChange={(e) => {
                                const mCount = Math.max(1, parseInt(e.target.value, 10) || 1);
                                const perMember = row.barsPerMember ?? row.numBars;
                                onUpdateRebarEntry(row.id, {
                                  memberCount: mCount,
                                  barsPerMember: perMember,
                                  numBars: mCount * perMember,
                                });
                              }}
                              className="w-11 px-1 py-1 text-right font-mono-tabular text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-blue-400"
                            />
                            <span className="text-slate-400">×</span>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              title="Bars per Member"
                              value={row.barsPerMember ?? row.numBars}
                              onChange={(e) => {
                                const perMember = Math.max(1, parseInt(e.target.value, 10) || 1);
                                const mCount = row.memberCount ?? 1;
                                onUpdateRebarEntry(row.id, {
                                  memberCount: mCount,
                                  barsPerMember: perMember,
                                  numBars: mCount * perMember,
                                });
                              }}
                              className="w-12 px-1 py-1 text-right font-mono-tabular text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-blue-400"
                            />
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={row.numBars}
                            onChange={(e) => {
                              const total = Math.max(1, parseInt(e.target.value, 10) || 1);
                              onUpdateRebarEntry(row.id, {
                                numBars: total,
                                memberCount: 1,
                                barsPerMember: total,
                              });
                            }}
                            className="w-16 px-1.5 py-1 text-right font-mono-tabular font-semibold border border-slate-200 rounded bg-white text-slate-900 outline-none focus:border-blue-400"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-700">
                          {row.totalLengthM.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-500">
                          {unitWt.toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono-tabular font-bold text-slate-900">
                          {row.totalWeightKg.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleDuplicateRow(row)}
                              title="Duplicate bar entry"
                              className="p-1 text-slate-400 hover:text-blue-600 rounded"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteRebarEntry(row.id)}
                              title="Delete bar entry"
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Diameter Weight Breakdown Strip */}
      <div className="bg-white text-slate-600 border-t border-slate-200 px-5 py-2 flex items-center justify-between gap-4 overflow-x-auto shrink-0 text-[11px]">
        <div className="flex items-center gap-3 font-mono-tabular">
          <span className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold shrink-0">
            By Diameter
          </span>
          {totals.diaSummary.length === 0 ? (
            <span className="text-slate-400">No bars scheduled</span>
          ) : (
            totals.diaSummary.map((d) => (
              <span
                key={d.dia}
                className="text-slate-700 whitespace-nowrap"
              >
                <strong className="text-blue-700 font-semibold">Ø{d.dia}</strong>{' '}
                {d.weightKg.toFixed(1)} kg{' '}
                <span className="text-slate-400">({d.bars})</span>
              </span>
            ))
          )}
        </div>
        <div className="font-mono-tabular font-semibold text-slate-900 whitespace-nowrap shrink-0">
          Grand Total: {totals.totalKg.toFixed(1)} kg ({totals.totalTons.toFixed(3)} t)
        </div>
      </div>
    </section>
  );
};
