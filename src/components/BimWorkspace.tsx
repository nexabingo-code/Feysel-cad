import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Info,
  Layers,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  BIM_DISCIPLINE_META,
  BIM_PHASE_META,
  BimClashIssue,
  BimColorMode,
  BimDiscipline,
  BimElementMetadata,
  BimLod,
  BimPhase,
  BimProjectSettings,
  BuildingLevel,
  ClashSeverity,
} from '../types/bim';
import { PlanSheet, TakeoffClassification, TakeoffItem } from '../types/takeoff';
import { buildBimScheduleRows, exportBimScheduleCsv } from '../utils/bimEngine';

type BimSubTab = 'levels' | 'clashes' | 'schedules' | 'timeline';

interface BimWorkspaceProps {
  projectName: string;
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  levels: BuildingLevel[];
  bimSettings: BimProjectSettings;
  clashes: BimClashIssue[];
  resolvedClashIds: Set<string>;
  onToggleClashResolved: (clashId: string) => void;
  onRerunClashes: () => void;
  onUpdateBimSettings: (patch: Partial<BimProjectSettings>) => void;
  onAddLevel: () => void;
  onUpdateLevel: (levelId: string, patch: Partial<BuildingLevel>) => void;
  onDeleteLevel: (levelId: string) => void;
  onDuplicateLevelElements: (sourceLevelId: string) => void;
  onUpdateItemBim: (itemId: string, patch: Partial<BimElementMetadata>) => void;
  onExportIfc4: () => void;
  onPreviewIn3D: (opts: {
    colorMode?: BimColorMode;
    itemId?: string | null;
    maxPhaseOrder?: number | null;
  }) => void;
  onOpenItemIn2D: (itemId: string, sheetId: string) => void;
}

const ORDERED_PHASES: BimPhase[] = [
  'Existing',
  'Substructure',
  'Superstructure',
  'Envelope',
  'MEP',
  'Finishes',
  'Demolish',
];

const LOD_OPTIONS: BimLod[] = ['100', '200', '300', '350', '400'];

export const BimWorkspace: React.FC<BimWorkspaceProps> = ({
  projectName,
  sheets,
  classifications,
  items,
  levels,
  bimSettings,
  clashes,
  resolvedClashIds,
  onToggleClashResolved,
  onRerunClashes,
  onUpdateBimSettings,
  onAddLevel,
  onUpdateLevel,
  onDeleteLevel,
  onDuplicateLevelElements,
  onUpdateItemBim,
  onExportIfc4,
  onPreviewIn3D,
  onOpenItemIn2D,
}) => {
  const [subTab, setSubTab] = useState<BimSubTab>('levels');
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    project: true,
    site: true,
    building: true,
  });
  const [clashSeverityFilter, setClashSeverityFilter] = useState<'all' | ClashSeverity>('all');
  const [clashStatusFilter, setClashStatusFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [clashCategoryFilter, setClashCategoryFilter] = useState<string>('all');
  const [clashCheckNonce, setClashCheckNonce] = useState(0);

  // Schedule filters
  const [schedSearch, setSchedSearch] = useState('');
  const [schedLevelId, setSchedLevelId] = useState<string>('all');
  const [schedDiscipline, setSchedDiscipline] = useState<'all' | BimDiscipline>('all');
  const [schedIfcClass, setSchedIfcClass] = useState<string>('all');

  // 4D Timeline playback
  const [activePhaseOrder, setActivePhaseOrder] = useState<number>(5);
  const [isPlaying4D, setIsPlaying4D] = useState(false);

  useEffect(() => {
    if (!isPlaying4D) return;
    const timer = window.setInterval(() => {
      setActivePhaseOrder((prev) => {
        if (prev >= 5) {
          setIsPlaying4D(false);
          return 5;
        }
        return prev + 1;
      });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [isPlaying4D]);

  const scheduleRows = useMemo(
    () => buildBimScheduleRows(sheets, classifications, items, levels),
    [sheets, classifications, items, levels]
  );

  const sortedLevels = useMemo(
    () => [...levels].sort((a, b) => a.elevationM - b.elevationM),
    [levels]
  );

  const uniqueIfcClasses = useMemo(() => {
    const s = new Set<string>();
    scheduleRows.forEach((r) => s.add(r.ifcClass));
    return Array.from(s).sort();
  }, [scheduleRows]);

  const clashCounts = useMemo(() => {
    let hard = 0;
    let warning = 0;
    let info = 0;
    let resolved = 0;
    for (const c of clashes) {
      if (resolvedClashIds.has(c.id)) {
        resolved++;
        continue;
      }
      if (c.severity === 'hard') hard++;
      else if (c.severity === 'warning') warning++;
      else info++;
    }
    return { hard, warning, info, resolved, totalOpen: hard + warning + info };
  }, [clashes, resolvedClashIds]);

  const filteredClashes = useMemo(() => {
    return clashes.filter((c) => {
      const isRes = resolvedClashIds.has(c.id);
      if (clashStatusFilter === 'open' && isRes) return false;
      if (clashStatusFilter === 'resolved' && !isRes) return false;
      if (clashSeverityFilter !== 'all' && c.severity !== clashSeverityFilter) return false;
      if (clashCategoryFilter !== 'all' && c.category !== clashCategoryFilter) return false;
      return true;
    });
  }, [clashes, resolvedClashIds, clashStatusFilter, clashSeverityFilter, clashCategoryFilter]);

  const filteredScheduleRows = useMemo(() => {
    const q = schedSearch.trim().toLowerCase();
    return scheduleRows.filter((r) => {
      if (schedLevelId !== 'all' && r.level?.id !== schedLevelId) return false;
      if (schedDiscipline !== 'all' && r.discipline !== schedDiscipline) return false;
      if (schedIfcClass !== 'all' && r.ifcClass !== schedIfcClass) return false;
      if (q) {
        const hay = `${r.ifcClass} ${r.item.memberMark || ''} ${r.item.label} ${r.level?.name || ''} ${r.zone} ${r.phase}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scheduleRows, schedLevelId, schedDiscipline, schedIfcClass, schedSearch]);

  const scheduleTotals = useMemo(() => {
    return filteredScheduleRows.reduce(
      (acc, r) => {
        acc.count += 1;
        acc.volumeM3 += r.volumeM3;
        acc.areaM2 += r.areaM2;
        acc.lengthM += r.lengthM;
        acc.formworkM2 += r.formworkM2;
        return acc;
      },
      { count: 0, volumeM3: 0, areaM2: 0, lengthM: 0, formworkM2: 0 }
    );
  }, [filteredScheduleRows]);

  // 4D Timeline stats
  const phaseStats = useMemo(() => {
    const map = new Map<
      BimPhase,
      { phase: BimPhase; count: number; volumeM3: number; areaM2: number; lengthM: number }
    >();
    for (const p of ORDERED_PHASES) {
      map.set(p, { phase: p, count: 0, volumeM3: 0, areaM2: 0, lengthM: 0 });
    }
    for (const r of scheduleRows) {
      const bucket = map.get(r.phase);
      if (bucket) {
        bucket.count += 1;
        bucket.volumeM3 += r.volumeM3;
        bucket.areaM2 += r.areaM2;
        bucket.lengthM += r.lengthM;
      }
    }
    let cumCount = 0;
    let cumVol = 0;
    const totalCount = Math.max(1, scheduleRows.length);
    const totalVol = Math.max(0.001, scheduleRows.reduce((s, r) => s + r.volumeM3, 0));

    return ORDERED_PHASES.slice(0, 6).map((p) => {
      const b = map.get(p)!;
      cumCount += b.count;
      cumVol += b.volumeM3;
      return {
        ...b,
        order: BIM_PHASE_META[p].order,
        label: BIM_PHASE_META[p].label,
        color: BIM_PHASE_META[p].color,
        description: BIM_PHASE_META[p].description,
        cumCount,
        cumVol,
        pctCount: (cumCount / totalCount) * 100,
        pctVol: totalVol > 0.01 ? (cumVol / totalVol) * 100 : (cumCount / totalCount) * 100,
      };
    });
  }, [scheduleRows]);

  // Group items by level -> discipline for the IFC tree
  const treeByLevel = useMemo(() => {
    const grouped = new Map<string, Map<BimDiscipline, typeof scheduleRows>>();
    for (const r of scheduleRows) {
      const lvlId = r.level?.id || sortedLevels[0]?.id || 'unassigned';
      if (!grouped.has(lvlId)) grouped.set(lvlId, new Map());
      const dMap = grouped.get(lvlId)!;
      if (!dMap.has(r.discipline)) dMap.set(r.discipline, []);
      dMap.get(r.discipline)!.push(r);
    }
    return grouped;
  }, [scheduleRows, sortedLevels]);

  const toggleNode = (key: string) =>
    setExpandedNodes((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-[#161B22] text-[#E2E8F0] overflow-hidden">
      {/* Top BIM Hub Header */}
      <div className="px-4 py-2.5 bg-[#1D232B] border-b border-[#0E1216] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded bg-[#2563EB] flex items-center justify-center text-white shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-white tracking-tight truncate">
              BIM Coordination Hub — {projectName}
            </h1>
            <p className="text-[11px] text-[#9AA6B6] font-mono-tabular">
              {levels.length} Levels · {items.length} IFC4 Elements ·{' '}
              <span className={clashCounts.hard > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {clashCounts.hard} Hard Clashes
              </span>
              {clashCounts.warning > 0 ? ` · ${clashCounts.warning} Warnings` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => onPreviewIn3D({ colorMode: 'discipline', maxPhaseOrder: null })}
            className="px-2.5 py-1.5 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-[#E2E8F0] rounded flex items-center gap-1.5 transition-colors"
          >
            <Box className="w-3.5 h-3.5 text-sky-400" />
            <span>Federated 3D</span>
          </button>
          <button
            type="button"
            onClick={() => exportBimScheduleCsv(projectName, filteredScheduleRows)}
            disabled={filteredScheduleRows.length === 0}
            className="px-2.5 py-1.5 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] disabled:opacity-40 border border-[#3E4C5E] text-[#E2E8F0] rounded flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Schedule CSV</span>
          </button>
          <button
            type="button"
            onClick={onExportIfc4}
            className="px-3 py-1.5 text-[11px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export IFC4 (.ifc)</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="px-4 bg-[#1A2028] border-b border-[#2B3442] flex items-center gap-1 shrink-0 overflow-x-auto">
        {(
          [
            {
              id: 'levels',
              label: 'Levels & IFC Model Tree',
              icon: Layers,
              badge: String(levels.length),
            },
            {
              id: 'clashes',
              label: 'Clash Detection & QA',
              icon: ShieldAlert,
              badge: String(clashCounts.totalOpen),
              alert: clashCounts.hard > 0,
            },
            {
              id: 'schedules',
              label: 'IFC BIM Schedules',
              icon: Table2,
              badge: String(scheduleRows.length),
            },
            {
              id: 'timeline',
              label: '4D Construction Timeline',
              icon: Clock,
              badge: '6 Phases',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2.5 text-[11px] font-medium flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#38BDF8] text-white bg-[#222933]'
                  : 'border-transparent text-[#9AA6B6] hover:text-white hover:bg-[#1F2630]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              <span
                className={`font-mono-tabular text-[10px] ${
                  'alert' in tab && tab.alert
                    ? 'text-rose-400 font-semibold'
                    : active
                    ? 'text-sky-300'
                    : 'text-[#6D7A8C]'
                }`}
              >
                ({tab.badge})
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {subTab === 'levels' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 max-w-[1600px] mx-auto">
            {/* Left 7 cols: Building Levels Manager + Project IFC Metadata */}
            <div className="xl:col-span-7 space-y-4">
              {/* Building Levels Card */}
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#2D3644] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold text-white">
                      Building Levels &amp; Storey Datums
                    </h2>
                    <p className="text-[11px] text-[#8F9BAE]">
                      Map 2D sheets to floor elevations for federated multi-storey 3D BIM &amp; IFC4 export.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onAddLevel}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Level</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-[#232A34] text-[#9AA6B6] border-b border-[#2D3644]">
                      <tr>
                        <th className="py-2 px-2.5 w-8 text-center">3D</th>
                        <th className="py-2 px-2">Level Name</th>
                        <th className="py-2 px-2 w-16">Code</th>
                        <th className="py-2 px-2 w-24 text-right">Elev (m)</th>
                        <th className="py-2 px-2 w-24 text-right">Height (m)</th>
                        <th className="py-2 px-2 min-w-[140px]">Linked Plan Sheet</th>
                        <th className="py-2 px-2 w-16 text-right">Elems</th>
                        <th className="py-2 px-2.5 w-20 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#28313E]">
                      {sortedLevels.map((lvl) => {
                        const lvlCount = scheduleRows.filter((r) => r.level?.id === lvl.id).length;
                        return (
                          <tr key={lvl.id} className="hover:bg-[#232A34]/70">
                            <td className="py-1.5 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateLevel(lvl.id, { visible: !lvl.visible })
                                }
                                title={lvl.visible ? 'Hide level in 3D' : 'Show level in 3D'}
                                className={`p-1 rounded transition-colors ${
                                  lvl.visible
                                    ? 'text-sky-400 hover:bg-[#2E3A4B]'
                                    : 'text-[#5A6778] hover:text-[#9AA6B6]'
                                }`}
                              >
                                {lvl.visible ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: lvl.color || '#38BDF8' }}
                                />
                                <input
                                  type="text"
                                  value={lvl.name}
                                  onChange={(e) =>
                                    onUpdateLevel(lvl.id, { name: e.target.value })
                                  }
                                  className="w-full min-w-[100px] bg-transparent border border-transparent hover:border-[#3E4C5E] focus:border-[#38BDF8] focus:bg-[#161B22] rounded px-1.5 py-0.5 text-white outline-none"
                                />
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={lvl.code}
                                maxLength={6}
                                onChange={(e) =>
                                  onUpdateLevel(lvl.id, { code: e.target.value.toUpperCase() })
                                }
                                className="w-14 font-mono-tabular uppercase bg-transparent border border-transparent hover:border-[#3E4C5E] focus:border-[#38BDF8] focus:bg-[#161B22] rounded px-1 py-0.5 text-[#CBD5E1] outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                step="0.1"
                                value={lvl.elevationM}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (Number.isFinite(v)) {
                                    onUpdateLevel(lvl.id, { elevationM: Number(v.toFixed(2)) });
                                  }
                                }}
                                className="w-20 text-right font-mono-tabular bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded px-1.5 py-0.5 text-white outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                step="0.1"
                                min="0.5"
                                max="20"
                                value={lvl.storeyHeightM}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (Number.isFinite(v) && v >= 0.5) {
                                    onUpdateLevel(lvl.id, { storeyHeightM: Number(v.toFixed(2)) });
                                  }
                                }}
                                className="w-20 text-right font-mono-tabular bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded px-1.5 py-0.5 text-white outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={lvl.sheetId || ''}
                                onChange={(e) =>
                                  onUpdateLevel(lvl.id, {
                                    sheetId: e.target.value || undefined,
                                  })
                                }
                                className="w-full bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded px-1.5 py-0.5 text-[#CBD5E1] outline-none"
                              >
                                <option value="">— No Sheet —</option>
                                {sheets.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.sheetCode} — {s.title}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono-tabular text-[#CBD5E1]">
                              {lvlCount}
                            </td>
                            <td className="py-1.5 px-2.5">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => onDuplicateLevelElements(lvl.id)}
                                  disabled={!lvl.sheetId || lvlCount === 0}
                                  title="Duplicate this level & copy its structural elements to a new storey above"
                                  className="p-1 text-[#9AA6B6] hover:text-sky-400 disabled:opacity-30 rounded hover:bg-[#2E3A4B]"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteLevel(lvl.id)}
                                  disabled={levels.length <= 1}
                                  title="Delete level"
                                  className="p-1 text-[#9AA6B6] hover:text-rose-400 disabled:opacity-30 rounded hover:bg-[#2E3A4B]"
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

              {/* Project IFC Metadata Card */}
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-semibold text-white">
                      IFC4 Project Metadata Header
                    </h2>
                    <p className="text-[11px] text-[#8F9BAE]">
                      Written into `IFCPROJECT`, `IFCSITE`, `IFCBUILDING` and ISO 10303-21 STEP header.
                    </p>
                  </div>
                  <span className="font-mono-tabular text-[10px] text-sky-400">IFC4 · CoordinationView</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">Site Name</label>
                    <input
                      type="text"
                      value={bimSettings.siteName}
                      onChange={(e) => onUpdateBimSettings({ siteName: e.target.value })}
                      className="w-full px-2 py-1 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">Building Name</label>
                    <input
                      type="text"
                      value={bimSettings.buildingName}
                      onChange={(e) => onUpdateBimSettings({ buildingName: e.target.value })}
                      className="w-full px-2 py-1 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">Project Number</label>
                    <input
                      type="text"
                      value={bimSettings.projectNumber}
                      onChange={(e) => onUpdateBimSettings({ projectNumber: e.target.value })}
                      className="w-full px-2 py-1 font-mono-tabular bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">BIM Author</label>
                    <input
                      type="text"
                      value={bimSettings.author}
                      onChange={(e) => onUpdateBimSettings({ author: e.target.value })}
                      className="w-full px-2 py-1 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">Organization</label>
                    <input
                      type="text"
                      value={bimSettings.organization}
                      onChange={(e) => onUpdateBimSettings({ organization: e.target.value })}
                      className="w-full px-2 py-1 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8F9BAE] mb-1">Default LOD</label>
                    <select
                      value={bimSettings.defaultLod}
                      onChange={(e) =>
                        onUpdateBimSettings({ defaultLod: e.target.value as BimLod })
                      }
                      className="w-full px-2 py-1 font-mono-tabular bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                    >
                      {LOD_OPTIONS.map((l) => (
                        <option key={l} value={l}>
                          LOD {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Right 5 cols: IFC Spatial Hierarchy Tree */}
            <div className="xl:col-span-5 bg-[#1D232B] border border-[#2D3644] rounded-md flex flex-col max-h-[680px]">
              <div className="px-3.5 py-2.5 border-b border-[#2D3644] flex items-center justify-between shrink-0">
                <div>
                  <h2 className="text-xs font-semibold text-white">IFC Spatial Model Tree</h2>
                  <p className="text-[11px] text-[#8F9BAE]">
                    Click any element to jump straight to 2D plan or 3D model.
                  </p>
                </div>
                <span className="font-mono-tabular text-[10px] text-[#9AA6B6]">
                  {scheduleRows.length} nodes
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-2 text-[11px] space-y-0.5 select-none">
                {/* IfcProject */}
                <button
                  type="button"
                  onClick={() => toggleNode('project')}
                  className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-[#252E3A] text-left font-semibold text-white"
                >
                  {expandedNodes.project ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#8F9BAE]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#8F9BAE]" />
                  )}
                  <span className="font-mono-tabular text-[10px] text-sky-400">IfcProject</span>
                  <span className="truncate">{projectName}</span>
                </button>

                {expandedNodes.project && (
                  <div className="pl-4 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => toggleNode('site')}
                      className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-[#252E3A] text-left text-[#CBD5E1]"
                    >
                      {expandedNodes.site ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#8F9BAE]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#8F9BAE]" />
                      )}
                      <span className="font-mono-tabular text-[10px] text-emerald-400">IfcSite</span>
                      <span className="truncate">{bimSettings.siteName}</span>
                    </button>

                    {expandedNodes.site && (
                      <div className="pl-4 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => toggleNode('building')}
                          className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-[#252E3A] text-left text-[#CBD5E1]"
                        >
                          {expandedNodes.building ? (
                            <ChevronDown className="w-3.5 h-3.5 text-[#8F9BAE]" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-[#8F9BAE]" />
                          )}
                          <span className="font-mono-tabular text-[10px] text-amber-400">
                            IfcBuilding
                          </span>
                          <span className="truncate">{bimSettings.buildingName}</span>
                        </button>

                        {expandedNodes.building && (
                          <div className="pl-4 space-y-1">
                            {sortedLevels.map((lvl) => {
                              const dMap = treeByLevel.get(lvl.id);
                              const totalLvl = dMap
                                ? Array.from(dMap.values()).reduce((s, a) => s + a.length, 0)
                                : 0;
                              const isOpen = !!expandedNodes[`lvl-${lvl.id}`];
                              return (
                                <div key={lvl.id}>
                                  <button
                                    type="button"
                                    onClick={() => toggleNode(`lvl-${lvl.id}`)}
                                    className="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[#252E3A] text-left"
                                  >
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      {isOpen ? (
                                        <ChevronDown className="w-3.5 h-3.5 text-[#8F9BAE]" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5 text-[#8F9BAE]" />
                                      )}
                                      <span
                                        className="w-2 h-2 rounded-xs shrink-0"
                                        style={{ backgroundColor: lvl.color || '#38BDF8' }}
                                      />
                                      <span className="text-white font-medium truncate">
                                        {lvl.name}
                                      </span>
                                      <span className="font-mono-tabular text-[10px] text-[#8F9BAE]">
                                        {lvl.elevationM >= 0 ? `+${lvl.elevationM.toFixed(2)}` : lvl.elevationM.toFixed(2)}m
                                      </span>
                                    </span>
                                    <span className="font-mono-tabular text-[10px] text-[#6D7A8C]">
                                      {totalLvl}
                                    </span>
                                  </button>

                                  {isOpen && dMap && (
                                    <div className="pl-5 space-y-0.5 mt-0.5">
                                      {Array.from(dMap.entries()).map(([disc, rows]) => {
                                        const dKey = `d-${lvl.id}-${disc}`;
                                        const dOpen = !!expandedNodes[dKey];
                                        const meta = BIM_DISCIPLINE_META[disc];
                                        return (
                                          <div key={dKey}>
                                            <button
                                              type="button"
                                              onClick={() => toggleNode(dKey)}
                                              className="w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded hover:bg-[#252E3A] text-left"
                                            >
                                              <span className="flex items-center gap-1.5">
                                                {dOpen ? (
                                                  <ChevronDown className="w-3 h-3 text-[#8F9BAE]" />
                                                ) : (
                                                  <ChevronRight className="w-3 h-3 text-[#8F9BAE]" />
                                                )}
                                                <span
                                                  className="font-mono-tabular text-[10px] font-semibold"
                                                  style={{ color: meta.color }}
                                                >
                                                  {meta.short}
                                                </span>
                                                <span className="text-[#CBD5E1]">{meta.label}</span>
                                              </span>
                                              <span className="font-mono-tabular text-[10px] text-[#6D7A8C]">
                                                {rows.length}
                                              </span>
                                            </button>

                                            {dOpen && (
                                              <div className="pl-5 space-y-0.5 mt-0.5">
                                                {rows.slice(0, 60).map((r) => (
                                                  <div
                                                    key={r.item.id}
                                                    className="flex items-center justify-between gap-2 px-1.5 py-0.5 rounded hover:bg-[#2A3444] group"
                                                  >
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        onOpenItemIn2D(r.item.id, r.item.sheetId)
                                                      }
                                                      className="min-w-0 flex-1 text-left truncate text-[#CBD5E1] hover:text-white"
                                                    >
                                                      <span className="font-mono-tabular text-[10px] text-[#8F9BAE] mr-1.5">
                                                        {r.ifcClass}
                                                      </span>
                                                      <span>
                                                        {r.item.memberMark
                                                          ? `${r.item.memberMark} · ${r.item.label}`
                                                          : r.item.label}
                                                      </span>
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        onPreviewIn3D({
                                                          colorMode: 'discipline',
                                                          itemId: r.item.id,
                                                        })
                                                      }
                                                      className="opacity-0 group-hover:opacity-100 text-[10px] text-sky-400 hover:text-sky-300 shrink-0"
                                                    >
                                                      3D
                                                    </button>
                                                  </div>
                                                ))}
                                                {rows.length > 60 && (
                                                  <div className="px-1.5 py-0.5 text-[10px] text-[#6D7A8C]">
                                                    +{rows.length - 60} more in schedule view
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'clashes' && (
          <div className="max-w-[1400px] mx-auto space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md px-3.5 py-2.5">
                <div className="text-[11px] text-[#8F9BAE]">Hard Clashes</div>
                <div className="text-xl font-mono-tabular font-semibold text-rose-400 mt-0.5">
                  {clashCounts.hard}
                </div>
              </div>
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md px-3.5 py-2.5">
                <div className="text-[11px] text-[#8F9BAE]">Warnings</div>
                <div className="text-xl font-mono-tabular font-semibold text-amber-400 mt-0.5">
                  {clashCounts.warning}
                </div>
              </div>
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md px-3.5 py-2.5">
                <div className="text-[11px] text-[#8F9BAE]">Model QA Info</div>
                <div className="text-xl font-mono-tabular font-semibold text-sky-400 mt-0.5">
                  {clashCounts.info}
                </div>
              </div>
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md px-3.5 py-2.5">
                <div className="text-[11px] text-[#8F9BAE]">Resolved Issues</div>
                <div className="text-xl font-mono-tabular font-semibold text-emerald-400 mt-0.5">
                  {clashCounts.resolved}
                </div>
              </div>
            </div>

            {/* Filter & Re-run Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1D232B] border border-[#2D3644] rounded-md px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <select
                  value={clashStatusFilter}
                  onChange={(e) =>
                    setClashStatusFilter(e.target.value as 'all' | 'open' | 'resolved')
                  }
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="open">Open Issues</option>
                  <option value="resolved">Resolved Only</option>
                  <option value="all">All Issues</option>
                </select>
                <select
                  value={clashSeverityFilter}
                  onChange={(e) =>
                    setClashSeverityFilter(e.target.value as 'all' | ClashSeverity)
                  }
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="all">All Severities</option>
                  <option value="hard">Hard Clashes</option>
                  <option value="warning">Warnings</option>
                  <option value="info">QA Info</option>
                </select>
                <select
                  value={clashCategoryFilter}
                  onChange={(e) => setClashCategoryFilter(e.target.value)}
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="all">All Disciplines</option>
                  <option value="STR × STR">STR × STR</option>
                  <option value="STR × ARC">STR × ARC</option>
                  <option value="STR × MEP">STR × MEP</option>
                  <option value="ARC × MEP">ARC × MEP</option>
                  <option value="Opening Host">Opening Host</option>
                  <option value="Model QA">Model QA</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPreviewIn3D({ colorMode: 'clash', maxPhaseOrder: null })}
                  className="px-2.5 py-1 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-white rounded flex items-center gap-1.5"
                >
                  <Box className="w-3.5 h-3.5 text-rose-400" />
                  <span>Highlight Clashes in 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRerunClashes();
                    setClashCheckNonce((n) => n + 1);
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-run Check{clashCheckNonce > 0 ? ` (${clashCheckNonce})` : ''}</span>
                </button>
              </div>
            </div>

            {/* Issues List */}
            {filteredClashes.length === 0 ? (
              <div className="bg-[#1D232B] border border-[#2D3644] rounded-md p-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                <div className="text-sm font-medium text-white">No matching coordination issues</div>
                <p className="text-xs text-[#8F9BAE] mt-1">
                  {items.length === 0
                    ? 'Draw structural, architectural, or MEP members on a sheet to run clash detection.'
                    : 'All checks matching the current filter are clear.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredClashes.map((issue) => {
                  const isResolved = resolvedClashIds.has(issue.id);
                  const sevColor =
                    issue.severity === 'hard'
                      ? 'text-rose-400'
                      : issue.severity === 'warning'
                      ? 'text-amber-400'
                      : 'text-sky-400';
                  const SevIcon =
                    issue.severity === 'hard'
                      ? ShieldAlert
                      : issue.severity === 'warning'
                      ? AlertTriangle
                      : Info;
                  return (
                    <div
                      key={issue.id}
                      className={`bg-[#1D232B] border border-[#2D3644] rounded-md p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isResolved ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <SevIcon className={`w-4 h-4 shrink-0 ${sevColor}`} />
                          <span className="font-mono-tabular font-semibold text-[#9AA6B6]">
                            {issue.code}
                          </span>
                          <span className={`font-semibold uppercase text-[10px] ${sevColor}`}>
                            {issue.severity}
                          </span>
                          <span className="text-[#6D7A8C]">·</span>
                          <span className="text-[#CBD5E1]">{issue.category}</span>
                          {issue.overlapVolumeM3 !== undefined && issue.overlapVolumeM3 > 0 && (
                            <>
                              <span className="text-[#6D7A8C]">·</span>
                              <span className="font-mono-tabular text-rose-300">
                                {issue.overlapVolumeM3.toFixed(3)} m³ overlap
                              </span>
                            </>
                          )}
                          {issue.location && (
                            <>
                              <span className="text-[#6D7A8C]">·</span>
                              <span className="font-mono-tabular text-[#8F9BAE] flex items-center gap-0.5">
                                <MapPin className="w-3 h-3" />
                                ({issue.location.xM.toFixed(1)}, {issue.location.zM.toFixed(1)},{' '}
                                {issue.location.yM.toFixed(1)}m)
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white">{issue.title}</div>
                        <p className="text-[11px] text-[#9AA6B6]">{issue.description}</p>
                        <p className="text-[11px] text-sky-300/90">
                          Recommendation: {issue.recommendation}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {issue.itemIds.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenItemIn2D(issue.itemIds[0], issue.sheetId)}
                              className="px-2.5 py-1 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-white rounded"
                            >
                              Open in 2D
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onPreviewIn3D({
                                  colorMode: 'clash',
                                  itemId: issue.itemIds[0],
                                  maxPhaseOrder: null,
                                })
                              }
                              className="px-2.5 py-1 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-sky-300 rounded"
                            >
                              View in 3D
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleClashResolved(issue.id)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                            isResolved
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                              : 'bg-[#161B22] border-[#3E4C5E] text-[#CBD5E1] hover:text-white'
                          }`}
                        >
                          {isResolved ? 'Resolved' : 'Mark Resolved'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {subTab === 'schedules' && (
          <div className="max-w-[1600px] mx-auto space-y-3">
            {/* Schedule Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1D232B] border border-[#2D3644] rounded-md px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7E8A9B] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={schedSearch}
                    onChange={(e) => setSchedSearch(e.target.value)}
                    placeholder="Filter mark, IFC class, zone..."
                    className="pl-7 pr-2.5 py-1 w-56 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded text-white outline-none"
                  />
                </div>
                <select
                  value={schedLevelId}
                  onChange={(e) => setSchedLevelId(e.target.value)}
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="all">All Levels</option>
                  {sortedLevels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
                <select
                  value={schedDiscipline}
                  onChange={(e) =>
                    setSchedDiscipline(e.target.value as 'all' | BimDiscipline)
                  }
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="all">All Disciplines</option>
                  {(Object.keys(BIM_DISCIPLINE_META) as BimDiscipline[]).map((d) => (
                    <option key={d} value={d}>
                      {d} — {BIM_DISCIPLINE_META[d].label}
                    </option>
                  ))}
                </select>
                <select
                  value={schedIfcClass}
                  onChange={(e) => setSchedIfcClass(e.target.value)}
                  className="bg-[#161B22] border border-[#343E4D] rounded px-2 py-1 text-white outline-none"
                >
                  <option value="all">All IFC Classes</option>
                  {uniqueIfcClasses.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-3 font-mono-tabular text-[11px] text-[#CBD5E1]">
                <span>{scheduleTotals.count} elems</span>
                <span>{scheduleTotals.volumeM3.toFixed(2)} m³</span>
                <span>{scheduleTotals.areaM2.toFixed(1)} m²</span>
                <span>{scheduleTotals.formworkM2.toFixed(1)} m² fw</span>
              </div>
            </div>

            {/* Editable Schedule Table */}
            <div className="bg-[#1D232B] border border-[#2D3644] rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#232A34] text-[#9AA6B6] border-b border-[#2D3644]">
                    <tr>
                      <th className="py-2 px-2.5">Mark</th>
                      <th className="py-2 px-2">IFC Class</th>
                      <th className="py-2 px-2">Element</th>
                      <th className="py-2 px-2">Level</th>
                      <th className="py-2 px-2">Disc</th>
                      <th className="py-2 px-2">Phase</th>
                      <th className="py-2 px-2">LOD</th>
                      <th className="py-2 px-2">Fire Rating</th>
                      <th className="py-2 px-2">Zone</th>
                      <th className="py-2 px-2">Dimensions</th>
                      <th className="py-2 px-2 text-right">Vol (m³)</th>
                      <th className="py-2 px-2.5 text-right">Area (m²)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#28313E]">
                    {filteredScheduleRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-10 text-center text-[#8F9BAE]">
                          No BIM elements match the active filters.
                        </td>
                      </tr>
                    ) : (
                      filteredScheduleRows.map((r) => (
                        <tr key={r.item.id} className="hover:bg-[#232A34]/70">
                          <td className="py-1.5 px-2.5 font-mono-tabular font-semibold text-white">
                            <button
                              type="button"
                              onClick={() => onOpenItemIn2D(r.item.id, r.item.sheetId)}
                              className="hover:text-sky-400"
                              title={`GlobalId: ${r.ifcGlobalId}`}
                            >
                              {r.item.memberMark || '—'}
                            </button>
                          </td>
                          <td className="py-1.5 px-2 font-mono-tabular text-sky-300">
                            {r.ifcClass}
                          </td>
                          <td className="py-1.5 px-2 text-[#E2E8F0] max-w-[180px] truncate">
                            {r.item.label}
                          </td>
                          <td className="py-1.5 px-2 text-[#CBD5E1] whitespace-nowrap">
                            {r.level ? `${r.level.code} (${r.level.elevationM.toFixed(1)}m)` : '—'}
                          </td>
                          <td className="py-1.5 px-2">
                            <span
                              className="font-mono-tabular font-semibold"
                              style={{ color: BIM_DISCIPLINE_META[r.discipline].color }}
                            >
                              {r.discipline}
                            </span>
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              value={r.phase}
                              onChange={(e) =>
                                onUpdateItemBim(r.item.id, { phase: e.target.value as BimPhase })
                              }
                              className="bg-[#161B22] border border-[#343E4D] rounded px-1.5 py-0.5 text-[10px] text-white outline-none"
                            >
                              {ORDERED_PHASES.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              value={r.lod}
                              onChange={(e) =>
                                onUpdateItemBim(r.item.id, { lod: e.target.value as BimLod })
                              }
                              className="bg-[#161B22] border border-[#343E4D] rounded px-1 py-0.5 font-mono-tabular text-[10px] text-white outline-none"
                            >
                              {LOD_OPTIONS.map((l) => (
                                <option key={l} value={l}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={r.fireRating}
                              placeholder="REI 90"
                              onChange={(e) =>
                                onUpdateItemBim(r.item.id, { fireRating: e.target.value })
                              }
                              className="w-20 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded px-1.5 py-0.5 text-[10px] text-white outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={r.zone}
                              placeholder="Zone A"
                              onChange={(e) =>
                                onUpdateItemBim(r.item.id, { zone: e.target.value })
                              }
                              className="w-20 bg-[#161B22] border border-[#343E4D] focus:border-[#38BDF8] rounded px-1.5 py-0.5 text-[10px] text-white outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-2 font-mono-tabular text-[#9AA6B6] whitespace-nowrap">
                            {r.dimensionsText}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular text-white">
                            {r.volumeM3 > 0 ? r.volumeM3.toFixed(2) : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular text-[#CBD5E1]">
                            {r.areaM2 > 0 ? r.areaM2.toFixed(2) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'timeline' && (
          <div className="max-w-[1400px] mx-auto space-y-4">
            {/* Playback Controls */}
            <div className="bg-[#1D232B] border border-[#2D3644] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (isPlaying4D) {
                      setIsPlaying4D(false);
                    } else {
                      if (activePhaseOrder >= 5) setActivePhaseOrder(0);
                      setIsPlaying4D(true);
                    }
                  }}
                  className="px-3 py-1.5 text-[11px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center gap-1.5"
                >
                  {isPlaying4D ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying4D ? 'Pause' : 'Play Sequence'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying4D(false);
                    setActivePhaseOrder(5);
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-[#E2E8F0] rounded"
                >
                  Show All Phases
                </button>
                <span className="text-[11px] text-[#9AA6B6] font-mono-tabular ml-1">
                  Stage {activePhaseOrder + 1} / 6 —{' '}
                  <span className="text-white font-semibold">
                    {phaseStats[activePhaseOrder]?.label || 'Finishes'}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  onPreviewIn3D({
                    colorMode: 'phase',
                    maxPhaseOrder: activePhaseOrder >= 5 ? null : activePhaseOrder,
                  })
                }
                className="px-3 py-1.5 text-[11px] font-semibold bg-[#28313E] hover:bg-[#334155] border border-[#3E4C5E] text-sky-300 rounded flex items-center gap-1.5"
              >
                <Box className="w-3.5 h-3.5" />
                <span>Preview Stage in 3D</span>
              </button>
            </div>

            {/* Scrubber */}
            <div className="bg-[#1D232B] border border-[#2D3644] rounded-md p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white">Construction Phase Scrubber</span>
                <span className="font-mono-tabular text-sky-400">
                  {phaseStats[activePhaseOrder]?.pctVol.toFixed(0) ?? 100}% Cumulative Volume
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={1}
                value={activePhaseOrder}
                onChange={(e) => {
                  setIsPlaying4D(false);
                  setActivePhaseOrder(Number(e.target.value));
                }}
                className="w-full accent-[#38BDF8] cursor-pointer"
              />
              <div className="grid grid-cols-6 gap-1 text-[10px] text-[#8F9BAE]">
                {phaseStats.map((ps) => (
                  <button
                    key={ps.phase}
                    type="button"
                    onClick={() => {
                      setIsPlaying4D(false);
                      setActivePhaseOrder(ps.order);
                    }}
                    className={`text-left truncate transition-colors ${
                      ps.order <= activePhaseOrder ? 'text-white font-medium' : ''
                    }`}
                  >
                    {ps.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Pure SVG Cumulative S-Curve */}
            <div className="bg-[#1D232B] border border-[#2D3644] rounded-md p-3.5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-white">Cumulative Progress S-Curve</h3>
                <span className="font-mono-tabular text-[10px] text-[#8F9BAE]">
                  Solid: Concrete Volume % · Dashed: Element Count %
                </span>
              </div>
              <svg viewBox="0 0 640 160" className="w-full h-40">
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = 135 - pct * 1.15;
                  return (
                    <g key={pct}>
                      <line
                        x1="40"
                        y1={y}
                        x2="620"
                        y2={y}
                        stroke="#2D3644"
                        strokeWidth="1"
                        strokeDasharray={pct === 0 ? undefined : '3 3'}
                      />
                      <text
                        x="34"
                        y={y + 3}
                        fill="#7E8A9B"
                        fontSize="9"
                        textAnchor="end"
                        fontFamily="monospace"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}
                {/* Active phase indicator band */}
                <rect
                  x={40 + activePhaseOrder * 96.6}
                  y={18}
                  width={96.6}
                  height={117}
                  fill="#38BDF8"
                  fillOpacity="0.08"
                />
                {/* Volume S-curve */}
                <polyline
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  points={phaseStats
                    .map((ps, i) => `${88 + i * 96.6},${135 - ps.pctVol * 1.15}`)
                    .join(' ')}
                />
                {/* Count S-curve */}
                <polyline
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="1.8"
                  strokeDasharray="4 3"
                  points={phaseStats
                    .map((ps, i) => `${88 + i * 96.6},${135 - ps.pctCount * 1.15}`)
                    .join(' ')}
                />
                {phaseStats.map((ps, i) => {
                  const x = 88 + i * 96.6;
                  const yVol = 135 - ps.pctVol * 1.15;
                  return (
                    <g key={ps.phase}>
                      <circle
                        cx={x}
                        cy={yVol}
                        r={ps.order === activePhaseOrder ? 5 : 3.5}
                        fill={ps.color}
                        stroke="#161B22"
                        strokeWidth="1.5"
                      />
                      <text
                        x={x}
                        y="150"
                        fill={ps.order <= activePhaseOrder ? '#E2E8F0' : '#7E8A9B'}
                        fontSize="9"
                        textAnchor="middle"
                      >
                        {ps.label.split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Phase Breakdown Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {phaseStats.map((ps) => {
                const active = ps.order <= activePhaseOrder;
                return (
                  <button
                    key={ps.phase}
                    type="button"
                    onClick={() => {
                      setIsPlaying4D(false);
                      setActivePhaseOrder(ps.order);
                    }}
                    className={`text-left bg-[#1D232B] border rounded-md p-3 transition-colors ${
                      ps.order === activePhaseOrder
                        ? 'border-[#38BDF8]'
                        : active
                        ? 'border-[#334155]'
                        : 'border-[#262E3A] opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: ps.color }}
                        />
                        <span>{ps.label}</span>
                      </span>
                      <span className="font-mono-tabular text-[10px] text-[#8F9BAE]">
                        Phase {ps.order + 1}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8F9BAE] mt-1">{ps.description}</p>
                    <div className="mt-2.5 pt-2 border-t border-[#28313E] flex items-center justify-between font-mono-tabular text-[11px]">
                      <span className="text-[#CBD5E1]">{ps.count} elements</span>
                      <span className="text-white">
                        {ps.volumeM3 > 0
                          ? `${ps.volumeM3.toFixed(2)} m³`
                          : ps.areaM2 > 0
                          ? `${ps.areaM2.toFixed(1)} m²`
                          : `${ps.lengthM.toFixed(1)} m`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
