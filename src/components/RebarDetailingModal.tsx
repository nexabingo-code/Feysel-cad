import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Download,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  Sliders,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  isBeamComponentType,
  isRcDetailComponentType,
  ManualRebarLine,
  PlanSheet,
  RebarDetailConfig,
  RebarEntry,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  computeMemberRebarDetail,
  detailedLineToRebarEntry,
  getDefaultRebarDetail,
  MemberRebarDetailOutput,
  resolveItemComponentType,
} from '../utils/rebarDetailing';
import {
  buildContinuousGradeBeamFromItems,
  computeContinuousGradeBeamRebar,
  CONTINUOUS_GB_MEMBER_ID,
  ContinuousGradeBeamConfig,
  ContinuousGradeBeamOutput,
  reconcileContinuousGradeBeamWithPlan,
} from '../utils/continuousGradeBeam';
import { ContinuousGradeBeamPanel } from './ContinuousGradeBeamPanel';
import {
  buildSheetModelFromMember,
  RebarDetailingSheet,
} from './RebarDetailingSheet';

interface RebarDetailingModalProps {
  isOpen: boolean;
  onClose: () => void;
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  initialSelectedItemId: string | null;
  onApplyMemberRebarDetail: (
    itemId: string,
    detail: RebarDetailConfig,
    summaryText: string,
    newEntries: Array<Omit<RebarEntry, 'id'>>,
    skipHistory?: boolean
  ) => void;
  onApplyContinuousGradeBeam?: (
    memberItemIds: string[],
    summaryText: string,
    newEntries: Array<Omit<RebarEntry, 'id'>>
  ) => void;
  onAutoDetailAllRc: (scope?: 'sheet' | 'all') => number;
  onOpenCadExport: () => void;
}

const REBAR_DIAS = [8, 10, 12, 14, 16, 20, 24, 25, 32];
const LINK_DIAS = [6, 8, 10, 12];

function getTypeShortLabel(type: StructuralComponentType): string {
  switch (type) {
    case 'grade-beam':
      return 'Grade Beam';
    case 'intermediate-beam':
      return 'Int. Beam';
    case 'top-tie-beam':
      return 'Top Tie';
    case 'beam':
      return 'Floor Beam';
    case 'column':
      return 'Column';
    case 'footing':
      return 'Pad Footing';
    case 'shear-wall':
      return 'Shear Wall';
    case 'lift-core':
      return 'Lift Core';
    case 'stair':
      return 'Stair';
    case 'slab':
      return 'Slab';
    default:
      return 'RC Member';
  }
}

export const RebarDetailingModal: React.FC<RebarDetailingModalProps> = ({
  isOpen,
  onClose,
  sheets,
  activeSheet,
  classifications,
  items,
  rebarEntries,
  initialSelectedItemId,
  onApplyMemberRebarDetail,
  onApplyContinuousGradeBeam,
  onAutoDetailAllRc,
  onOpenCadExport,
}) => {
  const clsMap = useMemo(() => new Map(classifications.map((c) => [c.id, c])), [classifications]);
  const sheetMap = useMemo(() => new Map(sheets.map((s) => [s.id, s])), [sheets]);
  const sheetPpmMap = useMemo(
    () => new Map(sheets.map((s) => [s.id, s.pixelsPerMeter ?? null])),
    [sheets]
  );

  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');

  const rcItems = useMemo(() => {
    return items.filter((item) => {
      if (scope === 'sheet' && activeSheet && item.sheetId !== activeSheet.id) return false;
      const t = resolveItemComponentType(item, clsMap.get(item.classificationId));
      return isRcDetailComponentType(t);
    });
  }, [items, scope, activeSheet, clsMap]);

  const gradeBeamItems = useMemo(
    () =>
      rcItems.filter(
        (it) => resolveItemComponentType(it, clsMap.get(it.classificationId)) === 'grade-beam'
      ),
    [rcItems, clsMap]
  );
  const otherRcItems = useMemo(
    () =>
      rcItems.filter(
        (it) => resolveItemComponentType(it, clsMap.get(it.classificationId)) !== 'grade-beam'
      ),
    [rcItems, clsMap]
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showIndividualGb, setShowIndividualGb] = useState(false);
  const [draftDetail, setDraftDetail] = useState<RebarDetailConfig | null>(null);
  const [liveSync, setLiveSync] = useState(true);
  const [beamDiagramView, setBeamDiagramView] = useState<'sheet' | 'split'>('sheet');
  const [syncFlash, setSyncFlash] = useState<string | null>(null);
  const [cgbSyncFlash, setCgbSyncFlash] = useState<string | null>(null);
  const [batchFlash, setBatchFlash] = useState<string | null>(null);

  // Persisted Continuous Grade Beam manual config (per sheet or all-sheets scope)
  const cgbStorageKey = `feysel-cgb-${scope === 'sheet' && activeSheet ? activeSheet.id : 'all'}`;
  const planCgbConfig = useMemo(
    () =>
      buildContinuousGradeBeamFromItems(
        items,
        clsMap,
        sheetPpmMap,
        scope === 'sheet' && activeSheet ? activeSheet.id : null
      ),
    [items, clsMap, sheetPpmMap, scope, activeSheet]
  );

  const [cgbConfig, setCgbConfig] = useState<ContinuousGradeBeamConfig>(() => {
    try {
      const saved = window.localStorage.getItem(cgbStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ContinuousGradeBeamConfig;
        return reconcileContinuousGradeBeamWithPlan(parsed, planCgbConfig);
      }
    } catch {
      // ignore storage read error
    }
    return planCgbConfig;
  });

  useEffect(() => {
    if (!isOpen) return;
    let savedParsed: ContinuousGradeBeamConfig | null = null;
    try {
      const saved = window.localStorage.getItem(cgbStorageKey);
      if (saved) {
        savedParsed = JSON.parse(saved) as ContinuousGradeBeamConfig;
      }
    } catch {
      savedParsed = null;
    }
    const reconciled = reconcileContinuousGradeBeamWithPlan(savedParsed, planCgbConfig);
    setCgbConfig(reconciled);
    // Persist updated plan-synced spans so stale 3-span caches are cleared
    if (planCgbConfig.planSignature) {
      try {
        window.localStorage.setItem(cgbStorageKey, JSON.stringify(reconciled));
      } catch {
        // ignore quota error
      }
    }
  }, [isOpen, cgbStorageKey, planCgbConfig]);

  const handleUpdateCgbConfig = (next: ContinuousGradeBeamConfig) => {
    const withSig =
      !next.planSignature && planCgbConfig.planSignature
        ? { ...next, planSignature: planCgbConfig.planSignature }
        : next;
    setCgbConfig(withSig);
    try {
      window.localStorage.setItem(cgbStorageKey, JSON.stringify(withSig));
    } catch {
      // ignore quota error
    }
  };

  const handleReloadCgbFromPlan = () => {
    handleUpdateCgbConfig(planCgbConfig);
    setCgbSyncFlash(
      `Loaded ${planCgbConfig.spans.length} span${planCgbConfig.spans.length === 1 ? '' : 's'} from plan`
    );
    window.setTimeout(() => setCgbSyncFlash(null), 2600);
  };

  const cgbSheetId = activeSheet?.id || sheets[0]?.id || 'sheet-1';
  const cgbPreview = useMemo(
    () => computeContinuousGradeBeamRebar(cgbConfig, cgbSheetId),
    [cgbConfig, cgbSheetId]
  );
  const isCgbSynced = useMemo(
    () =>
      rebarEntries.some(
        (r) =>
          r.memberItemId === CONTINUOUS_GB_MEMBER_ID &&
          (!r.sheetId || scope === 'all' || r.sheetId === cgbSheetId)
      ),
    [rebarEntries, scope, cgbSheetId]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (initialSelectedItemId && items.some((i) => i.id === initialSelectedItemId)) {
      const target = items.find((i) => i.id === initialSelectedItemId);
      if (target) {
        const t = resolveItemComponentType(target, clsMap.get(target.classificationId));
        if (isRcDetailComponentType(t)) {
          if (activeSheet && target.sheetId !== activeSheet.id) {
            setScope('all');
          }
          // When clicking a grade beam, open the unified Continuous Grade Beam Studio automatically!
          setSelectedId(t === 'grade-beam' ? CONTINUOUS_GB_MEMBER_ID : target.id);
          return;
        }
      }
    }
    if (selectedId === CONTINUOUS_GB_MEMBER_ID) return;
    if (!selectedId || !rcItems.some((i) => i.id === selectedId)) {
      setSelectedId(
        gradeBeamItems.length > 0 ? CONTINUOUS_GB_MEMBER_ID : rcItems[0]?.id ?? CONTINUOUS_GB_MEMBER_ID
      );
    }
  }, [isOpen, initialSelectedItemId, items, rcItems, gradeBeamItems.length, activeSheet, clsMap, selectedId]);

  const activeItem = useMemo(
    () =>
      selectedId === CONTINUOUS_GB_MEMBER_ID
        ? null
        : items.find((i) => i.id === selectedId) ?? otherRcItems[0] ?? rcItems[0] ?? null,
    [items, selectedId, otherRcItems, rcItems]
  );

  const activeMemberType = useMemo(() => {
    if (!activeItem) return null;
    return resolveItemComponentType(activeItem, clsMap.get(activeItem.classificationId));
  }, [activeItem, clsMap]);

  useEffect(() => {
    if (!activeItem || !activeMemberType) {
      setDraftDetail(null);
      return;
    }
    setDraftDetail(
      getDefaultRebarDetail(
        activeMemberType,
        activeItem.dimensions?.rebarDetail,
        activeItem.reinforcementSummary
      )
    );
    // Only reset draft when switching to a different member or member type
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeItem?.id, activeMemberType]);

  const syncedMemberIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of rebarEntries) {
      if (r.memberItemId) set.add(r.memberItemId);
    }
    return set;
  }, [rebarEntries]);

  const computedDetail: MemberRebarDetailOutput | null = useMemo(() => {
    if (!activeItem || !draftDetail) return null;
    const sheet = sheetMap.get(activeItem.sheetId);
    const cls = clsMap.get(activeItem.classificationId);
    return computeMemberRebarDetail(activeItem, cls, sheet?.pixelsPerMeter ?? null, draftDetail);
  }, [activeItem, draftDetail, sheetMap, clsMap]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const pushLiveSync = (nextDraft: RebarDetailConfig) => {
    if (!liveSync || !activeItem) return;
    const sheet = sheetMap.get(activeItem.sheetId);
    const cls = clsMap.get(activeItem.classificationId);
    const out = computeMemberRebarDetail(activeItem, cls, sheet?.pixelsPerMeter ?? null, nextDraft);
    onApplyMemberRebarDetail(
      activeItem.id,
      out.detail,
      out.summaryText,
      out.lines.map(detailedLineToRebarEntry),
      true
    );
  };

  const updateDraft = (patch: Partial<RebarDetailConfig>) => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      pushLiveSync(next);
      return next;
    });
  };

  const ensureManualLinesFromCurrent = (prev: RebarDetailConfig): ManualRebarLine[] => {
    if (prev.manualMode && Array.isArray(prev.manualLines) && prev.manualLines.length > 0) {
      return prev.manualLines;
    }
    const lines = computedDetail?.lines || [];
    const defaultTimes = computedDetail?.dimensions.timesing || 1;
    return lines.map((ln, idx) => ({
      id: `ml-${Date.now()}-${idx}`,
      barMark: ln.barMark,
      roleLabel: ln.roleLabel,
      shapeCode: ln.shapeCode || '00',
      diameterMm: ln.diameterMm,
      spacingMm: ln.spacingMm ?? ln.barSpacingMm,
      barsPerMember: ln.barsPerMember ?? Math.max(1, Math.round(ln.numBars / defaultTimes)),
      memberCount: ln.memberCount ?? defaultTimes,
      shapeLengthM: ln.shapeLengthM,
      shapeDiagramText: ln.shapeDiagramText,
      legsMm: ln.legsMm ? { ...ln.legsMm } : undefined,
      notes: ln.notes,
    }));
  };

  const handleEnableManualMode = () => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const manualLines = ensureManualLinesFromCurrent(prev);
      const next: RebarDetailConfig = { ...prev, manualMode: true, manualLines };
      pushLiveSync(next);
      return next;
    });
  };

  const handleResetToAuto = () => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const next: RebarDetailConfig = { ...prev, manualMode: false, manualLines: undefined };
      pushLiveSync(next);
      return next;
    });
  };

  const handleUpdateManualLine = (lineId: string, patch: Partial<ManualRebarLine>) => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const base = ensureManualLinesFromCurrent(prev);
      const manualLines = base.map((ln) => (ln.id === lineId ? { ...ln, ...patch } : ln));
      const next: RebarDetailConfig = { ...prev, manualMode: true, manualLines };
      pushLiveSync(next);
      return next;
    });
  };

  const handleAddManualLine = () => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const base = ensureManualLinesFromCurrent(prev);
      const markPrefix = computedDetail?.memberMark || 'M1';
      const nextIdx = base.length + 1;
      const newLine: ManualRebarLine = {
        id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        barMark: `${markPrefix}-${String(nextIdx).padStart(2, '0')}`,
        roleLabel: 'Extra Bar',
        shapeCode: '00',
        diameterMm: 12,
        spacingMm: 200,
        barsPerMember: 4,
        memberCount: computedDetail?.dimensions.timesing || 1,
        shapeLengthM: 3.0,
        legsMm: { a: 3000 },
      };
      const next: RebarDetailConfig = {
        ...prev,
        manualMode: true,
        manualLines: [...base, newLine],
      };
      pushLiveSync(next);
      return next;
    });
  };

  const handleDeleteManualLine = (lineId: string) => {
    setDraftDetail((prev) => {
      if (!prev) return prev;
      const base = ensureManualLinesFromCurrent(prev);
      const remaining = base.filter((ln) => ln.id !== lineId);
      const next: RebarDetailConfig =
        remaining.length === 0
          ? { ...prev, manualMode: false, manualLines: undefined }
          : { ...prev, manualMode: true, manualLines: remaining };
      pushLiveSync(next);
      return next;
    });
  };

  const applyEc2Preset = (level: 'light' | 'standard' | 'heavy') => {
    if (!activeMemberType) return;
    const base = getDefaultRebarDetail(activeMemberType);
    if (isBeamComponentType(activeMemberType)) {
      if (level === 'light') {
        setDraftDetail({
          ...base,
          topBarCount: 2,
          topBarDiaMm: 14,
          bottomBarCount: 2,
          bottomBarDiaMm: 14,
          stirrupDiaMm: 8,
          stirrupSpacingMm: 180,
          stirrupLegs: 2,
        });
      } else if (level === 'standard') {
        setDraftDetail({
          ...base,
          topBarCount: 3,
          topBarDiaMm: 16,
          bottomBarCount: 3,
          bottomBarDiaMm: 16,
          stirrupDiaMm: 8,
          stirrupSpacingMm: 150,
          stirrupLegs: 2,
        });
      } else {
        setDraftDetail({
          ...base,
          topBarCount: 4,
          topBarDiaMm: 20,
          bottomBarCount: 4,
          bottomBarDiaMm: 20,
          stirrupDiaMm: 10,
          stirrupSpacingMm: 120,
          stirrupLegs: 4,
        });
      }
      return;
    }
    if (activeMemberType === 'column') {
      if (level === 'light') {
        setDraftDetail({
          ...base,
          bottomBarCount: 4,
          bottomBarDiaMm: 14,
          stirrupDiaMm: 8,
          stirrupSpacingMm: 180,
          stirrupLegs: 2,
        });
      } else if (level === 'standard') {
        setDraftDetail({
          ...base,
          bottomBarCount: 8,
          bottomBarDiaMm: 16,
          stirrupDiaMm: 8,
          stirrupSpacingMm: 150,
          stirrupLegs: 2,
        });
      } else {
        setDraftDetail({
          ...base,
          bottomBarCount: 12,
          bottomBarDiaMm: 20,
          stirrupDiaMm: 10,
          stirrupSpacingMm: 120,
          stirrupLegs: 4,
        });
      }
      return;
    }
    if (activeMemberType === 'footing') {
      setDraftDetail({
        ...base,
        coverMm: 50,
        meshBarDiaMm: level === 'light' ? 10 : level === 'standard' ? 12 : 16,
        meshSpacingMm: level === 'light' ? 180 : level === 'standard' ? 150 : 120,
      });
      return;
    }
    if (activeMemberType === 'shear-wall' || activeMemberType === 'lift-core') {
      updateDraft({
        manualMode: false,
        manualLines: undefined,
        coverMm: activeMemberType === 'lift-core' ? 35 : 30,
        meshBarDiaMm: level === 'light' ? 10 : level === 'standard' ? 12 : 16,
        meshSpacingMm: level === 'light' ? 200 : level === 'standard' ? 150 : 125,
        topMeshBarDiaMm: level === 'light' ? 8 : level === 'standard' ? 10 : 12,
        topMeshSpacingMm: level === 'light' ? 200 : level === 'standard' ? 200 : 150,
        bottomBarCount: activeMemberType === 'lift-core'
          ? level === 'light' ? 8 : level === 'standard' ? 12 : 16
          : level === 'light' ? 4 : level === 'standard' ? 8 : 12,
        bottomBarDiaMm: level === 'light' ? 12 : level === 'standard' ? 16 : 20,
      });
      return;
    }
    if (activeMemberType === 'stair') {
      updateDraft({
        manualMode: false,
        manualLines: undefined,
        coverMm: 25,
        meshBarDiaMm: level === 'light' ? 10 : level === 'standard' ? 12 : 14,
        meshSpacingMm: level === 'light' ? 180 : level === 'standard' ? 150 : 120,
        topMeshBarDiaMm: level === 'light' ? 8 : level === 'standard' ? 8 : 10,
        topMeshSpacingMm: level === 'light' ? 200 : level === 'standard' ? 200 : 150,
      });
      return;
    }
    // Slab
    updateDraft({
      manualMode: false,
      manualLines: undefined,
      coverMm: 25,
      meshBarDiaMm: level === 'light' ? 8 : level === 'standard' ? 10 : 12,
      meshSpacingMm: level === 'light' ? 200 : level === 'standard' ? 160 : 130,
      topMeshBarDiaMm: level === 'light' ? undefined : level === 'standard' ? 10 : 12,
      topMeshSpacingMm: level === 'light' ? undefined : level === 'standard' ? 200 : 150,
    });
  };

  const handleApplyCurrent = () => {
    if (!activeItem || !computedDetail) return;
    const entries = computedDetail.lines.map(detailedLineToRebarEntry);
    onApplyMemberRebarDetail(
      activeItem.id,
      computedDetail.detail,
      computedDetail.summaryText,
      entries
    );
    setSyncFlash(`Synced ${computedDetail.memberMark} (${computedDetail.totalWeightKg.toFixed(1)} kg)`);
    window.setTimeout(() => setSyncFlash(null), 2600);
  };

  const handleAutoAll = () => {
    const count = onAutoDetailAllRc(scope);
    setBatchFlash(`Detailed & synced ${count} RC member${count === 1 ? '' : 's'} to BBS`);
    window.setTimeout(() => setBatchFlash(null), 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1340px] h-[90vh] bg-white border border-slate-300 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight truncate">
                  Eurocode 2 / BS 8666 Rebar Detailing Studio
                </h2>
                {activeSheet && (
                  <span className="text-[11px] font-mono-tabular text-slate-300 truncate">
                    · Sheet: {activeSheet.sheetCode}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Generate cross-section & longitudinal rebar drawings, cut lengths (d²/162), and sync directly to Bar Bending Schedule & CAD DXF
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {batchFlash && (
              <span className="text-[11px] font-medium text-emerald-300 flex items-center gap-1 mr-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {batchFlash}
              </span>
            )}
            <button
              type="button"
              onClick={handleAutoAll}
              disabled={rcItems.length === 0}
              className="px-2.5 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="Automatically compute EC2 rebar details & BBS entries for all concrete members"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Auto-Detail All RC</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCadExport();
              }}
              className="px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="Export Plan, Rebar Details & BBS to AutoCAD .DXF"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CAD (.dxf)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rebar Detailing Studio"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Pane Detailing Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left: RC Members Navigator */}
          <aside className="w-64 border-r border-slate-200 bg-slate-50 flex flex-col shrink-0">
            <div className="p-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-xs font-semibold text-slate-800">
                  RC Members ({rcItems.length})
                </span>
              </div>
              <div className="flex items-center bg-slate-200/80 p-0.5 rounded text-[10px] font-medium">
                <button
                  type="button"
                  onClick={() => setScope('sheet')}
                  className={`px-1.5 py-0.5 rounded ${
                    scope === 'sheet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-1.5 py-0.5 rounded ${
                    scope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  All
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {/* Pinned Unified Continuous Grade Beam Entry */}
              <button
                type="button"
                onClick={() => setSelectedId(CONTINUOUS_GB_MEMBER_ID)}
                className={`w-full text-left px-3 py-2.5 transition-colors border-l-3 ${
                  selectedId === CONTINUOUS_GB_MEMBER_ID
                    ? 'bg-amber-50 border-l-amber-500'
                    : 'bg-amber-50/40 hover:bg-amber-50/80 border-l-amber-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono-tabular text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 shrink-0">
                      {cgbConfig.mark}
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate">
                      All Grade Beams
                    </span>
                  </div>
                  {isCgbSynced && (
                    <span title="Continuous Grade Beam synced to BBS" className="shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-600 font-mono-tabular">
                  <span className="font-sans font-medium text-amber-800">
                    Continuous · {cgbConfig.spans.length} sp
                    {gradeBeamItems.length > 0 ? ` (${gradeBeamItems.length} plan)` : ' (manual)'}
                  </span>
                  <span className="font-semibold text-slate-800">
                    {cgbPreview.totalWeightKg.toFixed(1)} kg
                  </span>
                </div>
              </button>

              {/* Collapsible individual grade beam plan segments */}
              {gradeBeamItems.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowIndividualGb((v) => !v)}
                    className="w-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-100/80 hover:bg-slate-200/70 flex items-center justify-between"
                  >
                    <span>
                      Grade Beam Segments ({gradeBeamItems.length})
                      {isCgbSynced ? ' · Unified' : ''}
                    </span>
                    <span>{showIndividualGb ? 'Hide' : 'Show'}</span>
                  </button>
                  {showIndividualGb &&
                    gradeBeamItems.map((it) => {
                      const cls = clsMap.get(it.classificationId);
                      const sh = sheetMap.get(it.sheetId);
                      const isSel = selectedId === it.id;
                      const isSynced = syncedMemberIds.has(it.id);
                      const preview = computeMemberRebarDetail(it, cls, sh?.pixelsPerMeter ?? null);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setSelectedId(it.id)}
                          className={`w-full text-left pl-4 pr-3 py-1.5 transition-colors border-l-2 ${
                            isSel
                              ? 'bg-blue-50/90 border-l-blue-600'
                              : 'bg-white hover:bg-slate-50 border-l-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono-tabular text-[10px] font-bold px-1 py-0.5 rounded bg-slate-700 text-white shrink-0">
                                {preview.memberMark}
                              </span>
                              <span className="text-[11px] font-medium text-slate-700 truncate">
                                {it.label}
                              </span>
                            </div>
                            {isSynced && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 font-mono-tabular flex justify-between">
                            <span>L={preview.dimensions.spanM.toFixed(2)}m</span>
                            <span>{preview.totalWeightKg.toFixed(1)} kg</span>
                          </div>
                        </button>
                      );
                    })}
                </div>
              )}

              {/* Other RC Members (Columns, Footings, Floor Beams, Slabs, Shear Walls, Lift Cores, Stairs) */}
              {otherRcItems.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-slate-500 leading-relaxed">
                  Use <b>All Grade Beams</b> above for continuous beam manual entry, or trace columns/slabs/beams on plan.
                </div>
              ) : (
                otherRcItems.map((it) => {
                  const cls = clsMap.get(it.classificationId);
                  const sh = sheetMap.get(it.sheetId);
                  const mType = resolveItemComponentType(it, cls);
                  const isSel = selectedId === it.id;
                  const isSynced = syncedMemberIds.has(it.id);
                  const preview = computeMemberRebarDetail(it, cls, sh?.pixelsPerMeter ?? null);

                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className={`w-full text-left px-3 py-2 transition-colors border-l-2 ${
                        isSel
                          ? 'bg-blue-50/90 border-l-blue-600'
                          : 'bg-white hover:bg-slate-50 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                            {preview.memberMark}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {it.label}
                          </span>
                        </div>
                        {isSynced && (
                          <span title="Synced to Bar Bending Schedule" className="shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 font-mono-tabular">
                        <span className="font-sans text-slate-500">
                          {getTypeShortLabel(mType)}
                          {(preview.dimensions.timesing || 1) > 1
                            ? ` ×${preview.dimensions.timesing}`
                            : ''}
                        </span>
                        <span className="font-semibold text-slate-700">
                          {preview.totalWeightKg.toFixed(1)} kg ·{' '}
                          {preview.steelRatioKgPerM3.toFixed(0)} kg/m³
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Center + Right: Continuous Grade Beam Studio OR Single-Member Detailing */}
          {selectedId === CONTINUOUS_GB_MEMBER_ID ? (
            <ContinuousGradeBeamPanel
              config={cgbConfig}
              sheetId={cgbSheetId}
              planGradeBeamCount={gradeBeamItems.length}
              isSynced={isCgbSynced}
              syncFlash={cgbSyncFlash}
              onChangeConfig={handleUpdateCgbConfig}
              onReloadFromPlan={handleReloadCgbFromPlan}
              onSyncToBbs={(out: ContinuousGradeBeamOutput, entries) => {
                if (onApplyContinuousGradeBeam) {
                  onApplyContinuousGradeBeam(
                    gradeBeamItems.map((g) => g.id),
                    out.summaryText,
                    entries
                  );
                }
                setCgbSyncFlash(`Synced ${cgbConfig.mark} (${out.totalWeightKg.toFixed(1)} kg)`);
                window.setTimeout(() => setCgbSyncFlash(null), 2800);
              }}
            />
          ) : (
            <>
          {/* Center: CAD Blueprint Visualization + Member BBS Table */}
          <div className="flex-1 min-w-0 flex flex-col bg-slate-100 overflow-hidden">
            {!activeItem || !computedDetail || !draftDetail ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <Ruler className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm font-semibold text-slate-700">
                  Select a Structural RC Member to Detail
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  Trace a Grade Beam, Intermediate Beam, Top Tie Beam, Column, Pad Footing, or Slab on the 2D plan to generate live CAD reinforcement sections and cut lengths.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-5 gap-2 font-mono-tabular">
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                    <div className="text-[10px] font-sans text-slate-500">Member & Type</div>
                    <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                      {computedDetail.memberMark} · {getTypeShortLabel(computedDetail.memberType)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                    <div className="text-[10px] font-sans text-slate-500">Geometry</div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">
                      {computedDetail.memberType === 'slab'
                        ? `${computedDetail.dimensions.lxM.toFixed(1)}×${computedDetail.dimensions.lyM.toFixed(1)}m · t=${computedDetail.dimensions.tMm}`
                        : computedDetail.memberType === 'footing'
                        ? `${computedDetail.dimensions.bMm}×${computedDetail.dimensions.hMm}×${computedDetail.dimensions.tMm}`
                        : computedDetail.memberType === 'column'
                        ? `${computedDetail.dimensions.bMm}×${computedDetail.dimensions.tMm} H=${computedDetail.dimensions.spanM.toFixed(2)}m`
                        : `${computedDetail.dimensions.bMm}×${computedDetail.dimensions.hMm} L=${computedDetail.dimensions.spanM.toFixed(2)}m`}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                    <div className="text-[10px] font-sans text-slate-500">Concrete Volume</div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">
                      {computedDetail.concreteVolumeM3.toFixed(2)} m³
                      {computedDetail.dimensions.timesing > 1
                        ? ` (×${computedDetail.dimensions.timesing})`
                        : ''}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                    <div className="text-[10px] font-sans text-slate-500">Total Rebar Steel</div>
                    <div className="text-xs font-bold text-blue-700 mt-0.5">
                      {computedDetail.totalWeightKg.toFixed(1)} kg
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                    <div className="text-[10px] font-sans text-slate-500">EC2 Steel Ratio</div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">
                      {computedDetail.steelRatioKgPerM3.toFixed(1)} kg/m³
                    </div>
                  </div>
                </div>

                {/* CAD Blueprint Diagrams */}
                {isBeamComponentType(computedDetail.memberType) ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Rebar Detailing Drawing
                      </span>
                      <div className="inline-flex rounded border border-slate-300 bg-white p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setBeamDiagramView('sheet')}
                          className={`px-2.5 py-0.5 rounded-sm font-medium transition-colors ${
                            beamDiagramView === 'sheet'
                              ? 'bg-[#031224] text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Detail Sheet
                        </button>
                        <button
                          type="button"
                          onClick={() => setBeamDiagramView('split')}
                          className={`px-2.5 py-0.5 rounded-sm font-medium transition-colors ${
                            beamDiagramView === 'split'
                              ? 'bg-[#031224] text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Split View
                        </button>
                      </div>
                    </div>

                    {beamDiagramView === 'sheet' ? (
                      <RebarDetailingSheet
                        model={buildSheetModelFromMember(
                          computedDetail,
                          activeItem.dimensions?.concreteGrade || 'C25/30'
                        )}
                      />
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                          <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-sky-300 tracking-wide">
                              {`CROSS-SECTION A-A · ${computedDetail.memberMark} (NTS)`}
                            </span>
                            <span className="font-mono-tabular text-slate-400">
                              Cover c = {computedDetail.detail.coverMm}mm
                            </span>
                          </div>
                          <RebarCrossSectionSvg data={computedDetail} />
                        </div>

                        <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                          <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-emerald-300 tracking-wide">
                              LONGITUDINAL ELEVATION PROFILE (NTS)
                            </span>
                            <span className="font-mono-tabular text-slate-400">
                              {activeItem.dimensions?.concreteGrade || 'C25/30'}
                            </span>
                          </div>
                          <RebarPlanElevationSvg data={computedDetail} />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Cross-Section Blueprint */}
                    <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                      <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-sky-300 tracking-wide">
                          {computedDetail.memberType === 'footing' || computedDetail.memberType === 'slab'
                            ? 'SECTION DETAIL (NTS)'
                            : `CROSS-SECTION A-A · ${computedDetail.memberMark} (NTS)`}
                        </span>
                        <span className="font-mono-tabular text-slate-400">
                          Cover c = {computedDetail.detail.coverMm}mm
                        </span>
                      </div>
                      <RebarCrossSectionSvg data={computedDetail} />
                    </div>

                    {/* Longitudinal / Plan Blueprint */}
                    <div className="bg-[#0B1220] border border-slate-800 rounded-lg overflow-hidden shadow-sm">
                      <div className="px-3 py-1.5 bg-[#0F172A] border-b border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-emerald-300 tracking-wide">
                          {computedDetail.memberType === 'footing' || computedDetail.memberType === 'slab'
                            ? 'REINFORCEMENT PLAN LAYOUT (NTS)'
                            : computedDetail.memberType === 'column'
                            ? 'COLUMN ELEVATION & STARTER LAP (NTS)'
                            : 'LONGITUDINAL ELEVATION PROFILE (NTS)'}
                        </span>
                        <span className="font-mono-tabular text-slate-400">
                          {activeItem.dimensions?.concreteGrade || 'C25/30'}
                        </span>
                      </div>
                      <RebarPlanElevationSvg data={computedDetail} />
                    </div>
                  </div>
                )}

                {/* Member Bar Bending Schedule — Full Editable Manual Control */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs font-semibold text-slate-800">
                          Bar Bending Schedule — {computedDetail.memberMark}
                        </h3>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            draftDetail.manualMode
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {draftDetail.manualMode ? 'Manual Edit' : 'Auto EC2'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono-tabular">
                        Spec Callout: {computedDetail.summaryText}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!draftDetail.manualMode ? (
                        <button
                          type="button"
                          onClick={handleEnableManualMode}
                          className="px-2 py-1 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded flex items-center gap-1"
                        >
                          <Sliders className="w-3 h-3" />
                          <span>Edit Bars Manually</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={handleAddManualLine}
                            className="px-2 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Bar</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleResetToAuto}
                            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded flex items-center gap-1"
                            title="Reset back to parametric EC2 auto-computed bar schedule"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Auto</span>
                          </button>
                        </>
                      )}
                      <span className="text-xs font-mono-tabular font-bold text-slate-900 ml-1">
                        {computedDetail.totalWeightKg.toFixed(1)} kg
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    {!draftDetail.manualMode ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="py-1.5 px-3">Bar Mark</th>
                            <th className="py-1.5 px-2">Role / Layer</th>
                            <th className="py-1.5 px-2 text-center">Dia</th>
                            <th className="py-1.5 px-2 text-center">Shape</th>
                            <th className="py-1.5 px-2 text-right">Cut Len (m)</th>
                            <th className="py-1.5 px-2 text-right">No. Bars</th>
                            <th className="py-1.5 px-2 text-right">Total Len (m)</th>
                            <th className="py-1.5 px-3 text-right">Weight (kg)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {computedDetail.lines.map((line) => (
                            <tr
                              key={line.barMark}
                              className="hover:bg-blue-50/40 cursor-pointer"
                              onClick={handleEnableManualMode}
                              title="Click to switch to full manual editing"
                            >
                              <td className="py-1.5 px-3 font-mono-tabular font-semibold text-slate-900">
                                {line.barMark}
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="font-medium text-slate-800">{line.roleLabel}</div>
                                <div className="text-[10px] text-slate-400 font-mono-tabular">
                                  {line.shapeDiagramText}
                                </div>
                              </td>
                              <td className="py-1.5 px-2 text-center font-mono-tabular font-semibold text-blue-700">
                                Φ{line.diameterMm}
                              </td>
                              <td className="py-1.5 px-2 text-center font-mono-tabular text-slate-600">
                                SC {line.shapeCode || '00'}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular">
                                {line.shapeLengthM.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular">
                                {line.numBars}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-700">
                                {line.totalLengthM.toFixed(1)}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                                {line.totalWeightKg.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-left border-collapse text-[11px] min-w-[780px]">
                        <thead className="bg-amber-50/70 text-[10px] text-slate-600 border-b border-amber-200 uppercase">
                          <tr>
                            <th className="py-1.5 px-2">Mark</th>
                            <th className="py-1.5 px-2">Role / Desc</th>
                            <th className="py-1.5 px-1 text-center">SC</th>
                            <th className="py-1.5 px-1 text-center">Φ (mm)</th>
                            <th className="py-1.5 px-1 text-right">c/c</th>
                            <th className="py-1.5 px-1 text-right">Bars/M</th>
                            <th className="py-1.5 px-1 text-right">Mbr×</th>
                            <th className="py-1.5 px-1 text-right">Cut L (m)</th>
                            <th className="py-1.5 px-1 text-right">A/B/C mm</th>
                            <th className="py-1.5 px-2 text-right">Wt (kg)</th>
                            <th className="py-1.5 px-1" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(draftDetail.manualLines || []).map((ml) => {
                            const totalBars = Math.max(1, ml.barsPerMember) * Math.max(1, ml.memberCount);
                            const wt = totalBars * Math.max(0.05, ml.shapeLengthM) * ((ml.diameterMm * ml.diameterMm) / 162);
                            return (
                              <tr key={ml.id} className="hover:bg-slate-50">
                                <td className="py-1 px-1.5">
                                  <input
                                    type="text"
                                    value={ml.barMark}
                                    onChange={(e) => handleUpdateManualLine(ml.id, { barMark: e.target.value })}
                                    className="w-16 px-1 py-0.5 font-mono font-semibold border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1.5">
                                  <input
                                    type="text"
                                    value={ml.roleLabel}
                                    onChange={(e) => handleUpdateManualLine(ml.id, { roleLabel: e.target.value })}
                                    className="w-36 px-1 py-0.5 border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1">
                                  <select
                                    value={ml.shapeCode}
                                    onChange={(e) => handleUpdateManualLine(ml.id, { shapeCode: e.target.value })}
                                    className="px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                                  >
                                    {['00', '11', '12', '13', '21', '31', '51', '99'].map((sc) => (
                                      <option key={sc} value={sc}>{sc}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-1 px-1">
                                  <select
                                    value={ml.diameterMm}
                                    onChange={(e) => handleUpdateManualLine(ml.id, { diameterMm: Number(e.target.value) })}
                                    className="px-1 py-0.5 font-mono font-semibold text-blue-700 border border-slate-300 rounded bg-white"
                                  >
                                    {[6, ...REBAR_DIAS].map((d) => (
                                      <option key={d} value={d}>Φ{d}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-1 px-1">
                                  <input
                                    type="number"
                                    step="10"
                                    min="50"
                                    value={ml.spacingMm ?? ''}
                                    placeholder="-"
                                    onChange={(e) =>
                                      handleUpdateManualLine(ml.id, {
                                        spacingMm: e.target.value === '' ? undefined : Number(e.target.value),
                                      })
                                    }
                                    className="w-12 px-1 py-0.5 text-right font-mono border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1">
                                  <input
                                    type="number"
                                    min="1"
                                    value={ml.barsPerMember}
                                    onChange={(e) =>
                                      handleUpdateManualLine(ml.id, {
                                        barsPerMember: Math.max(1, parseInt(e.target.value, 10) || 1),
                                      })
                                    }
                                    className="w-12 px-1 py-0.5 text-right font-mono border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1">
                                  <input
                                    type="number"
                                    min="1"
                                    value={ml.memberCount}
                                    onChange={(e) =>
                                      handleUpdateManualLine(ml.id, {
                                        memberCount: Math.max(1, parseInt(e.target.value, 10) || 1),
                                      })
                                    }
                                    className="w-11 px-1 py-0.5 text-right font-mono border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1">
                                  <input
                                    type="number"
                                    step="0.05"
                                    min="0.05"
                                    value={ml.shapeLengthM}
                                    onChange={(e) =>
                                      handleUpdateManualLine(ml.id, {
                                        shapeLengthM: Math.max(0.05, parseFloat(e.target.value) || 0.05),
                                      })
                                    }
                                    className="w-14 px-1 py-0.5 text-right font-mono border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="py-1 px-1">
                                  <div className="flex items-center gap-0.5">
                                    {(['a', 'b', 'c'] as const).map((leg) => (
                                      <input
                                        key={leg}
                                        type="number"
                                        placeholder={leg.toUpperCase()}
                                        value={ml.legsMm?.[leg] ?? ''}
                                        onChange={(e) => {
                                          const val = e.target.value === '' ? undefined : Number(e.target.value);
                                          const nextLegs = { ...(ml.legsMm || {}), [leg]: val };
                                          const sumMm = (nextLegs.a || 0) + (nextLegs.b || 0) + (nextLegs.c || 0) + (nextLegs.d || 0);
                                          handleUpdateManualLine(ml.id, {
                                            legsMm: nextLegs,
                                            ...(sumMm > 50 ? { shapeLengthM: Number((sumMm / 1000).toFixed(2)) } : {}),
                                          });
                                        }}
                                        className="w-11 px-0.5 py-0.5 text-right font-mono text-[10px] border border-slate-300 rounded bg-white"
                                        title={`Leg ${leg.toUpperCase()} (mm) — auto-sums to Cut L`}
                                      />
                                    ))}
                                  </div>
                                </td>
                                <td className="py-1 px-2 text-right font-mono font-semibold text-slate-900">
                                  {wt.toFixed(1)}
                                </td>
                                <td className="py-1 px-1 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteManualLine(ml.id)}
                                    className="p-0.5 text-slate-400 hover:text-red-600"
                                    title="Delete bar row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: EC2 Parameter Controls */}
          <aside className="w-72 border-l border-slate-200 bg-white flex flex-col shrink-0">
            <div className="p-3 border-b border-slate-200 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-xs font-semibold text-slate-800">
                Reinforcement Parameters
              </span>
            </div>

            {!draftDetail || !activeMemberType ? (
              <div className="p-4 text-xs text-slate-400">
                Select an RC member on the left to adjust bar diameters, spacings, cover, and hooks.
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                {/* EC2 Quick Presets */}
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    EC2 Quick Presets
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyEc2Preset('light')}
                      className="py-1 px-2 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50 text-slate-700"
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEc2Preset('standard')}
                      className="py-1 px-2 text-[11px] font-semibold border border-blue-200 bg-blue-50 text-blue-700 rounded hover:bg-blue-100"
                    >
                      Standard
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEc2Preset('heavy')}
                      className="py-1 px-2 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50 text-slate-700"
                    >
                      Heavy
                    </button>
                  </div>
                </div>

                {/* Cover & Anchorage */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Cover c (mm)
                    </label>
                    <input
                      type="number"
                      min="15"
                      max="75"
                      step="5"
                      value={draftDetail.coverMm}
                      onChange={(e) =>
                        updateDraft({
                          coverMm: Math.max(15, Math.min(75, Number(e.target.value) || 25)),
                        })
                      }
                      className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Hook Allow (×d)
                    </label>
                    <select
                      value={draftDetail.hookMultiplier}
                      onChange={(e) => updateDraft({ hookMultiplier: Number(e.target.value) })}
                      className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                    >
                      <option value={8}>8d (Std)</option>
                      <option value={10}>10d (Seismic)</option>
                      <option value={12}>12d (Heavy)</option>
                    </select>
                  </div>
                </div>

                {/* Beam Inputs */}
                {isBeamComponentType(activeMemberType) && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                      Top Longitudinal Bars
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">No. Top</label>
                        <input
                          type="number"
                          min="2"
                          max="10"
                          value={draftDetail.topBarCount}
                          onChange={(e) =>
                            updateDraft({
                              topBarCount: Math.max(2, Math.min(10, parseInt(e.target.value, 10) || 2)),
                            })
                          }
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Dia (mm)</label>
                        <select
                          value={draftDetail.topBarDiaMm}
                          onChange={(e) => updateDraft({ topBarDiaMm: Number(e.target.value) })}
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {REBAR_DIAS.map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700 pt-1">
                      Bottom Longitudinal Bars
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">No. Bottom</label>
                        <input
                          type="number"
                          min="2"
                          max="10"
                          value={draftDetail.bottomBarCount}
                          onChange={(e) =>
                            updateDraft({
                              bottomBarCount: Math.max(2, Math.min(10, parseInt(e.target.value, 10) || 2)),
                            })
                          }
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Dia (mm)</label>
                        <select
                          value={draftDetail.bottomBarDiaMm}
                          onChange={(e) => updateDraft({ bottomBarDiaMm: Number(e.target.value) })}
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {REBAR_DIAS.map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 pt-1">
                      Shear Stirrups / Links
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Dia</label>
                        <select
                          value={draftDetail.stirrupDiaMm}
                          onChange={(e) => updateDraft({ stirrupDiaMm: Number(e.target.value) })}
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {LINK_DIAS.map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">c/c (mm)</label>
                        <input
                          type="number"
                          min="75"
                          max="350"
                          step="10"
                          value={draftDetail.stirrupSpacingMm}
                          onChange={(e) =>
                            updateDraft({
                              stirrupSpacingMm: Math.max(75, Math.min(350, Number(e.target.value) || 150)),
                            })
                          }
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Legs</label>
                        <select
                          value={draftDetail.stirrupLegs}
                          onChange={(e) => updateDraft({ stirrupLegs: Number(e.target.value) })}
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          <option value={2}>2-Leg</option>
                          <option value={4}>4-Leg</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Column Inputs */}
                {activeMemberType === 'column' && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                      Main Longitudinal Bars
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Total Bars</label>
                        <select
                          value={draftDetail.bottomBarCount}
                          onChange={(e) => updateDraft({ bottomBarCount: Number(e.target.value) })}
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {[4, 6, 8, 10, 12, 16].map((n) => (
                            <option key={n} value={n}>
                              {n} bars
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Bar Dia</label>
                        <select
                          value={draftDetail.bottomBarDiaMm}
                          onChange={(e) => updateDraft({ bottomBarDiaMm: Number(e.target.value) })}
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {REBAR_DIAS.filter((d) => d >= 12).map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Starter / Lap Splice Length
                      </label>
                      <select
                        value={draftDetail.lapMultiplier}
                        onChange={(e) => updateDraft({ lapMultiplier: Number(e.target.value) })}
                        className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      >
                        <option value={35}>35d Compression Lap</option>
                        <option value={40}>40d Standard Lap</option>
                        <option value={45}>45d Tension Lap</option>
                        <option value={50}>50d Seismic Splice</option>
                      </select>
                    </div>

                    <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 pt-1">
                      Lateral Confinement Ties
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Dia</label>
                        <select
                          value={draftDetail.stirrupDiaMm}
                          onChange={(e) => updateDraft({ stirrupDiaMm: Number(e.target.value) })}
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {LINK_DIAS.map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">c/c (mm)</label>
                        <input
                          type="number"
                          min="75"
                          max="300"
                          step="10"
                          value={draftDetail.stirrupSpacingMm}
                          onChange={(e) =>
                            updateDraft({
                              stirrupSpacingMm: Math.max(75, Math.min(300, Number(e.target.value) || 150)),
                            })
                          }
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Config</label>
                        <select
                          value={draftDetail.stirrupLegs}
                          onChange={(e) => updateDraft({ stirrupLegs: Number(e.target.value) })}
                          className="w-full px-1.5 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          <option value={2}>Outer</option>
                          <option value={4}>+Diamond</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Footing / Slab / Stair / Shear Wall / Lift Core Inputs */}
                {(activeMemberType === 'footing' ||
                  activeMemberType === 'slab' ||
                  activeMemberType === 'stair' ||
                  activeMemberType === 'shear-wall' ||
                  activeMemberType === 'lift-core') && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                      {activeMemberType === 'shear-wall' || activeMemberType === 'lift-core'
                        ? 'Vertical 2× Curtain Steel'
                        : activeMemberType === 'stair'
                        ? 'Main Inclined Flight Bars'
                        : 'Bottom Mat Mesh (B/W)'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Bar Dia</label>
                        <select
                          value={draftDetail.meshBarDiaMm}
                          onChange={(e) => updateDraft({ meshBarDiaMm: Number(e.target.value) })}
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                        >
                          {REBAR_DIAS.filter((d) => d <= 20).map((d) => (
                            <option key={d} value={d}>
                              Φ{d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">c/c (mm)</label>
                        <input
                          type="number"
                          min="100"
                          max="350"
                          step="10"
                          value={draftDetail.meshSpacingMm}
                          onChange={(e) =>
                            updateDraft({
                              meshSpacingMm: Math.max(100, Math.min(350, Number(e.target.value) || 150)),
                            })
                          }
                          className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    {(activeMemberType === 'shear-wall' || activeMemberType === 'lift-core') && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                          Horizontal 2× Curtain &amp; Boundary
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Horz Dia</label>
                            <select
                              value={draftDetail.topMeshBarDiaMm ?? 10}
                              onChange={(e) => updateDraft({ topMeshBarDiaMm: Number(e.target.value) })}
                              className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white"
                            >
                              {REBAR_DIAS.filter((d) => d <= 16).map((d) => (
                                <option key={d} value={d}>Φ{d}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Horz c/c</label>
                            <input
                              type="number"
                              min="100"
                              max="300"
                              step="10"
                              value={draftDetail.topMeshSpacingMm ?? 200}
                              onChange={(e) =>
                                updateDraft({
                                  topMeshSpacingMm: Math.max(100, Math.min(300, Number(e.target.value) || 200)),
                                })
                              }
                              className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Bnd Bars</label>
                            <input
                              type="number"
                              min="4"
                              max="24"
                              value={draftDetail.bottomBarCount}
                              onChange={(e) =>
                                updateDraft({
                                  bottomBarCount: Math.max(4, Math.min(24, parseInt(e.target.value, 10) || 8)),
                                })
                              }
                              className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Bnd Dia</label>
                            <select
                              value={draftDetail.bottomBarDiaMm}
                              onChange={(e) => updateDraft({ bottomBarDiaMm: Number(e.target.value) })}
                              className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white"
                            >
                              {REBAR_DIAS.filter((d) => d >= 12).map((d) => (
                                <option key={d} value={d}>Φ{d}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {(activeMemberType === 'slab' || activeMemberType === 'stair') && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <label className="flex items-center justify-between cursor-pointer">
                          <span className="text-[11px] font-semibold text-emerald-700">
                            {activeMemberType === 'stair' ? 'Distribution Bars' : 'Include Top Support Strips'}
                          </span>
                          <input
                            type="checkbox"
                            checked={Boolean(draftDetail.topMeshBarDiaMm && draftDetail.topMeshSpacingMm)}
                            onChange={(e) =>
                              updateDraft(
                                e.target.checked
                                  ? { topMeshBarDiaMm: activeMemberType === 'stair' ? 8 : 10, topMeshSpacingMm: 200 }
                                  : { topMeshBarDiaMm: undefined, topMeshSpacingMm: undefined }
                              )
                            }
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        </label>
                        {draftDetail.topMeshBarDiaMm && draftDetail.topMeshSpacingMm && (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                {activeMemberType === 'stair' ? 'Dist Dia' : 'Top Dia'}
                              </label>
                              <select
                                value={draftDetail.topMeshBarDiaMm}
                                onChange={(e) =>
                                  updateDraft({ topMeshBarDiaMm: Number(e.target.value) })
                                }
                                className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                              >
                                {REBAR_DIAS.filter((d) => d <= 16).map((d) => (
                                  <option key={d} value={d}>
                                    Φ{d}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                c/c (mm)
                              </label>
                              <input
                                type="number"
                                min="100"
                                max="350"
                                step="10"
                                value={draftDetail.topMeshSpacingMm}
                                onChange={(e) =>
                                  updateDraft({
                                    topMeshSpacingMm: Math.max(
                                      100,
                                      Math.min(350, Number(e.target.value) || 200)
                                    ),
                                  })
                                }
                                className="w-full px-2 py-1 font-mono-tabular border border-slate-300 rounded outline-none focus:border-blue-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Legend */}
                <div className="pt-2 border-t border-slate-100 space-y-1 text-[10px] text-slate-500">
                  <div className="font-semibold text-slate-700">Blueprint Color Legend</div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-sky-400 inline-block" />
                    <span>Concrete Profile</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
                    <span>Top Bars / Support Strips</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-rose-400 inline-block" />
                    <span>Bottom / Main Bars</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-amber-400 inline-block" />
                    <span>Stirrups / Confinement Ties</span>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Apply CTA & Live Edit Toggle */}
            <div className="p-3 border-t border-slate-200 bg-slate-50 space-y-2 shrink-0">
              <label className="flex items-center justify-between text-[11px] cursor-pointer">
                <span className="font-semibold text-slate-700">Live Sync to Member &amp; BBS</span>
                <input
                  type="checkbox"
                  checked={liveSync}
                  onChange={(e) => setLiveSync(e.target.checked)}
                  className="accent-emerald-600"
                />
              </label>
              {syncFlash && (
                <div className="px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-[11px] font-medium flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">{syncFlash}</span>
                </div>
              )}
              <button
                type="button"
                disabled={!activeItem || !computedDetail}
                onClick={handleApplyCurrent}
                className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{liveSync ? 'Commit Snapshot to Undo & BBS' : 'Apply & Sync to BBS'}</span>
              </button>
            </div>
          </aside>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Parametric CAD SVG Blueprint Renderers
// ============================================================================

const RebarCrossSectionSvg: React.FC<{ data: MemberRebarDetailOutput }> = ({ data }) => {
  const W = 420;
  const H = 260;
  const { memberType, detail, dimensions } = data;

  if (isBeamComponentType(memberType)) {
    const b = dimensions.bMm;
    const h = dimensions.hMm;
    const maxDrawW = 210;
    const maxDrawH = 165;
    const pxPerMm = Math.min(maxDrawW / b, maxDrawH / h);
    const drawW = b * pxPerMm;
    const drawH = h * pxPerMm;
    const x0 = (W - drawW) / 2 - 20;
    const y0 = (H - drawH) / 2 - 6;
    const covPx = Math.max(8, detail.coverMm * pxPerMm);
    const sx = x0 + covPx;
    const sy = y0 + covPx;
    const sw = Math.max(24, drawW - 2 * covPx);
    const sh = Math.max(24, drawH - 2 * covPx);

    const topPositions = Array.from({ length: Math.max(2, detail.topBarCount) }, (_, i) => {
      const t = i / (Math.max(2, detail.topBarCount) - 1);
      return sx + 6 + t * Math.max(0, sw - 12);
    });
    const botPositions = Array.from({ length: Math.max(2, detail.bottomBarCount) }, (_, i) => {
      const t = i / (Math.max(2, detail.bottomBarCount) - 1);
      return sx + 6 + t * Math.max(0, sw - 12);
    });

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        {/* Concrete Outline */}
        <rect
          x={x0}
          y={y0}
          width={drawW}
          height={drawH}
          fill="#111C33"
          stroke="#38BDF8"
          strokeWidth={2}
        />
        {/* Closed Stirrup Loop */}
        <rect
          x={sx}
          y={sy}
          width={sw}
          height={sh}
          rx={5}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={2}
        />
        {/* 135 degree hooks at top-right */}
        <line x1={sx + sw - 5} y1={sy + 2} x2={sx + sw - 16} y2={sy + 14} stroke="#F59E0B" strokeWidth={2} />
        <line x1={sx + sw - 2} y1={sy + 5} x2={sx + sw - 13} y2={sy + 17} stroke="#F59E0B" strokeWidth={2} />

        {/* Inner Crosstie if 4-leg */}
        {detail.stirrupLegs >= 4 && (
          <rect
            x={sx + sw * 0.34}
            y={sy}
            width={sw * 0.32}
            height={sh}
            rx={3}
            fill="none"
            stroke="#FBBF24"
            strokeWidth={1.4}
            strokeDasharray="4 2"
          />
        )}

        {/* Top Bars */}
        {topPositions.map((cx, idx) => (
          <circle
            key={`tb-${idx}`}
            cx={cx}
            cy={sy + 6}
            r={Math.max(3.5, Math.min(6.5, detail.topBarDiaMm * 0.28))}
            fill="#10B981"
            stroke="#ECFDF5"
            strokeWidth={0.8}
          />
        ))}

        {/* Bottom Bars */}
        {botPositions.map((cx, idx) => (
          <circle
            key={`bb-${idx}`}
            cx={cx}
            cy={sy + sh - 6}
            r={Math.max(3.5, Math.min(6.5, detail.bottomBarDiaMm * 0.28))}
            fill="#FB7185"
            stroke="#FFF1F2"
            strokeWidth={0.8}
          />
        ))}

        {/* Bottom Width Dimension b */}
        <line x1={x0} y1={y0 + drawH + 18} x2={x0 + drawW} y2={y0 + drawH + 18} stroke="#94A3B8" strokeWidth={1} />
        <line x1={x0} y1={y0 + drawH + 6} x2={x0} y2={y0 + drawH + 24} stroke="#64748B" strokeWidth={1} />
        <line x1={x0 + drawW} y1={y0 + drawH + 6} x2={x0 + drawW} y2={y0 + drawH + 24} stroke="#64748B" strokeWidth={1} />
        <text
          x={x0 + drawW / 2}
          y={y0 + drawH + 32}
          textAnchor="middle"
          fill="#E2E8F0"
          fontSize="11"
          fontFamily="monospace"
        >
          b = {b} mm
        </text>

        {/* Left Height Dimension h */}
        <line x1={x0 - 20} y1={y0} x2={x0 - 20} y2={y0 + drawH} stroke="#94A3B8" strokeWidth={1} />
        <line x1={x0 - 26} y1={y0} x2={x0 - 6} y2={y0} stroke="#64748B" strokeWidth={1} />
        <line x1={x0 - 26} y1={y0 + drawH} x2={x0 - 6} y2={y0 + drawH} stroke="#64748B" strokeWidth={1} />
        <text
          x={x0 - 30}
          y={y0 + drawH / 2 + 4}
          textAnchor="end"
          fill="#E2E8F0"
          fontSize="11"
          fontFamily="monospace"
        >
          h={h}
        </text>

        {/* Leader Callouts on Right */}
        <line x1={topPositions[topPositions.length - 1]} y1={sy + 6} x2={x0 + drawW + 22} y2={y0 + 18} stroke="#10B981" strokeWidth={1} />
        <text x={x0 + drawW + 26} y={y0 + 21} fill="#34D399" fontSize="11" fontFamily="monospace">
          {detail.topBarCount}Φ{detail.topBarDiaMm} TOP
        </text>

        <line x1={sx + sw} y1={y0 + drawH / 2} x2={x0 + drawW + 22} y2={y0 + drawH / 2} stroke="#F59E0B" strokeWidth={1} />
        <text x={x0 + drawW + 26} y={y0 + drawH / 2 + 3} fill="#FBBF24" fontSize="10.5" fontFamily="monospace">
          Φ{detail.stirrupDiaMm} c/c {detail.stirrupSpacingMm}
        </text>
        <text x={x0 + drawW + 26} y={y0 + drawH / 2 + 16} fill="#94A3B8" fontSize="9.5" fontFamily="monospace">
          ({detail.stirrupLegs}-leg links)
        </text>

        <line x1={botPositions[botPositions.length - 1]} y1={sy + sh - 6} x2={x0 + drawW + 22} y2={y0 + drawH - 12} stroke="#FB7185" strokeWidth={1} />
        <text x={x0 + drawW + 26} y={y0 + drawH - 9} fill="#FDA4AF" fontSize="11" fontFamily="monospace">
          {detail.bottomBarCount}Φ{detail.bottomBarDiaMm} BOT
        </text>
      </svg>
    );
  }

  if (memberType === 'column') {
    const b = dimensions.bMm;
    const t = dimensions.tMm;
    const maxS = 158;
    const pxPerMm = Math.min(maxS / b, maxS / t);
    const drawW = b * pxPerMm;
    const drawH = t * pxPerMm;
    const x0 = (W - drawW) / 2 - 28;
    const y0 = (H - drawH) / 2 - 8;
    const covPx = Math.max(9, detail.coverMm * pxPerMm);
    const sx = x0 + covPx;
    const sy = y0 + covPx;
    const sw = Math.max(26, drawW - 2 * covPx);
    const sh = Math.max(26, drawH - 2 * covPx);

    const n = Math.max(4, detail.bottomBarCount || 8);
    const barPts: Array<{ x: number; y: number }> = [
      { x: sx + 6, y: sy + 6 },
      { x: sx + sw - 6, y: sy + 6 },
      { x: sx + sw - 6, y: sy + sh - 6 },
      { x: sx + 6, y: sy + sh - 6 },
    ];
    const extra = Math.max(0, n - 4);
    const perFacePairs = Math.floor(extra / 4);
    const rem = extra % 4;
    if (extra > 0) {
      const topBottomExtra = perFacePairs + (rem >= 2 ? 1 : 0);
      const sideExtra = perFacePairs;
      for (let i = 1; i <= topBottomExtra; i++) {
        const f = i / (topBottomExtra + 1);
        barPts.push({ x: sx + 6 + f * (sw - 12), y: sy + 6 });
        barPts.push({ x: sx + 6 + f * (sw - 12), y: sy + sh - 6 });
      }
      for (let i = 1; i <= sideExtra; i++) {
        const f = i / (sideExtra + 1);
        barPts.push({ x: sx + 6, y: sy + 6 + f * (sh - 12) });
        barPts.push({ x: sx + sw - 6, y: sy + 6 + f * (sh - 12) });
      }
    }

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        <rect x={x0} y={y0} width={drawW} height={drawH} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />
        <rect x={sx} y={sy} width={sw} height={sh} rx={5} fill="none" stroke="#F59E0B" strokeWidth={2} />
        <line x1={sx + sw - 5} y1={sy + 2} x2={sx + sw - 16} y2={sy + 14} stroke="#F59E0B" strokeWidth={2} />

        {detail.stirrupLegs >= 4 && (
          <polygon
            points={`${sx + sw / 2},${sy + 4} ${sx + sw - 4},${sy + sh / 2} ${sx + sw / 2},${sy + sh - 4} ${sx + 4},${sy + sh / 2}`}
            fill="none"
            stroke="#FBBF24"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
        )}

        {barPts.map((pt, idx) => (
          <circle
            key={idx}
            cx={pt.x}
            cy={pt.y}
            r={Math.max(3.6, Math.min(6, detail.bottomBarDiaMm * 0.26))}
            fill="#FB7185"
            stroke="#FFF1F2"
            strokeWidth={0.8}
          />
        ))}

        {/* Dimensions */}
        <line x1={x0} y1={y0 + drawH + 16} x2={x0 + drawW} y2={y0 + drawH + 16} stroke="#94A3B8" strokeWidth={1} />
        <text x={x0 + drawW / 2} y={y0 + drawH + 30} textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
          b = {b} mm
        </text>
        <line x1={x0 - 18} y1={y0} x2={x0 - 18} y2={y0 + drawH} stroke="#94A3B8" strokeWidth={1} />
        <text x={x0 - 24} y={y0 + drawH / 2 + 4} textAnchor="end" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
          t={t}
        </text>

        <text x={x0 + drawW + 20} y={y0 + 28} fill="#FDA4AF" fontSize="11.5" fontWeight="bold" fontFamily="monospace">
          {n}Φ{detail.bottomBarDiaMm} MAIN
        </text>
        <text x={x0 + drawW + 20} y={y0 + 52} fill="#FBBF24" fontSize="11" fontFamily="monospace">
          Links: Φ{detail.stirrupDiaMm}
        </text>
        <text x={x0 + drawW + 20} y={y0 + 67} fill="#FBBF24" fontSize="11" fontFamily="monospace">
          c/c {detail.stirrupSpacingMm}mm
        </text>
        {detail.stirrupLegs >= 4 && (
          <text x={x0 + drawW + 20} y={y0 + 83} fill="#94A3B8" fontSize="10" fontFamily="monospace">
            + Diamond Tie
          </text>
        )}
      </svg>
    );
  }

  if (memberType === 'footing') {
    const L = dimensions.bMm;
    const t = dimensions.tMm;
    const fw = 270;
    const fh = Math.max(54, Math.min(95, (t / L) * fw * 1.4));
    const fx = 65;
    const fy = 132;
    const colW = 54;
    const colX = fx + (fw - colW) / 2;

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        {/* Pad Footing Concrete */}
        <rect x={fx} y={fy} width={fw} height={fh} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />
        {/* Column Neck */}
        <rect x={colX} y={42} width={colW} height={fy - 42} fill="#111C33" stroke="#38BDF8" strokeWidth={1.8} />
        {/* Starter Dowels cranked into footing mat */}
        <path
          d={`M ${colX + 10},46 L ${colX + 10},${fy + fh - 16} L ${colX - 24},${fy + fh - 16}`}
          fill="none"
          stroke="#10B981"
          strokeWidth={2}
        />
        <path
          d={`M ${colX + colW - 10},46 L ${colX + colW - 10},${fy + fh - 16} L ${colX + colW + 24},${fy + fh - 16}`}
          fill="none"
          stroke="#10B981"
          strokeWidth={2}
        />
        {/* Bottom U-Bar X Mesh */}
        <path
          d={`M ${fx + 10},${fy + 14} L ${fx + 10},${fy + fh - 10} L ${fx + fw - 10},${fy + fh - 10} L ${fx + fw - 10},${fy + 14}`}
          fill="none"
          stroke="#FB7185"
          strokeWidth={2.2}
        />
        {/* Distribution Dots Y Mesh */}
        {Array.from({ length: 9 }, (_, i) => {
          const cx = fx + 20 + (i / 8) * (fw - 40);
          return <circle key={i} cx={cx} cy={fy + fh - 15} r={3.2} fill="#FBBF24" />;
        })}

        {/* Labels */}
        <line x1={fx} y1={fy + fh + 18} x2={fx + fw} y2={fy + fh + 18} stroke="#94A3B8" strokeWidth={1} />
        <text x={fx + fw / 2} y={fy + fh + 32} textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
          Lx = {L} mm
        </text>
        <text x={fx - 8} y={fy + fh / 2 + 4} textAnchor="end" fill="#E2E8F0" fontSize="10.5" fontFamily="monospace">
          t={t}
        </text>
        <text x={colX + colW + 10} y={76} fill="#34D399" fontSize="10" fontFamily="monospace">
          Column Starters
        </text>
        <text x={fx + 14} y={fy - 8} fill="#FDA4AF" fontSize="10.5" fontFamily="monospace">
          Bottom Mat: Φ{detail.meshBarDiaMm} c/c {detail.meshSpacingMm}mm B/W
        </text>
      </svg>
    );
  }

  if (memberType === 'shear-wall' || memberType === 'lift-core') {
    const wx = 54;
    const wy = 92;
    const ww = 310;
    const wh = Math.max(46, Math.min(72, (dimensions.tMm / 300) * 60));
    const isCore = memberType === 'lift-core';
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        <rect x={wx} y={wy} width={ww} height={wh} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />
        {/* Boundary zone closed ties */}
        <rect x={wx + 8} y={wy + 8} width={58} height={wh - 16} rx={3} fill="none" stroke="#F59E0B" strokeWidth={2} />
        <rect x={wx + ww - 66} y={wy + 8} width={58} height={wh - 16} rx={3} fill="none" stroke="#F59E0B" strokeWidth={2} />
        {/* Horizontal curtain bars */}
        <line x1={wx + 12} y1={wy + 12} x2={wx + ww - 12} y2={wy + 12} stroke="#10B981" strokeWidth={1.8} />
        <line x1={wx + 12} y1={wy + wh - 12} x2={wx + ww - 12} y2={wy + wh - 12} stroke="#10B981" strokeWidth={1.8} />
        {/* Vertical curtain dots */}
        {Array.from({ length: 10 }, (_, i) => {
          const cx = wx + 22 + (i / 9) * (ww - 44);
          return (
            <g key={i}>
              <circle cx={cx} cy={wy + 15} r={i < 2 || i > 7 ? 4.2 : 2.8} fill="#FB7185" />
              <circle cx={cx} cy={wy + wh - 15} r={i < 2 || i > 7 ? 4.2 : 2.8} fill="#FB7185" />
            </g>
          );
        })}
        <text x={wx + ww / 2} y={wy - 12} textAnchor="middle" fill="#34D399" fontSize="10.5" fontFamily="monospace">
          {isCore ? 'LIFT CORE WALL' : 'RC SHEAR WALL'} · 2×Φ{detail.meshBarDiaMm}@{detail.meshSpacingMm} V
        </text>
        <text x={wx + ww / 2} y={wy + wh + 22} textAnchor="middle" fill="#FDA4AF" fontSize="10.5" fontFamily="monospace">
          t={dimensions.tMm}mm · Bnd {detail.bottomBarCount}Φ{detail.bottomBarDiaMm} · Horz Φ{detail.topMeshBarDiaMm || 10}@{detail.topMeshSpacingMm || 200}
        </text>
      </svg>
    );
  }

  if (memberType === 'stair') {
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        {/* Stepped RC Stair Profile */}
        <path
          d="M 48,198 L 118,198 L 118,176 L 148,176 L 148,154 L 178,154 L 178,132 L 208,132 L 208,110 L 238,110 L 238,88 L 268,88 L 268,66 L 368,66 L 368,94 L 284,94 L 136,214 L 48,214 Z"
          fill="#111C33"
          stroke="#38BDF8"
          strokeWidth={2}
        />
        {/* Main inclined bottom bar */}
        <path d="M 56,207 L 132,207 L 286,86 L 360,86" fill="none" stroke="#FB7185" strokeWidth={2.5} />
        {/* Top landing negative steel */}
        <path d="M 360,74 L 258,74 L 210,112" fill="none" stroke="#10B981" strokeWidth={2} />
        {/* Distribution bar dots */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <circle
            key={i}
            cx={148 + i * 26}
            cy={192 - i * 20}
            r={2.8}
            fill="#FBBF24"
          />
        ))}
        <text x={210} y={240} textAnchor="middle" fill="#FDA4AF" fontSize="10.5" fontFamily="monospace">
          Main Φ{detail.meshBarDiaMm}@{detail.meshSpacingMm} · Dist Φ{detail.topMeshBarDiaMm || 8}@{detail.topMeshSpacingMm || 200} · Waist t={dimensions.tMm}mm
        </text>
      </svg>
    );
  }

  // Slab Section Slice
  const sw = 310;
  const sh = Math.max(46, Math.min(76, (dimensions.tMm / 250) * 65));
  const sx = 56;
  const sy = 104;
  const hasTop = Boolean(detail.topMeshBarDiaMm && detail.topMeshSpacingMm);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
      <rect x={sx} y={sy} width={sw} height={sh} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />
      {/* Bottom X Bar */}
      <line x1={sx + 8} y1={sy + sh - 10} x2={sx + sw - 8} y2={sy + sh - 10} stroke="#FB7185" strokeWidth={2.2} />
      {/* Bottom Y Dots */}
      {Array.from({ length: 11 }, (_, i) => (
        <circle key={i} cx={sx + 18 + (i / 10) * (sw - 36)} cy={sy + sh - 15} r={3} fill="#FDA4AF" />
      ))}
      {/* Top Support Edge Strips */}
      {hasTop && (
        <>
          <path d={`M ${sx + 8},${sy + 24} L ${sx + 8},${sy + 10} L ${sx + 92},${sy + 10}`} fill="none" stroke="#10B981" strokeWidth={2} />
          <path d={`M ${sx + sw - 8},${sy + 24} L ${sx + sw - 8},${sy + 10} L ${sx + sw - 92},${sy + 10}`} fill="none" stroke="#10B981" strokeWidth={2} />
          <text x={sx + sw / 2} y={sy - 14} textAnchor="middle" fill="#34D399" fontSize="10.5" fontFamily="monospace">
            Top Edge: Φ{detail.topMeshBarDiaMm} c/c {detail.topMeshSpacingMm}mm
          </text>
        </>
      )}
      <text x={sx - 8} y={sy + sh / 2 + 4} textAnchor="end" fill="#E2E8F0" fontSize="10.5" fontFamily="monospace">
        t={dimensions.tMm}
      </text>
      <text x={sx + sw / 2} y={sy + sh + 26} textAnchor="middle" fill="#FDA4AF" fontSize="11" fontFamily="monospace">
        Bottom Mesh: Φ{detail.meshBarDiaMm} c/c {detail.meshSpacingMm}mm B/W
      </text>
    </svg>
  );
};

const RebarPlanElevationSvg: React.FC<{ data: MemberRebarDetailOutput }> = ({ data }) => {
  const W = 440;
  const H = 260;
  const { memberType, detail, dimensions } = data;

  if (isBeamComponentType(memberType)) {
    const bx = 46;
    const bw = 348;
    const by = 82;
    const bh = 88;
    const stirrupCount = Math.min(18, Math.max(6, Math.round((dimensions.spanM * 1000) / detail.stirrupSpacingMm / 2)));

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        {/* Left & Right Column Supports */}
        <rect x={22} y={36} width={28} height={175} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />
        <rect x={390} y={36} width={28} height={175} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />

        {/* Beam Outline */}
        <rect x={bx} y={by} width={bw} height={bh} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />

        {/* Stirrup Vertical Lines */}
        {Array.from({ length: stirrupCount }, (_, i) => {
          const sx = bx + 16 + (i / (stirrupCount - 1)) * (bw - 32);
          return <line key={i} x1={sx} y1={by + 10} x2={sx} y2={by + bh - 10} stroke="#F59E0B" strokeWidth={1.3} opacity={0.85} />;
        })}

        {/* Top Hooked Longitudinal Bar */}
        <path
          d={`M ${bx - 12},${by + 48} L ${bx - 12},${by + 11} L ${bx + bw + 12},${by + 11} L ${bx + bw + 12},${by + 48}`}
          fill="none"
          stroke="#10B981"
          strokeWidth={2.4}
        />
        {/* Bottom Hooked Longitudinal Bar */}
        <path
          d={`M ${bx - 16},${by + 36} L ${bx - 16},${by + bh - 11} L ${bx + bw + 16},${by + bh - 11} L ${bx + bw + 16},${by + 36}`}
          fill="none"
          stroke="#FB7185"
          strokeWidth={2.4}
        />

        {/* Callouts */}
        {(() => {
          const topLine = data.lines.find((l) => /top/i.test(l.roleLabel || l.barMark || ''));
          const botLine = data.lines.find((l) => /bot/i.test(l.roleLabel || l.barMark || ''));
          return (
            <>
              <text x={W / 2} y={by - 14} textAnchor="middle" fill="#34D399" fontSize="11" fontFamily="monospace">
                {detail.topBarCount}Φ{detail.topBarDiaMm} Top (L = {(topLine?.shapeLengthM ?? dimensions.spanM).toFixed(2)}m)
              </text>
              <text x={W / 2} y={by + bh + 18} textAnchor="middle" fill="#FDA4AF" fontSize="11" fontFamily="monospace">
                {detail.bottomBarCount}Φ{detail.bottomBarDiaMm} Bot (L = {(botLine?.shapeLengthM ?? dimensions.spanM).toFixed(2)}m)
              </text>
            </>
          );
        })()}

        {/* Clear Span Dim */}
        <line x1={bx} y1={222} x2={bx + bw} y2={222} stroke="#94A3B8" strokeWidth={1} />
        <line x1={bx} y1={214} x2={bx} y2={228} stroke="#64748B" strokeWidth={1} />
        <line x1={bx + bw} y1={214} x2={bx + bw} y2={228} stroke="#64748B" strokeWidth={1} />
        <text x={W / 2} y={238} textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
          Span L = {dimensions.spanM.toFixed(2)} m · Stirrups Φ{detail.stirrupDiaMm} @ {detail.stirrupSpacingMm}mm
        </text>
      </svg>
    );
  }

  if (memberType === 'column') {
    const cx = 140;
    const cw = 72;
    const cy = 44;
    const ch = 166;
    const linkCount = Math.min(14, Math.max(6, Math.round((dimensions.hMm / detail.stirrupSpacingMm) * 0.6)));

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
        {/* Lower & Upper Slab Bands */}
        <rect x={70} y={cy + ch} width={212} height={20} fill="#1E293B" stroke="#475569" strokeWidth={1.2} />
        <rect x={70} y={cy - 20} width={212} height={20} fill="#1E293B" stroke="#475569" strokeWidth={1.2} />
        {/* Column Shaft */}
        <rect x={cx} y={cy} width={cw} height={ch} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />

        {/* Vertical Main Bars with Upper Starter */}
        <line x1={cx + 10} y1={cy - 32} x2={cx + 10} y2={cy + ch} stroke="#FB7185" strokeWidth={2.5} />
        <line x1={cx + cw - 10} y1={cy - 32} x2={cx + cw - 10} y2={cy + ch} stroke="#FB7185" strokeWidth={2.5} />
        {/* Lap Splice Zone */}
        <line x1={cx + 15} y1={cy + ch - 46} x2={cx + 15} y2={cy + ch + 14} stroke="#10B981" strokeWidth={2} strokeDasharray="4 2" />
        <line x1={cx + cw - 15} y1={cy + ch - 46} x2={cx + cw - 15} y2={cy + ch + 14} stroke="#10B981" strokeWidth={2} strokeDasharray="4 2" />

        {/* Lateral Ties */}
        {Array.from({ length: linkCount }, (_, i) => {
          const ly = cy + 10 + (i / (linkCount - 1)) * (ch - 20);
          return <line key={i} x1={cx + 8} y1={ly} x2={cx + cw - 8} y2={ly} stroke="#F59E0B" strokeWidth={1.5} />;
        })}

        {/* Height Dim */}
        <line x1={cx - 24} y1={cy} x2={cx - 24} y2={cy + ch} stroke="#94A3B8" strokeWidth={1} />
        <text x={cx - 30} y={cy + ch / 2 + 4} textAnchor="end" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
          H={dimensions.spanM.toFixed(2)}m
        </text>

        {/* Callouts */}
        <text x={cx + cw + 22} y={70} fill="#34D399" fontSize="10.5" fontFamily="monospace">
          Upper Starter: {detail.lapMultiplier}d
        </text>
        <text x={cx + cw + 22} y={118} fill="#FDA4AF" fontSize="11" fontFamily="monospace">
          {detail.bottomBarCount}Φ{detail.bottomBarDiaMm} Vertical
        </text>
        <text x={cx + cw + 22} y={136} fill="#FBBF24" fontSize="10.5" fontFamily="monospace">
          Links Φ{detail.stirrupDiaMm} @ {detail.stirrupSpacingMm}
        </text>
        <text x={cx + cw + 22} y={182} fill="#34D399" fontSize="10.5" fontFamily="monospace">
          Splice Zone ({((detail.lapMultiplier * detail.bottomBarDiaMm) / 1000).toFixed(2)}m)
        </text>
      </svg>
    );
  }

  // Footing or Slab Plan Layout
  const maxBox = 164;
  const aspect = dimensions.lxM / Math.max(0.2, dimensions.lyM);
  const pw = aspect >= 1 ? maxBox : maxBox * aspect;
  const ph = aspect >= 1 ? maxBox / aspect : maxBox;
  const px = (W - pw) / 2 - 16;
  const py = (H - ph) / 2 - 10;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
      <rect x={px} y={py} width={pw} height={ph} fill="#111C33" stroke="#38BDF8" strokeWidth={2} />
      {/* X bars */}
      {Array.from({ length: 6 }, (_, i) => {
        const y = py + 12 + (i / 5) * (ph - 24);
        return <line key={`x-${i}`} x1={px + 8} y1={y} x2={px + pw - 8} y2={y} stroke="#FB7185" strokeWidth={1.5} />;
      })}
      {/* Y bars */}
      {Array.from({ length: 6 }, (_, i) => {
        const x = px + 12 + (i / 5) * (pw - 24);
        return <line key={`y-${i}`} x1={x} y1={py + 8} x2={x} y2={py + ph - 8} stroke="#F59E0B" strokeWidth={1.3} opacity={0.85} />;
      })}

      {/* Column Pedestal for Footing */}
      {memberType === 'footing' && (
        <rect
          x={px + pw / 2 - 14}
          y={py + ph / 2 - 14}
          width={28}
          height={28}
          fill="#0F172A"
          stroke="#10B981"
          strokeWidth={1.8}
        />
      )}

      {/* Top Support Strip Dashed Lines for Slab */}
      {memberType === 'slab' && detail.topMeshBarDiaMm && (
        <rect
          x={px + 4}
          y={py + 4}
          width={pw - 8}
          height={ph - 8}
          fill="none"
          stroke="#10B981"
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
      )}

      {/* Plan Dimensions */}
      <line x1={px} y1={py + ph + 16} x2={px + pw} y2={py + ph + 16} stroke="#94A3B8" strokeWidth={1} />
      <text x={px + pw / 2} y={py + ph + 30} textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
        Lx = {dimensions.lxM.toFixed(2)} m
      </text>
      <line x1={px - 16} y1={py} x2={px - 16} y2={py + ph} stroke="#94A3B8" strokeWidth={1} />
      <text x={px - 22} y={py + ph / 2 + 4} textAnchor="end" fill="#E2E8F0" fontSize="11" fontFamily="monospace">
        Ly={dimensions.lyM.toFixed(2)}m
      </text>
      <text x={px + pw + 14} y={py + ph / 2} fill="#FDA4AF" fontSize="10.5" fontFamily="monospace">
        Φ{detail.meshBarDiaMm}@{detail.meshSpacingMm}
      </text>
      <text x={px + pw + 14} y={py + ph / 2 + 15} fill="#94A3B8" fontSize="10" fontFamily="monospace">
        B/W Mesh
      </text>
    </svg>
  );
};
