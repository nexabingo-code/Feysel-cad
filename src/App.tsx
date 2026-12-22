import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Calculator,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  Database,
  Download,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  LayoutGrid,
  Loader2,
  PanelLeft,
  PanelRight,
  PenTool,
  Redo2,
  Ruler,
  Save,
  Search,
  Table2,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { LeftSidebar } from './components/LeftSidebar';
import { TakeoffCanvas } from './components/TakeoffCanvas';
import { Structural3DViewer } from './components/Structural3DViewer';
import { BarScheduleWorkspace } from './components/BarScheduleWorkspace';
import { EstimateSubTab, EstimateWorkspace } from './components/EstimateWorkspace';
import { CommandPalette } from './components/CommandPalette';
import { SheetGalleryModal } from './components/SheetGalleryModal';
import { RightPanel } from './components/RightPanel';
import { SupabaseSetupModal } from './components/SupabaseSetupModal';
import { RebarDetailingModal } from './components/RebarDetailingModal';
import { CadExportModal } from './components/CadExportModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SplashScreen } from './components/SplashScreen';
import { EtabsDefineModal, EtabsDefineTab } from './components/EtabsDefineModal';
import { PaymentSheetTab, PaymentWorkbookView } from './components/PaymentWorkbookView';
import {
  DEFAULT_PAYMENT_META,
  loadPaymentMeta,
  PaymentSheetMeta,
  savePaymentMeta,
} from './utils/paymentFormat';
import {
  DEFAULT_ETABS_LIBRARY,
  EtabsLibraryState,
  loadEtabsLibrary,
  memberKindToComponentType,
  MemberSection,
  saveEtabsLibrary,
} from './types/etabs';
import {
  BidReadinessCheck,
  loadOpenTakeoffState,
  OpenTakeoffWorkspaceState,
  saveOpenTakeoffState,
} from './utils/openTakeoffData';
import {
  BoqDivision,
  BoqRateConfig,
  CadMeasureLine,
  COMPONENT_PRESETS,
  DEFAULT_BOQ_RATES,
  DEFAULT_CLASSIFICATIONS,
  HcbThicknessCm,
  isBeamComponentType,
  isRcDetailComponentType,
  ItemDimensions,
  migrateLegacyClassificationsAndItems,
  ParsedElementSpec,
  PlanSheet,
  Point,
  ProjectRecord,
  RebarDetailConfig,
  RebarEntry,
  StructuralComponentType,
  StructuralGridConfig,
  TakeoffClassification,
  TakeoffItem,
  ToolMode,
} from './types/takeoff';
import { loadPlanFiles } from './utils/pdfLoader';
import { generateSampleFloorPlanSheet } from './utils/samplePlan';
import { exportTakeoffToExcel } from './utils/excelExport';
import {
  computeMemberRebarDetail,
  detailedLineToRebarEntry,
  resolveItemComponentType,
} from './utils/rebarDetailing';
import { CONTINUOUS_GB_MEMBER_ID } from './utils/continuousGradeBeam';
import {
  enforceGradeBeamExclusivity,
  getContinuousGbSheetIds,
  pruneOrphanedRebarEntries,
  renameLinkedRebarMemberLabel,
  syncLinkedRebarForItems,
} from './utils/rebarSync';
import {
  createRemoteProject,
  isSupabaseConfigured,
  listProjects,
  loadProjectSnapshot,
  saveProjectSnapshot,
} from './utils/supabaseClient';
import {
  deleteLocalProject,
  downloadFeyselProjectBundle,
  listLocalProjects,
  loadLocalProjectSnapshot,
  LocalFileHandle,
  parseFeyselProjectBundle,
  saveFeyselProjectToComputer,
  saveLocalProjectSnapshot,
} from './utils/localProjects';
import { createBlankCadSheet } from './utils/cadEdit';
import { rescaleStructuralGridForScale } from './utils/gridSystem';
import { computeEurocodeBoq } from './utils/geometry';
import { BimWorkspace } from './components/BimWorkspace';
import {
  BIM_LEVEL_COLORS,
  BimColorMode,
  BimElementMetadata,
  BimProjectSettings,
  BuildingLevel,
  DEFAULT_BIM_SETTINGS,
  DEFAULT_BIM_SETTINGS_KEY,
  DEFAULT_BUILDING_LEVELS_KEY,
} from './types/bim';
import {
  createDefaultBuildingLevels,
  reconcileBuildingLevelsWithSheets,
  runBimClashDetection,
} from './utils/bimEngine';
import { downloadIfc4File } from './utils/ifcExport';

const MAX_UNDO_HISTORY = 40;

const STANDARD_EC2_SPECS: Array<Omit<ParsedElementSpec, 'id'>> = [
  {
    mark: 'C1',
    memberType: 'column',
    widthMm: 300,
    depthMm: 3000,
    thicknessMm: 300,
    reinforcement: {
      mainBars: '8Φ16',
      stirrups: 'Φ8 c/c 150mm',
      summary: '8Φ16 · Φ8 c/c 150mm',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'F1',
    memberType: 'footing',
    widthMm: 1500,
    depthMm: 1500,
    thicknessMm: 450,
    reinforcement: {
      mesh: 'Φ12 c/c 150mm B/W',
      summary: 'Φ12 c/c 150mm B/W',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'GB1',
    memberType: 'grade-beam',
    widthMm: 250,
    depthMm: 400,
    reinforcement: {
      mainBars: '3Φ16 T + 3Φ16 B',
      stirrups: 'Φ8 c/c 150mm',
      summary: '3Φ16 T + 3Φ16 B · Φ8 c/c 150mm',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'IB1',
    memberType: 'intermediate-beam',
    widthMm: 250,
    depthMm: 450,
    reinforcement: {
      mainBars: '3Φ16 T + 3Φ16 B',
      stirrups: 'Φ8 c/c 150mm',
      summary: '3Φ16 T + 3Φ16 B · Φ8 c/c 150mm',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'TTB1',
    memberType: 'top-tie-beam',
    widthMm: 200,
    depthMm: 300,
    reinforcement: {
      mainBars: '2Φ14 T + 2Φ14 B',
      stirrups: 'Φ8 c/c 180mm',
      summary: '2Φ14 T + 2Φ14 B · Φ8 c/c 180mm',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'FB1',
    memberType: 'beam',
    widthMm: 250,
    depthMm: 450,
    reinforcement: {
      mainBars: '3Φ16 T + 3Φ16 B',
      stirrups: 'Φ8 c/c 150mm',
      summary: '3Φ16 T + 3Φ16 B · Φ8 c/c 150mm',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'S1',
    memberType: 'slab',
    thicknessMm: 150,
    reinforcement: {
      mesh: 'Φ10 c/c 180mm T&B',
      summary: 'Φ10 c/c 180mm T&B',
    },
    concreteGrade: 'C25/30',
    materialSpec: 'C25/30 RC',
  },
  {
    mark: 'W1',
    memberType: 'hcb-wall',
    depthMm: 2800,
    thicknessMm: 200,
    reinforcement: { summary: 'Class B HCB Mortar 1:3' },
    materialSpec: '20cm HCB',
  },
  {
    mark: 'TR1',
    memberType: 'truss',
    widthMm: 100,
    depthMm: 1200,
    reinforcement: { summary: 'RHS 60×40×3mm Chords · 18° Pitch' },
    materialSpec: 'RHS Steel Truss',
  },
  {
    mark: 'RF1',
    memberType: 'roofing',
    thicknessMm: 5,
    reinforcement: { summary: 'EGA-400 Prepainted 0.5mm · 18° Pitch' },
    materialSpec: 'EGA-400 Roof Sheet',
  },
  {
    mark: 'D1',
    memberType: 'door',
    widthMm: 900,
    depthMm: 2100,
    reinforcement: { summary: 'Timber / Metal Frame' },
    materialSpec: '900×2100 Door',
  },
  {
    mark: 'WN1',
    memberType: 'window',
    widthMm: 1500,
    depthMm: 1200,
    reinforcement: { summary: 'Aluminum Glazed' },
    materialSpec: '1500×1200 Window',
  },
];

export default function App() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('Meridian CAD Takeoff');
  const [projectsList, setProjectsList] = useState<ProjectRecord[]>([]);
  const [localProjectsList, setLocalProjectsList] = useState<ProjectRecord[]>(() =>
    listLocalProjects()
  );
  const [showLoadDropdown, setShowLoadDropdown] = useState(false);
  const [showExportDropdown, setShowExportDropdown] = useState(false);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [showRebarModal, setShowRebarModal] = useState(false);
  const [rebarFocusItemId, setRebarFocusItemId] = useState<string | null>(null);
  const [showCadExportModal, setShowCadExportModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'local' | 'saving' | 'saved' | 'error'>(
    isSupabaseConfigured ? 'saved' : 'local'
  );

  const [showSplash, setShowSplash] = useState(true);
  const [etabsLibrary, setEtabsLibrary] = useState<EtabsLibraryState>(() =>
    typeof window !== 'undefined' ? loadEtabsLibrary() : DEFAULT_ETABS_LIBRARY
  );
  const [activeSectionId, setActiveSectionId] = useState<string>(
    () => (typeof window !== 'undefined' ? loadEtabsLibrary().sections[0]?.id : 'sec-c1') || 'sec-c1'
  );
  const [etabsDefineModal, setEtabsDefineModal] = useState<{
    open: boolean;
    tab: EtabsDefineTab;
    sectionId?: string | null;
  }>({ open: false, tab: 'materials', sectionId: null });
  const [paymentMeta, setPaymentMeta] = useState<PaymentSheetMeta>(() =>
    typeof window !== 'undefined' ? loadPaymentMeta() : DEFAULT_PAYMENT_META
  );
  const [paymentWorkbookModal, setPaymentWorkbookModal] = useState<{
    open: boolean;
    tab: PaymentSheetTab;
  }>({ open: false, tab: 'boq' });
  // Default sidebars collapsed so the drafting viewport gets maximum free space
  const [showLeftSidebar, setShowLeftSidebar] = useState(false);
  const [showRightPanel, setShowRightPanel] = useState(false);

  const [sheets, setSheets] = useState<PlanSheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [classifications, setClassifications] = useState<TakeoffClassification[]>(
    DEFAULT_CLASSIFICATIONS
  );
  const [activeClassificationId, setActiveClassificationId] = useState<string>(
    DEFAULT_CLASSIFICATIONS[0].id
  );
  const [activeComponentType, setActiveComponentType] =
    useState<StructuralComponentType>('room-finish');
  const [items, setItems] = useState<TakeoffItem[]>([]);
  const [historyPast, setHistoryPast] = useState<
    Array<{
      items: TakeoffItem[];
      sheets: PlanSheet[];
      rebarEntries: RebarEntry[];
      classifications: TakeoffClassification[];
    }>
  >([]);
  const [historyFuture, setHistoryFuture] = useState<
    Array<{
      items: TakeoffItem[];
      sheets: PlanSheet[];
      rebarEntries: RebarEntry[];
      classifications: TakeoffClassification[];
    }>
  >([]);

  const [parsedElements, setParsedElements] = useState<ParsedElementSpec[]>([]);
  const [rebarEntries, setRebarEntries] = useState<RebarEntry[]>([]);
  const [rates, setRates] = useState<BoqRateConfig>(DEFAULT_BOQ_RATES);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ itemId: string; nonce: number } | null>(null);
  const [tool, setTool] = useState<ToolMode>('select');
  const [workspaceMode, setWorkspaceMode] = useState<
    'drafting' | 'bar-schedule' | 'takeoff' | 'estimate' | 'bim' | '3d'
  >('drafting');
  const [estimateTab, setEstimateTab] = useState<EstimateSubTab>('assemblies');
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showSheetGallery, setShowSheetGallery] = useState(false);
  const [openTakeoffState, setOpenTakeoffState] = useState<OpenTakeoffWorkspaceState>(() =>
    loadOpenTakeoffState()
  );

  // BIM State: Multi-storey Levels, IFC Project Settings, Clash Resolution & 3D BIM Modes
  const [buildingLevels, setBuildingLevels] = useState<BuildingLevel[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(DEFAULT_BUILDING_LEVELS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // fallback to defaults
      }
    }
    return createDefaultBuildingLevels([]);
  });
  const [bimSettings, setBimSettings] = useState<BimProjectSettings>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(DEFAULT_BIM_SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return { ...DEFAULT_BIM_SETTINGS, ...parsed };
          }
        }
      } catch {
        // fallback to defaults
      }
    }
    return DEFAULT_BIM_SETTINGS;
  });
  const [resolvedClashIds, setResolvedClashIds] = useState<Set<string>>(() => new Set());
  const [bim3dColorMode, setBim3dColorMode] = useState<BimColorMode>('material');
  const [bimMaxPhaseOrder, setBimMaxPhaseOrder] = useState<number | null>(null);
  const [clashRefreshTick, setClashRefreshTick] = useState(0);

  useEffect(() => {
    saveOpenTakeoffState(openTakeoffState);
  }, [openTakeoffState]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEFAULT_BUILDING_LEVELS_KEY, JSON.stringify(buildingLevels));
    } catch {
      // ignore quota error
    }
  }, [buildingLevels]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEFAULT_BIM_SETTINGS_KEY, JSON.stringify(bimSettings));
    } catch {
      // ignore quota error
    }
  }, [bimSettings]);

  // Keep Building Levels synchronized with loaded sheets
  useEffect(() => {
    setBuildingLevels((prev) => {
      const next = reconcileBuildingLevelsWithSheets(prev, sheets);
      if (
        next.length === prev.length &&
        next.every(
          (l, i) =>
            l.id === prev[i]?.id &&
            l.sheetId === prev[i]?.sheetId &&
            l.elevationM === prev[i]?.elevationM
        )
      ) {
        return prev;
      }
      return next;
    });
  }, [sheets]);

  // Lifted 2D CAD workspace preferences, tape measurements & per-sheet zoom/pan across 2D <-> 3D
  const [measureLinesBySheet, setMeasureLinesBySheet] = useState<
    Record<string, CadMeasureLine[]>
  >({});
  const [cadPrefs, setCadPrefs] = useState<{
    orthoMode: boolean;
    osnapEnabled: boolean;
    showGrid: boolean;
    showCrosshair: boolean;
    sheetViewMode: 'normal' | 'dim' | 'blueprint';
  }>({
    orthoMode: false,
    osnapEnabled: true,
    showGrid: false,
    showCrosshair: true,
    sheetViewMode: 'normal',
  });
  const persistedTransformsRef = useRef<
    Record<string, { scale: number; tx: number; ty: number }>
  >({});
  const loadDropdownRef = useRef<HTMLDivElement>(null);
  const exportDropdownRef = useRef<HTMLDivElement>(null);
  const bundleInputRef = useRef<HTMLInputElement>(null);
  const cadFileInputRef = useRef<HTMLInputElement>(null);
  const computerFileHandleRef = useRef<LocalFileHandle | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || null,
    [sheets, activeSheetId]
  );

  // Synchronous refs so Undo/Redo and batched operations never rely on stale closures or nested updaters
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const sheetsRef = useRef(sheets);
  sheetsRef.current = sheets;
  const rebarEntriesRef = useRef(rebarEntries);
  rebarEntriesRef.current = rebarEntries;
  const classificationsRef = useRef(classifications);
  classificationsRef.current = classifications;
  const historyPastRef = useRef(historyPast);
  historyPastRef.current = historyPast;
  const historyFutureRef = useRef(historyFuture);
  historyFutureRef.current = historyFuture;

  const pushHistory = useCallback(
    (override?: {
      items?: TakeoffItem[];
      sheets?: PlanSheet[];
      rebarEntries?: RebarEntry[];
      classifications?: TakeoffClassification[];
    }) => {
      const snap = {
        items: override?.items ?? itemsRef.current,
        sheets: override?.sheets ?? sheetsRef.current,
        rebarEntries: override?.rebarEntries ?? rebarEntriesRef.current,
        classifications: override?.classifications ?? classificationsRef.current,
      };
      const nextPast = [...historyPastRef.current.slice(-(MAX_UNDO_HISTORY - 1)), snap];
      historyPastRef.current = nextPast;
      historyFutureRef.current = [];
      setHistoryPast(nextPast);
      setHistoryFuture([]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    const currentSnap = {
      items: itemsRef.current,
      sheets: sheetsRef.current,
      rebarEntries: rebarEntriesRef.current,
      classifications: classificationsRef.current,
    };
    const nextPast = past.slice(0, -1);
    const nextFuture = [currentSnap, ...historyFutureRef.current.slice(0, MAX_UNDO_HISTORY - 1)];

    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    itemsRef.current = previous.items;
    sheetsRef.current = previous.sheets;
    rebarEntriesRef.current = previous.rebarEntries;
    classificationsRef.current = previous.classifications;

    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    setItems(previous.items);
    setSheets(previous.sheets);
    setRebarEntries(previous.rebarEntries);
    setClassifications(previous.classifications);
    setSelectedItemId((cur) =>
      cur && previous.items.some((i) => i.id === cur) ? cur : null
    );
  }, []);

  const handleRedo = useCallback(() => {
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const next = future[0];
    const currentSnap = {
      items: itemsRef.current,
      sheets: sheetsRef.current,
      rebarEntries: rebarEntriesRef.current,
      classifications: classificationsRef.current,
    };
    const nextPast = [...historyPastRef.current.slice(-(MAX_UNDO_HISTORY - 1)), currentSnap];
    const nextFuture = future.slice(1);

    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    itemsRef.current = next.items;
    sheetsRef.current = next.sheets;
    rebarEntriesRef.current = next.rebarEntries;
    classificationsRef.current = next.classifications;

    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    setItems(next.items);
    setSheets(next.sheets);
    setRebarEntries(next.rebarEntries);
    setClassifications(next.classifications);
    setSelectedItemId((cur) =>
      cur && next.items.some((i) => i.id === cur) ? cur : null
    );
  }, []);

  // Load Supabase project list on mount if configured
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    listProjects()
      .then((list) => setProjectsList(list))
      .catch(() => {
        // Table may not be created yet; user can open SQL Setup
      });
  }, []);

  // Track unsaved edits & guard browser close when work is unsaved
  useEffect(() => {
    if (isHydratingRef.current) return;
    if (sheets.length > 0 || items.length > 0 || rebarEntries.length > 0) {
      setHasUnsavedChanges(true);
    }
  }, [projectName, sheets, classifications, items, parsedElements, rebarEntries, rates]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && (sheets.length > 0 || items.length > 0 || rebarEntries.length > 0)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges, sheets.length, items.length, rebarEntries.length]);

  // Close File & Export dropdowns on outside click or Escape
  useEffect(() => {
    if (!showLoadDropdown && !showExportDropdown) return;
    const onPointerDown = (e: MouseEvent) => {
      if (loadDropdownRef.current && !loadDropdownRef.current.contains(e.target as Node)) {
        setShowLoadDropdown(false);
      }
      if (exportDropdownRef.current && !exportDropdownRef.current.contains(e.target as Node)) {
        setShowExportDropdown(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLoadDropdown(false);
        setShowExportDropdown(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showLoadDropdown, showExportDropdown]);

  // Debounced auto-save to Supabase only for remote cloud projects (never send 'local-*' IDs to UUID column)
  const saveTimerRef = useRef<number | null>(null);
  const isHydratingRef = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured || isHydratingRef.current) return;
    if (projectId && projectId.startsWith('local-')) return;
    if (!projectId && sheets.length === 0 && items.length === 0 && rebarEntries.length === 0) {
      return;
    }

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveStatus('saving');

    saveTimerRef.current = window.setTimeout(async () => {
      try {
        let activeProjId = projectId && !projectId.startsWith('local-') ? projectId : null;
        if (!activeProjId) {
          const created = await createRemoteProject(projectName);
          activeProjId = created.id;
          setProjectId(created.id);
          setProjectsList((prev) => [created, ...prev]);
        }

        const syncedSheets = await saveProjectSnapshot({
          projectId: activeProjId,
          projectName,
          sheets,
          classifications,
          items,
          rebarEntries,
          parsedElements,
          rates,
        });

        const needsStorageUpdate = syncedSheets.some(
          (s, idx) => s.storageUrl && s.storageUrl !== sheets[idx]?.storageUrl
        );
        if (needsStorageUpdate) {
          isHydratingRef.current = true;
          setSheets(syncedSheets);
          setTimeout(() => {
            isHydratingRef.current = false;
          }, 50);
        }

        setSaveStatus('saved');
        setHasUnsavedChanges(false);
      } catch {
        setSaveStatus('error');
      }
    }, 1200);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [projectId, projectName, sheets, classifications, items, parsedElements, rebarEntries, rates]);

  const justSavedTimerRef = useRef<number | null>(null);

  const handleSaveProject = useCallback(async () => {
    setErrorBanner(null);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const markJustSaved = () => {
      setJustSaved(true);
      setHasUnsavedChanges(false);
      if (justSavedTimerRef.current) window.clearTimeout(justSavedTimerRef.current);
      justSavedTimerRef.current = window.setTimeout(() => setJustSaved(false), 2000);
    };

    if (isSupabaseConfigured) {
      try {
        setSaveStatus('saving');
        let activeProjId = projectId && !projectId.startsWith('local-') ? projectId : null;
        if (!activeProjId) {
          const created = await createRemoteProject(projectName);
          activeProjId = created.id;
          setProjectId(created.id);
          setProjectsList((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
        }

        const syncedSheets = await saveProjectSnapshot({
          projectId: activeProjId,
          projectName,
          sheets,
          classifications,
          items,
          rebarEntries,
          parsedElements,
          rates,
        });

        const needsStorageUpdate = syncedSheets.some(
          (s, idx) => s.storageUrl && s.storageUrl !== sheets[idx]?.storageUrl
        );
        if (needsStorageUpdate) {
          isHydratingRef.current = true;
          setSheets(syncedSheets);
          setTimeout(() => {
            isHydratingRef.current = false;
          }, 50);
        }

        setSaveStatus('saved');
        markJustSaved();
      } catch (err) {
        setSaveStatus('error');
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to save project to Supabase.'
        );
        return;
      }
    }

    // Also persist locally using IndexedDB for drawings/CAD vectors + compact localStorage index
    try {
      const localId =
        projectId && projectId.startsWith('local-') ? projectId : `local-${projectId || Date.now()}`;
      const savedProj = await saveLocalProjectSnapshot({
        project: {
          id: localId,
          name: projectName,
        },
        sheets,
        activeSheetId,
        classifications,
        items,
        parsedElements,
        rebarEntries,
        rates,
      });
      if (!isSupabaseConfigured) {
        setProjectId(savedProj.id);
        setSaveStatus('saved');
      }
      setLocalProjectsList(listLocalProjects());
      markJustSaved();
    } catch {
      if (!isSupabaseConfigured) {
        setSaveStatus('error');
        setErrorBanner(
          'Unable to persist project in browser storage. Use "Export .feysel" in the Load menu to save a portable backup.'
        );
      }
    }
  }, [
    projectId,
    projectName,
    sheets,
    activeSheetId,
    classifications,
    items,
    parsedElements,
    rebarEntries,
    rates,
  ]);

  // Global Ctrl+S, Ctrl+Z / Cmd+Z (Undo), Ctrl+Y / Cmd+Shift+Z (Redo), [, ], and ? shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        return;
      }

      if (isTextInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === '[' && !e.ctrlKey && !e.metaKey) {
        setShowLeftSidebar((v) => !v);
      } else if (e.key === ']' && !e.ctrlKey && !e.metaKey) {
        setShowRightPanel((v) => !v);
      } else if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveProject, handleUndo, handleRedo]);

  const resetProjectWorkspace = useCallback(() => {
    isHydratingRef.current = true;
    persistedTransformsRef.current = {};
    setProjectId(null);
    setProjectName(`Takeoff Project ${new Date().toLocaleDateString()}`);
    setSheets([]);
    setActiveSheetId(null);
    setClassifications(DEFAULT_CLASSIFICATIONS);
    setItems([]);
    setHistoryPast([]);
    setHistoryFuture([]);
    setParsedElements([]);
    setRebarEntries([]);
    setRates(DEFAULT_BOQ_RATES);
    setMeasureLinesBySheet({});
    setSelectedItemId(null);
    setHasUnsavedChanges(false);
    setSaveStatus(isSupabaseConfigured ? 'saved' : 'local');
    setTimeout(() => {
      isHydratingRef.current = false;
    }, 100);
  }, []);

  const handleNewProject = () => {
    if (
      hasUnsavedChanges &&
      (sheets.length > 0 || items.length > 0 || rebarEntries.length > 0)
    ) {
      setConfirmAction({
        title: 'Start New Project?',
        message:
          'You have unsaved changes in the current project. Starting a new project will clear the current sheets, traced quantities, and rebar schedule.',
        confirmLabel: 'Create New Project',
        destructive: true,
        onConfirm: () => {
          setConfirmAction(null);
          resetProjectWorkspace();
        },
      });
      return;
    }
    resetProjectWorkspace();
  };

  const applyLoadedLocalSnapshot = useCallback(
    (localSnap: {
      project: ProjectRecord;
      sheets: PlanSheet[];
      activeSheetId: string | null;
      classifications: TakeoffClassification[];
      items: TakeoffItem[];
      parsedElements: ParsedElementSpec[];
      rebarEntries: RebarEntry[];
      rates: BoqRateConfig;
    }) => {
      isHydratingRef.current = true;
      persistedTransformsRef.current = {};
      setProjectId(localSnap.project.id);
      setProjectName(localSnap.project.name);
      setSheets(localSnap.sheets);
      setActiveSheetId(localSnap.activeSheetId || localSnap.sheets[0]?.id || null);
      let loadedCls: TakeoffClassification[];
      let loadedItems: TakeoffItem[];
      if (localSnap.classifications?.length) {
        const migrated = migrateLegacyClassificationsAndItems(
          localSnap.classifications,
          localSnap.items || []
        );
        loadedCls = migrated.classifications;
        loadedItems = migrated.items;
      } else {
        loadedCls = DEFAULT_CLASSIFICATIONS;
        loadedItems = localSnap.items || [];
      }
      setClassifications(loadedCls);
      setItems(loadedItems);
      setParsedElements(localSnap.parsedElements || []);
      const cleanedRebar = enforceGradeBeamExclusivity(
        pruneOrphanedRebarEntries(
          localSnap.rebarEntries || [],
          new Set(loadedItems.map((i) => i.id)),
          new Set(localSnap.sheets.map((s) => s.id))
        ),
        loadedItems,
        loadedCls,
        'continuous'
      );
      setRebarEntries(cleanedRebar);
      setRates({ ...DEFAULT_BOQ_RATES, ...(localSnap.rates || {}) });
      setMeasureLinesBySheet({});
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedItemId(null);
      setHasUnsavedChanges(false);
      setSaveStatus('saved');
      setTimeout(() => {
        isHydratingRef.current = false;
      }, 100);
    },
    []
  );

  const handleLoadProject = async (targetProjectId: string) => {
    setShowLoadDropdown(false);
    setErrorBanner(null);

    if (targetProjectId.startsWith('local-')) {
      const localSnap = await loadLocalProjectSnapshot(targetProjectId);
      if (!localSnap) {
        setErrorBanner('Saved local project could not be found.');
        return;
      }
      applyLoadedLocalSnapshot(localSnap);
      return;
    }

    try {
      isHydratingRef.current = true;
      persistedTransformsRef.current = {};
      setSaveStatus('saving');
      const snapshot = await loadProjectSnapshot(targetProjectId);
      setProjectId(snapshot.project.id);
      setProjectName(snapshot.project.name);
      setSheets(snapshot.sheets);
      setActiveSheetId(snapshot.sheets[0]?.id || null);
      let loadedCls: TakeoffClassification[];
      let loadedItems: TakeoffItem[];
      if (snapshot.classifications?.length) {
        const migrated = migrateLegacyClassificationsAndItems(
          snapshot.classifications,
          snapshot.items || []
        );
        loadedCls = migrated.classifications;
        loadedItems = migrated.items;
      } else {
        loadedCls = DEFAULT_CLASSIFICATIONS;
        loadedItems = snapshot.items || [];
      }
      setClassifications(loadedCls);
      setItems(loadedItems);
      setParsedElements(snapshot.parsedElements || []);
      const cleanedRemoteRebar = enforceGradeBeamExclusivity(
        pruneOrphanedRebarEntries(
          snapshot.rebarEntries || [],
          new Set(loadedItems.map((i) => i.id)),
          new Set(snapshot.sheets.map((s) => s.id))
        ),
        loadedItems,
        loadedCls,
        'continuous'
      );
      setRebarEntries(cleanedRemoteRebar);
      setRates(snapshot.rates ? { ...DEFAULT_BOQ_RATES, ...snapshot.rates } : DEFAULT_BOQ_RATES);
      setMeasureLinesBySheet({});
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedItemId(null);
      setHasUnsavedChanges(false);
      setSaveStatus('saved');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load project from Supabase.');
      setSaveStatus('error');
    } finally {
      setTimeout(() => {
        isHydratingRef.current = false;
      }, 150);
    }
  };

  const showSaveNotice = useCallback((msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => {
      setSaveNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const handleSaveProjectToComputer = useCallback(
    async (forceSaveAs = false) => {
      setShowLoadDropdown(false);
      setErrorBanner(null);
      try {
        const res = await saveFeyselProjectToComputer(
          {
            project: {
              id: projectId || `local-${Date.now()}`,
              name: projectName,
            },
            sheets,
            activeSheetId,
            classifications,
            items,
            parsedElements,
            rebarEntries,
            rates,
          },
          {
            existingHandle: computerFileHandleRef.current,
            forceSaveAs,
            extras: {
              etabsLibrary,
              paymentMeta,
              openTakeoffState,
              buildingLevels,
              bimSettings,
            },
          }
        );
        if (res.cancelled) return;
        if (res.handle) {
          computerFileHandleRef.current = res.handle;
        }
        setHasUnsavedChanges(false);
        setJustSaved(true);
        if (justSavedTimerRef.current) window.clearTimeout(justSavedTimerRef.current);
        justSavedTimerRef.current = window.setTimeout(() => setJustSaved(false), 2000);
        showSaveNotice(
          res.method === 'file-system-api'
            ? `Saved to ${res.fileName} on computer`
            : `Downloaded ${res.fileName} to computer`
        );
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Unable to save project file to computer.'
        );
      }
    },
    [
      projectId,
      projectName,
      sheets,
      activeSheetId,
      classifications,
      items,
      parsedElements,
      rebarEntries,
      rates,
      etabsLibrary,
      paymentMeta,
      openTakeoffState,
      buildingLevels,
      bimSettings,
      showSaveNotice,
    ]
  );

  const handleNewBlankCad = useCallback(() => {
    setShowLoadDropdown(false);
    setErrorBanner(null);
    const { sheet } = createBlankCadSheet(`CAD Drawing ${sheets.length + 1}`);
    setSheets((prev) => [...prev, sheet]);
    setActiveSheetId(sheet.id);
    setWorkspaceMode('drafting');
    setHasUnsavedChanges(true);
    showSaveNotice(`Created blank CAD sheet "${sheet.title}"`);
  }, [sheets.length, showSaveNotice]);

  const handleExportFeyselBundle = () => {
    setShowLoadDropdown(false);
    setErrorBanner(null);
    const fileName = downloadFeyselProjectBundle(
      {
        project: {
          id: projectId || `local-${Date.now()}`,
          name: projectName,
        },
        sheets,
        activeSheetId,
        classifications,
        items,
        parsedElements,
        rebarEntries,
        rates,
      },
      { etabsLibrary, paymentMeta, openTakeoffState, buildingLevels, bimSettings }
    );
    showSaveNotice(`Downloaded ${fileName}`);
  };

  const handleImportFeyselFile = async (file: File) => {
    setShowLoadDropdown(false);
    setErrorBanner(null);
    try {
      const text = await file.text();
      const bundle = parseFeyselProjectBundle(text);
      applyLoadedLocalSnapshot(bundle.snapshot);
      if (bundle.etabsLibrary && typeof bundle.etabsLibrary === 'object') {
        handleChangeEtabsLibrary(bundle.etabsLibrary as EtabsLibraryState);
      }
      if (bundle.paymentMeta && typeof bundle.paymentMeta === 'object') {
        handleChangePaymentMeta(bundle.paymentMeta as PaymentSheetMeta);
      }
      if (bundle.openTakeoffState && typeof bundle.openTakeoffState === 'object') {
        const merged = bundle.openTakeoffState as OpenTakeoffWorkspaceState;
        setOpenTakeoffState(merged);
        saveOpenTakeoffState(merged);
      }
      if (Array.isArray(bundle.buildingLevels) && bundle.buildingLevels.length > 0) {
        setBuildingLevels(
          reconcileBuildingLevelsWithSheets(
            bundle.buildingLevels as BuildingLevel[],
            bundle.snapshot.sheets
          )
        );
      }
      if (bundle.bimSettings && typeof bundle.bimSettings === 'object') {
        setBimSettings({ ...DEFAULT_BIM_SETTINGS, ...(bundle.bimSettings as Partial<BimProjectSettings>) });
      }
      showSaveNotice(`Opened "${bundle.snapshot.project.name}" from ${file.name}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to open .feysel project file.');
    }
  };

  const handleUploadFiles = async (files: FileList | File[]) => {
    setIsLoadingFiles(true);
    setErrorBanner(null);
    try {
      const fileArr = Array.from(files);
      const bundleFile = fileArr.find((f) => {
        const low = f.name.toLowerCase();
        return low.endsWith('.feysel') || low.endsWith('.json');
      });
      if (bundleFile) {
        await handleImportFeyselFile(bundleFile);
        return;
      }

      const loaded = await loadPlanFiles(fileArr);
      if (loaded.length === 0) {
        setErrorBanner(
          'No supported CAD (.dwg, .dxf, .bin), PDF, image, or .feysel files found in selection.'
        );
        return;
      }
      setSheets((prev) => [...prev, ...loaded]);
      setActiveSheetId(loaded[0].id);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to parse uploaded file.');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleLoadSamplePlan = () => {
    setErrorBanner(null);
    const sample = generateSampleFloorPlanSheet();
    setSheets((prev) => [...prev, sample]);
    setActiveSheetId(sample.id);
    setSelectedItemId(null);
  };

  const performDeleteSheet = useCallback(
    (sheetId: string) => {
      pushHistory();
      const nextSheets = sheetsRef.current.filter((s) => s.id !== sheetId);
      sheetsRef.current = nextSheets;
      setSheets(nextSheets);
      if (activeSheetId === sheetId) {
        setActiveSheetId(nextSheets[0]?.id || null);
      }
      const nextItems = itemsRef.current.filter((i) => i.sheetId !== sheetId);
      itemsRef.current = nextItems;
      setItems(nextItems);
      const remainingItemIds = new Set(nextItems.map((i) => i.id));
      const remainingSheetIds = new Set(nextSheets.map((s) => s.id));
      const nextRebar = pruneOrphanedRebarEntries(
        rebarEntriesRef.current,
        remainingItemIds,
        remainingSheetIds
      );
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);
      setSelectedItemId(null);
    },
    [activeSheetId, pushHistory]
  );

  const handleDeleteSheet = (sheetId: string) => {
    const targetSheet = sheets.find((s) => s.id === sheetId);
    const attachedItemsCount = items.filter((i) => i.sheetId === sheetId).length;
    setConfirmAction({
      title: `Remove Sheet "${targetSheet?.title || targetSheet?.sheetCode || 'Sheet'}"?`,
      message:
        attachedItemsCount > 0
          ? `This will remove the drawing sheet and ${attachedItemsCount} traced takeoff item${attachedItemsCount === 1 ? '' : 's'} attached to it. You can still undo with Ctrl+Z.`
          : 'This will remove the drawing sheet from the active project. You can still undo with Ctrl+Z.',
      confirmLabel: 'Remove Sheet',
      destructive: true,
      onConfirm: () => {
        setConfirmAction(null);
        performDeleteSheet(sheetId);
      },
    });
  };

  const handleUpdateSheetTitle = (sheetId: string, title: string) => {
    setSheets((prev) => prev.map((s) => (s.id === sheetId ? { ...s, title } : s)));
  };

  const handleUpdateSheetGrid = useCallback(
    (sheetId: string, grid: StructuralGridConfig, commitHistory = true) => {
      if (commitHistory) {
        pushHistory();
      }
      const nextSheets = sheetsRef.current.map((s) =>
        s.id === sheetId ? { ...s, structuralGrid: grid } : s
      );
      sheetsRef.current = nextSheets;
      setSheets(nextSheets);
    },
    [pushHistory]
  );

  const handleCommitGridHistorySnapshot = useCallback(
    (sheetId: string, prevGrid: StructuralGridConfig | undefined) => {
      const prevSheets = sheetsRef.current.map((s) =>
        s.id === sheetId ? { ...s, structuralGrid: prevGrid } : s
      );
      pushHistory({ sheets: prevSheets });
    },
    [pushHistory]
  );

  const handleToggleClassificationVisibility = (id: string) => {
    setClassifications((prev) =>
      prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c))
    );
  };

  const handleAddClassification = (
    name: string,
    color: string,
    measureType: 'area' | 'linear' | 'count',
    boqDivision: BoqDivision
  ) => {
    pushHistory();
    const newCls: TakeoffClassification = {
      id: `cls-${Date.now()}`,
      name,
      color,
      visible: true,
      wallHeightMeters: measureType === 'count' ? 0 : 2.8,
      defaultMeasureType: measureType,
      boqDivision,
      defaultMemberDepthM: boqDivision === 'Substructure / Superstructure Concrete' ? 0.15 : 2.8,
      hcbThicknessCm: boqDivision === 'Masonry & Blockwork' ? 20 : undefined,
    };
    const nextCls = [...classificationsRef.current, newCls];
    classificationsRef.current = nextCls;
    setClassifications(nextCls);
    setActiveClassificationId(newCls.id);
  };

  const handleUpdateWallHeight = (classificationId: string, heightMeters: number) => {
    pushHistory();
    const nextCls = classificationsRef.current.map((c) =>
      c.id === classificationId ? { ...c, wallHeightMeters: heightMeters } : c
    );
    classificationsRef.current = nextCls;
    setClassifications(nextCls);
  };

  const handleUpdateHcbThickness = (classificationId: string, thickness: HcbThicknessCm) => {
    pushHistory();
    const nextCls = classificationsRef.current.map((c) =>
      c.id === classificationId ? { ...c, hcbThicknessCm: thickness } : c
    );
    classificationsRef.current = nextCls;
    setClassifications(nextCls);

    const nextItems = itemsRef.current.map((it) =>
      it.classificationId === classificationId
        ? { ...it, dimensions: { ...it.dimensions, hcbThicknessCm: thickness } }
        : it
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
  };

  const handleAddItem = useCallback(
    (itemData: Omit<TakeoffItem, 'id'>): string => {
      const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cls = classifications.find((c) => c.id === itemData.classificationId);
      pushHistory();
      const nextItems: TakeoffItem[] = [
        ...itemsRef.current,
        {
          ...itemData,
          id,
          boqDivision: itemData.boqDivision || cls?.boqDivision,
          dimensions: itemData.dimensions || {
            memberDepthM: cls?.defaultMemberDepthM,
            hcbThicknessCm: cls?.hcbThicknessCm,
          },
        },
      ];
      itemsRef.current = nextItems;
      setItems(nextItems);
      return id;
    },
    [classifications, pushHistory]
  );

  const handleAddMultipleItems = useCallback(
    (itemsData: Array<Omit<TakeoffItem, 'id'>>) => {
      if (itemsData.length === 0) return;
      const baseStamp = Date.now();
      let lastId = '';
      const created: TakeoffItem[] = itemsData.map((itemData, idx) => {
        const cls = classifications.find((c) => c.id === itemData.classificationId);
        const id = `item-${baseStamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        lastId = id;
        return {
          ...itemData,
          id,
          boqDivision: itemData.boqDivision || cls?.boqDivision,
          dimensions: itemData.dimensions || {
            memberDepthM: cls?.defaultMemberDepthM,
            hcbThicknessCm: cls?.hcbThicknessCm,
          },
        };
      });
      pushHistory();
      const nextItems = [...itemsRef.current, ...created];
      itemsRef.current = nextItems;
      setItems(nextItems);
      if (lastId) setSelectedItemId(lastId);
    },
    [classifications, pushHistory]
  );

  const handleUpdateItemPoints = useCallback((id: string, points: Point[]) => {
    const rawItems = itemsRef.current.map((item) =>
      item.id === id ? { ...item, points } : item
    );
    const synced = syncLinkedRebarForItems({
      items: rawItems,
      rebarEntries: rebarEntriesRef.current,
      sheets: sheetsRef.current,
      classifications: classificationsRef.current,
      changedItemIds: [id],
    });
    itemsRef.current = synced.items;
    setItems(synced.items);
    if (synced.changed) {
      rebarEntriesRef.current = synced.rebarEntries;
      setRebarEntries(synced.rebarEntries);
    }
  }, []);

  const handleDuplicateItem = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (!target) return;
      const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const offsetPts = target.points.map((p) => ({ x: p.x + 28, y: p.y + 28 }));
      const copy: TakeoffItem = {
        ...target,
        id: newId,
        label: `${target.label} (Copy)`,
        points: offsetPts,
        dimensions: target.dimensions ? { ...target.dimensions } : undefined,
        box: target.box
          ? [target.box[0] + 28, target.box[1] + 28, target.box[2] + 28, target.box[3] + 28]
          : undefined,
      };
      pushHistory();
      const nextItems = [...itemsRef.current, copy];
      itemsRef.current = nextItems;
      setItems(nextItems);

      // If the original member had linked BBS entries (and is not unified into Continuous GB),
      // generate matching BBS entries for the duplicate immediately so takeoff & BBS stay synced.
      const hadLinkedRebar = rebarEntriesRef.current.some((r) => r.memberItemId === id);
      if (hadLinkedRebar) {
        const cls = classificationsRef.current.find((c) => c.id === copy.classificationId);
        const compType = resolveItemComponentType(copy, cls);
        const cgbSheets = getContinuousGbSheetIds(rebarEntriesRef.current);
        const coveredByCgb =
          compType === 'grade-beam' &&
          (cgbSheets.has('__global__') || cgbSheets.has(copy.sheetId));
        if (isRcDetailComponentType(compType) && !coveredByCgb) {
          const sh = sheetsRef.current.find((s) => s.id === copy.sheetId);
          const out = computeMemberRebarDetail(copy, cls, sh?.pixelsPerMeter ?? null);
          const created = out.lines.map((ln, idx) => ({
            ...detailedLineToRebarEntry(ln),
            id: `rebar-${Date.now()}-dup-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          }));
          const nextRebar = [...rebarEntriesRef.current, ...created];
          rebarEntriesRef.current = nextRebar;
          setRebarEntries(nextRebar);
        }
      }
      setSelectedItemId(newId);
    },
    [pushHistory]
  );

  const handleSelectClassification = useCallback(
    (classificationId: string) => {
      setActiveClassificationId(classificationId);
      const currentPreset = COMPONENT_PRESETS.find((p) => p.type === activeComponentType);
      if (currentPreset && currentPreset.classificationId === classificationId) {
        return;
      }
      const matchingPreset = COMPONENT_PRESETS.find((p) => p.classificationId === classificationId);
      if (matchingPreset) {
        setActiveComponentType(matchingPreset.type);
      }
    },
    [activeComponentType]
  );

  const handleSelectComponentType = useCallback((type: StructuralComponentType) => {
    setActiveComponentType(type);
    const preset = COMPONENT_PRESETS.find((p) => p.type === type);
    if (preset) {
      setActiveClassificationId(preset.classificationId);
      setTool(preset.recommendedTool);
    }
  }, []);

  const handleChangeEtabsLibrary = useCallback((next: EtabsLibraryState) => {
    setEtabsLibrary(next);
    saveEtabsLibrary(next);
  }, []);

  const handleOpenEtabsDefine = useCallback(
    (tab: EtabsDefineTab, sectionId?: string | null) => {
      setEtabsDefineModal({ open: true, tab, sectionId: sectionId ?? activeSectionId });
    },
    [activeSectionId]
  );

  const handleUseAndDrawSection = useCallback(
    (section: MemberSection) => {
      setActiveSectionId(section.id);
      const compType = memberKindToComponentType(section.elementKind);
      setActiveComponentType(compType);
      const preset = COMPONENT_PRESETS.find((p) => p.type === compType);
      if (preset) {
        setActiveClassificationId(preset.classificationId);
      }
      const hasGrid = Boolean(activeSheet?.structuralGrid?.enabled);
      if (section.elementKind === 'column' || section.elementKind === 'footing') {
        setTool('count');
      } else if (section.elementKind === 'wall') {
        setTool('linear');
      } else if (section.elementKind === 'slab') {
        setTool(hasGrid ? 'quick-area' : 'rectangle');
      } else {
        setTool(hasGrid ? 'quick-beam' : 'linear');
      }
      setWorkspaceMode('drafting');
      setEtabsDefineModal((prev) => ({ ...prev, open: false }));
    },
    [activeSheet]
  );

  const handleUpdateItemLabel = (id: string, label: string) => {
    const prevItem = itemsRef.current.find((it) => it.id === id);
    const nextItems = itemsRef.current.map((item) =>
      item.id === id ? { ...item, label } : item
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
    if (prevItem && !prevItem.memberMark) {
      const nextRebar = renameLinkedRebarMemberLabel(rebarEntriesRef.current, prevItem, label);
      if (nextRebar !== rebarEntriesRef.current) {
        rebarEntriesRef.current = nextRebar;
        setRebarEntries(nextRebar);
      }
    }
  };

  const handleUpdateItemComponent = useCallback(
    (id: string, componentType: StructuralComponentType) => {
      const preset = COMPONENT_PRESETS.find((p) => p.type === componentType);
      if (!preset) return;
      pushHistory();
      const changedTypeIds = new Set<string>();
      const rawItems = itemsRef.current.map((item) => {
        if (item.id !== id) return item;
        const prevDims = item.dimensions || {};
        const nextDims: ItemDimensions = {
          ...preset.defaultDims,
          ...prevDims,
        };
        if (item.componentType !== componentType) {
          changedTypeIds.add(id);
          nextDims.widthMm = preset.defaultDims.widthMm;
          nextDims.depthMm = preset.defaultDims.depthMm;
          nextDims.thicknessMm = preset.defaultDims.thicknessMm;
          nextDims.concreteGrade = preset.defaultDims.concreteGrade;
          nextDims.memberDepthM = preset.defaultDims.memberDepthM;
          nextDims.overrideWidthM = preset.defaultDims.overrideWidthM;
          nextDims.overrideLengthM = preset.defaultDims.overrideLengthM;
          nextDims.hcbThicknessCm = preset.defaultDims.hcbThicknessCm;
          nextDims.openingWidthM = preset.defaultDims.openingWidthM;
          nextDims.openingHeightM = preset.defaultDims.openingHeightM;
          nextDims.roofPitchDeg = preset.defaultDims.roofPitchDeg;
          nextDims.trussRiseM = preset.defaultDims.trussRiseM;
          nextDims.roofSlopeFactor = preset.defaultDims.roofSlopeFactor;
          nextDims.rebarDetail = undefined;
        }
        return {
          ...item,
          componentType,
          classificationId: preset.classificationId,
          boqDivision: preset.boqDivision,
          category: preset.label,
          dimensions: nextDims,
        };
      });
      const synced = syncLinkedRebarForItems({
        items: rawItems,
        rebarEntries: rebarEntriesRef.current,
        sheets: sheetsRef.current,
        classifications: classificationsRef.current,
        changedItemIds: [id],
        resetDetailForIds: changedTypeIds,
      });
      itemsRef.current = synced.items;
      setItems(synced.items);
      if (synced.changed) {
        rebarEntriesRef.current = synced.rebarEntries;
        setRebarEntries(synced.rebarEntries);
      }
    },
    [pushHistory]
  );

  const handleUpdateItemDimensions = useCallback(
    (id: string, dims: Partial<ItemDimensions>) => {
      pushHistory();
      const rawItems = itemsRef.current.map((item) =>
        item.id === id ? { ...item, dimensions: { ...item.dimensions, ...dims } } : item
      );
      const synced = syncLinkedRebarForItems({
        items: rawItems,
        rebarEntries: rebarEntriesRef.current,
        sheets: sheetsRef.current,
        classifications: classificationsRef.current,
        changedItemIds: [id],
      });
      itemsRef.current = synced.items;
      setItems(synced.items);
      if (synced.changed) {
        rebarEntriesRef.current = synced.rebarEntries;
        setRebarEntries(synced.rebarEntries);
      }
    },
    [pushHistory]
  );

  const applySpecToTakeoffItem = useCallback(
    (item: TakeoffItem, spec: ParsedElementSpec): TakeoffItem => {
      const preset =
        COMPONENT_PRESETS.find((p) => p.type === spec.memberType) ||
        COMPONENT_PRESETS.find((p) => p.type === item.componentType) ||
        COMPONENT_PRESETS[0];

      const prevDims = item.dimensions || {};
      const nextDims: ItemDimensions = {
        ...preset.defaultDims,
        ...prevDims,
        concreteGrade:
          spec.concreteGrade || prevDims.concreteGrade || preset.defaultDims.concreteGrade,
      };

      if (spec.widthMm && spec.widthMm > 0) {
        nextDims.widthMm = spec.widthMm;
        nextDims.overrideWidthM = spec.widthMm / 1000;
        if (spec.memberType === 'door' || spec.memberType === 'window') {
          nextDims.openingWidthM = spec.widthMm / 1000;
        }
      }
      if (spec.depthMm && spec.depthMm > 0) {
        nextDims.depthMm = spec.depthMm;
        if (spec.memberType === 'door' || spec.memberType === 'window') {
          nextDims.openingHeightM = spec.depthMm / 1000;
        } else if (
          isBeamComponentType(spec.memberType) ||
          spec.memberType === 'column' ||
          spec.memberType === 'hcb-wall' ||
          spec.memberType === 'truss'
        ) {
          nextDims.memberDepthM = spec.depthMm / 1000;
        }
      }
      if (spec.thicknessMm && spec.thicknessMm > 0) {
        nextDims.thicknessMm = spec.thicknessMm;
        if (spec.memberType === 'slab' || spec.memberType === 'footing') {
          nextDims.memberDepthM = spec.thicknessMm / 1000;
        }
        if (
          spec.memberType === 'hcb-wall' &&
          (spec.thicknessMm === 200 || spec.thicknessMm === 150 || spec.thicknessMm === 100)
        ) {
          nextDims.hcbThicknessCm = (spec.thicknessMm / 10) as HcbThicknessCm;
        }
      }

      return {
        ...item,
        memberMark: spec.mark,
        componentType: spec.memberType,
        classificationId: preset.classificationId,
        boqDivision: preset.boqDivision,
        category: preset.label,
        reinforcementSummary: spec.reinforcement.summary,
        linkedElementId: spec.id,
        dimensions: nextDims,
      };
    },
    []
  );

  const handleUpdateItemMark = useCallback(
    (id: string, mark: string, autoLinkSpec?: ParsedElementSpec) => {
      const prevItem = itemsRef.current.find((item) => item.id === id);
      const rawItems = itemsRef.current.map((item) => {
        if (item.id !== id) return item;
        if (autoLinkSpec) {
          return applySpecToTakeoffItem({ ...item, memberMark: mark }, autoLinkSpec);
        }
        return { ...item, memberMark: mark };
      });
      if (autoLinkSpec) {
        const synced = syncLinkedRebarForItems({
          items: rawItems,
          rebarEntries: rebarEntriesRef.current,
          sheets: sheetsRef.current,
          classifications: classificationsRef.current,
          changedItemIds: [id],
        });
        itemsRef.current = synced.items;
        setItems(synced.items);
        if (synced.changed) {
          rebarEntriesRef.current = synced.rebarEntries;
          setRebarEntries(synced.rebarEntries);
        }
      } else {
        itemsRef.current = rawItems;
        setItems(rawItems);
        if (prevItem) {
          const nextRebar = renameLinkedRebarMemberLabel(rebarEntriesRef.current, prevItem, mark);
          if (nextRebar !== rebarEntriesRef.current) {
            rebarEntriesRef.current = nextRebar;
            setRebarEntries(nextRebar);
          }
        }
      }
    },
    [applySpecToTakeoffItem]
  );

  const handleUpdateItemReinforcement = useCallback((id: string, summary: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, reinforcementSummary: summary } : item))
    );
  }, []);

  const handleUpdateItemBim = useCallback(
    (id: string, patch: Partial<BimElementMetadata>) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, bim: { ...item.bim, ...patch } } : item
        )
      );
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleLinkParsedSpecToItem = useCallback(
    (itemId: string, spec: ParsedElementSpec) => {
      pushHistory();
      const rawItems = itemsRef.current.map((item) =>
        item.id === itemId ? applySpecToTakeoffItem(item, spec) : item
      );
      const synced = syncLinkedRebarForItems({
        items: rawItems,
        rebarEntries: rebarEntriesRef.current,
        sheets: sheetsRef.current,
        classifications: classificationsRef.current,
        changedItemIds: [itemId],
      });
      itemsRef.current = synced.items;
      setItems(synced.items);
      if (synced.changed) {
        rebarEntriesRef.current = synced.rebarEntries;
        setRebarEntries(synced.rebarEntries);
      }
    },
    [applySpecToTakeoffItem, pushHistory]
  );

  const handleAutoLinkAllByMark = useCallback((): number => {
    if (parsedElements.length === 0) return 0;
    const specByMark = new Map(
      parsedElements.map((el) => [el.mark.trim().toUpperCase(), el])
    );
    let linkedCount = 0;
    const changedIds: string[] = [];

    const next = itemsRef.current.map((item) => {
      if (activeSheet && item.sheetId !== activeSheet.id) return item;
      const directMark = (item.memberMark || '').trim().toUpperCase();
      let matched = directMark ? specByMark.get(directMark) : undefined;
      if (!matched) {
        const tokens = item.label.toUpperCase().split(/[\s:,()]+/);
        for (const tok of tokens) {
          const candidate = specByMark.get(tok);
          if (candidate) {
            matched = candidate;
            break;
          }
        }
      }
      if (!matched) return item;
      linkedCount++;
      changedIds.push(item.id);
      return applySpecToTakeoffItem(item, matched);
    });
    if (linkedCount > 0) {
      pushHistory();
      const synced = syncLinkedRebarForItems({
        items: next,
        rebarEntries: rebarEntriesRef.current,
        sheets: sheetsRef.current,
        classifications: classificationsRef.current,
        changedItemIds: changedIds,
      });
      itemsRef.current = synced.items;
      setItems(synced.items);
      if (synced.changed) {
        rebarEntriesRef.current = synced.rebarEntries;
        setRebarEntries(synced.rebarEntries);
      }
    }

    return linkedCount;
  }, [parsedElements, activeSheet, applySpecToTakeoffItem, pushHistory]);

  const handleDeleteItem = useCallback(
    (id: string) => {
      pushHistory();
      const nextItems = itemsRef.current.filter((item) => item.id !== id);
      itemsRef.current = nextItems;
      setItems(nextItems);
      const remainingIds = new Set(nextItems.map((it) => it.id));
      const nextRebar = pruneOrphanedRebarEntries(rebarEntriesRef.current, remainingIds);
      if (nextRebar.length !== rebarEntriesRef.current.length) {
        rebarEntriesRef.current = nextRebar;
        setRebarEntries(nextRebar);
      }
      if (selectedItemId === id) setSelectedItemId(null);
    },
    [selectedItemId, pushHistory]
  );

  const handleCalibrateScale = useCallback(
    (sheetId: string, pixelsPerMeter: number, pts: [Point, Point], meters: number) => {
      pushHistory();
      const nextSheets = sheetsRef.current.map((s) =>
        s.id === sheetId
          ? {
              ...s,
              pixelsPerMeter,
              calibrationPoints: pts,
              calibrationDistanceMeters: meters,
              structuralGrid: s.structuralGrid
                ? rescaleStructuralGridForScale(
                    s.structuralGrid,
                    s.pixelsPerMeter,
                    pixelsPerMeter
                  )
                : s.structuralGrid,
            }
          : s
      );
      sheetsRef.current = nextSheets;
      setSheets(nextSheets);

      const sheetItemIds = itemsRef.current
        .filter((it) => it.sheetId === sheetId)
        .map((it) => it.id);
      if (sheetItemIds.length > 0) {
        const synced = syncLinkedRebarForItems({
          items: itemsRef.current,
          rebarEntries: rebarEntriesRef.current,
          sheets: nextSheets,
          classifications: classificationsRef.current,
          changedItemIds: sheetItemIds,
        });
        if (synced.changed) {
          itemsRef.current = synced.items;
          setItems(synced.items);
          rebarEntriesRef.current = synced.rebarEntries;
          setRebarEntries(synced.rebarEntries);
        }
      }
    },
    [pushHistory]
  );

  const handleAddParsedElement = (spec: Omit<ParsedElementSpec, 'id'>) => {
    setParsedElements((prev) => [
      ...prev,
      { ...spec, id: `spec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
    ]);
  };

  const handleSeedStandardSpecs = () => {
    setParsedElements((prev) => {
      const existingMarks = new Set(prev.map((e) => e.mark.trim().toUpperCase()));
      const additions = STANDARD_EC2_SPECS.filter(
        (s) => !existingMarks.has(s.mark.trim().toUpperCase())
      ).map((s, idx) => ({
        ...s,
        sheetId: activeSheet?.id,
        id: `spec-ec2-${Date.now()}-${idx}`,
      }));
      return [...prev, ...additions];
    });
  };

  const handleUpdateParsedElement = (id: string, patch: Partial<ParsedElementSpec>) => {
    setParsedElements((prev) => prev.map((el) => (el.id === id ? { ...el, ...patch } : el)));
  };

  const handleDeleteParsedElement = (id: string) => {
    setParsedElements((prev) => prev.filter((el) => el.id !== id));
  };

  const handleAddRebarEntry = useCallback(
    (entry: Omit<RebarEntry, 'id'>) => {
      pushHistory();
      const nextRebar = [
        ...rebarEntriesRef.current,
        { ...entry, id: `rebar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
      ];
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);
    },
    [pushHistory]
  );

  const handleUpdateRebarEntry = (id: string, patch: Partial<RebarEntry>) => {
    setRebarEntries((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDeleteRebarEntry = useCallback(
    (id: string) => {
      pushHistory();
      const nextRebar = rebarEntriesRef.current.filter((r) => r.id !== id);
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);
    },
    [pushHistory]
  );

  const handleOpenRebarDetail = useCallback((itemId?: string | null) => {
    setRebarFocusItemId(itemId ?? selectedItemId ?? null);
    setShowRebarModal(true);
  }, [selectedItemId]);

  const handleApplyMemberRebarDetail = useCallback(
    (
      itemId: string,
      detail: RebarDetailConfig,
      summaryText: string,
      newEntries: Array<Omit<RebarEntry, 'id'>>,
      skipHistory = false
    ) => {
      if (!skipHistory) pushHistory();
      const targetItem = itemsRef.current.find((it) => it.id === itemId);
      const nextItems = itemsRef.current.map((it) =>
        it.id === itemId
          ? {
              ...it,
              reinforcementSummary: summaryText,
              dimensions: { ...it.dimensions, rebarDetail: detail },
            }
          : it
      );
      itemsRef.current = nextItems;
      setItems(nextItems);

      let retained = rebarEntriesRef.current.filter((r) => r.memberItemId !== itemId);
      // Enforce zero double-counting: detailing an individual grade beam replaces
      // any unified Continuous Grade Beam rows on that same sheet.
      if (targetItem) {
        const cls = classificationsRef.current.find((c) => c.id === targetItem.classificationId);
        if (resolveItemComponentType(targetItem, cls) === 'grade-beam') {
          retained = enforceGradeBeamExclusivity(
            retained,
            nextItems,
            classificationsRef.current,
            'individual',
            new Set([targetItem.sheetId])
          );
        }
      }
      const created = newEntries.map((e, idx) => ({
        ...e,
        id: `rebar-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      const nextRebar = [...retained, ...created];
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);
    },
    [pushHistory]
  );

  const handleApplyContinuousGradeBeam = useCallback(
    (
      memberItemIds: string[],
      summaryText: string,
      newEntries: Array<Omit<RebarEntry, 'id'>>
    ) => {
      pushHistory();
      const idSet = new Set(memberItemIds);
      const targetSheetIds = new Set(
        newEntries.map((e) => e.sheetId).filter((s): s is string => Boolean(s))
      );
      if (idSet.size > 0) {
        const nextItems = itemsRef.current.map((it) =>
          idSet.has(it.id) ? { ...it, reinforcementSummary: summaryText } : it
        );
        itemsRef.current = nextItems;
        setItems(nextItems);
      }
      let retained = rebarEntriesRef.current.filter(
        (r) =>
          !(
            r.memberItemId === CONTINUOUS_GB_MEMBER_ID &&
            (targetSheetIds.size === 0 || !r.sheetId || targetSheetIds.has(r.sheetId))
          ) &&
          (!r.memberItemId || !idSet.has(r.memberItemId))
      );
      // Guarantee zero double-counting by clearing any individual grade-beam rows
      // on the sheets covered by this Continuous Grade Beam.
      retained = enforceGradeBeamExclusivity(
        retained,
        itemsRef.current,
        classificationsRef.current,
        'continuous',
        targetSheetIds.size > 0 ? targetSheetIds : undefined
      );
      const created = newEntries.map((e, idx) => ({
        ...e,
        id: `rebar-cgb-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      const nextRebar = [...retained, ...created];
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);
    },
    [pushHistory]
  );

  const handleAutoDetailAllRc = useCallback(
    (scope: 'sheet' | 'all' = 'sheet'): number => {
      const clsMap = new Map(classifications.map((c) => [c.id, c]));
      const sheetMap = new Map(sheetsRef.current.map((s) => [s.id, s]));
      const cgbSheets = getContinuousGbSheetIds(rebarEntriesRef.current);
      const hasGlobalCgb = cgbSheets.has('__global__');

      const targetItems = itemsRef.current.filter((it) => {
        if (scope === 'sheet' && activeSheet && it.sheetId !== activeSheet.id) return false;
        const t = resolveItemComponentType(it, clsMap.get(it.classificationId));
        if (!isRcDetailComponentType(t)) return false;
        // Skip individual grade-beam rows if a Continuous Grade Beam is already active on this sheet
        // so grade beam steel is never double-counted.
        if (t === 'grade-beam' && (hasGlobalCgb || cgbSheets.has(it.sheetId))) return false;
        return true;
      });
      if (targetItems.length === 0) return 0;

      const updatesByItemId = new Map<
        string,
        { detail: RebarDetailConfig; summary: string; entries: Array<Omit<RebarEntry, 'id'>> }
      >();

      for (const it of targetItems) {
        const sh = sheetMap.get(it.sheetId);
        const cls = clsMap.get(it.classificationId);
        const out = computeMemberRebarDetail(it, cls, sh?.pixelsPerMeter ?? null);
        updatesByItemId.set(it.id, {
          detail: out.detail,
          summary: out.summaryText,
          entries: out.lines.map(detailedLineToRebarEntry),
        });
      }

      pushHistory();
      const nextItems = itemsRef.current.map((it) => {
        const up = updatesByItemId.get(it.id);
        if (!up) return it;
        return {
          ...it,
          reinforcementSummary: up.summary,
          dimensions: { ...it.dimensions, rebarDetail: up.detail },
        };
      });
      itemsRef.current = nextItems;
      setItems(nextItems);

      let retained = rebarEntriesRef.current.filter(
        (r) => !r.memberItemId || !updatesByItemId.has(r.memberItemId)
      );
      if (cgbSheets.size > 0) {
        retained = enforceGradeBeamExclusivity(
          retained,
          nextItems,
          classifications,
          'continuous',
          cgbSheets
        );
      }
      const added: RebarEntry[] = [];
      let seq = 0;
      for (const up of updatesByItemId.values()) {
        for (const e of up.entries) {
          added.push({
            ...e,
            id: `rebar-${Date.now()}-${seq++}-${Math.random().toString(36).slice(2, 6)}`,
          });
        }
      }
      const nextRebar = [...retained, ...added];
      rebarEntriesRef.current = nextRebar;
      setRebarEntries(nextRebar);

      return targetItems.length;
    },
    [classifications, activeSheet, pushHistory]
  );

  const handleUpdateRate = (key: keyof BoqRateConfig, value: number) => {
    setRates((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectAndFocusItem = (itemId: string, sheetId: string) => {
    if (sheetId !== activeSheetId) {
      setActiveSheetId(sheetId);
    }
    if (workspaceMode === 'bar-schedule' || workspaceMode === '3d' || workspaceMode === 'bim') {
      setWorkspaceMode('takeoff');
    }
    setSelectedItemId(itemId);
    setFocusRequest({ itemId, nonce: Date.now() });
  };

  const bimClashes = useMemo(
    () => runBimClashDetection(sheets, classifications, items, buildingLevels),
    // clashRefreshTick triggers manual re-check feedback from BIM Hub
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheets, classifications, items, buildingLevels, clashRefreshTick]
  );

  const unresolvedClashItemIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of bimClashes) {
      if (resolvedClashIds.has(c.id)) continue;
      if (c.severity === 'hard' || c.severity === 'warning') {
        for (const id of c.itemIds) s.add(id);
      }
    }
    return s;
  }, [bimClashes, resolvedClashIds]);

  const handleToggleClashResolved = useCallback((clashId: string) => {
    setResolvedClashIds((prev) => {
      const next = new Set(prev);
      if (next.has(clashId)) next.delete(clashId);
      else next.add(clashId);
      return next;
    });
  }, []);

  const handleUpdateBimSettings = useCallback((patch: Partial<BimProjectSettings>) => {
    setBimSettings((prev) => ({ ...prev, ...patch }));
    setHasUnsavedChanges(true);
  }, []);

  const handleAddLevel = useCallback(() => {
    setBuildingLevels((prev) => {
      const sorted = [...prev].sort((a, b) => a.elevationM - b.elevationM);
      const top = sorted[sorted.length - 1];
      const nextElev = top ? top.elevationM + top.storeyHeightM : 0;
      const nonFndCount = prev.filter((l) => !l.isFoundation).length;
      const newLevel: BuildingLevel = {
        id: `lvl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Level ${nonFndCount}`,
        code: `L${nonFndCount}`,
        elevationM: Number(nextElev.toFixed(2)),
        storeyHeightM: 3.2,
        visible: true,
        color: BIM_LEVEL_COLORS[prev.length % BIM_LEVEL_COLORS.length],
      };
      return [...prev, newLevel].sort((a, b) => a.elevationM - b.elevationM);
    });
    setHasUnsavedChanges(true);
  }, []);

  const handleUpdateLevel = useCallback((levelId: string, patch: Partial<BuildingLevel>) => {
    setBuildingLevels((prev) =>
      prev
        .map((l) => (l.id === levelId ? { ...l, ...patch } : l))
        .sort((a, b) => a.elevationM - b.elevationM)
    );
    setHasUnsavedChanges(true);
  }, []);

  const handleDeleteLevel = useCallback((levelId: string) => {
    setBuildingLevels((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((l) => l.id !== levelId);
    });
    setHasUnsavedChanges(true);
  }, []);

  const handleDuplicateLevelElements = useCallback(
    (sourceLevelId: string) => {
      const srcLevel = buildingLevels.find((l) => l.id === sourceLevelId);
      if (!srcLevel || !srcLevel.sheetId) return;
      const srcSheet = sheetsRef.current.find((s) => s.id === srcLevel.sheetId);
      if (!srcSheet) return;

      pushHistory();
      const sorted = [...buildingLevels].sort((a, b) => a.elevationM - b.elevationM);
      const top = sorted[sorted.length - 1];
      const nextElev = top ? top.elevationM + top.storeyHeightM : srcLevel.elevationM + srcLevel.storeyHeightM;
      const nonFndCount = buildingLevels.filter((l) => !l.isFoundation).length;

      const newSheetId = `sheet-bim-${Date.now()}`;
      const newLevelId = `lvl-${Date.now()}`;
      const newLevelName = `Level ${nonFndCount} (Copy of ${srcLevel.code})`;
      const newSheet: PlanSheet = {
        ...srcSheet,
        id: newSheetId,
        sheetCode: `L${nonFndCount}`,
        title: newLevelName,
      };
      const newLevel: BuildingLevel = {
        id: newLevelId,
        name: newLevelName,
        code: `L${nonFndCount}`,
        elevationM: Number(nextElev.toFixed(2)),
        storeyHeightM: srcLevel.storeyHeightM,
        visible: true,
        sheetId: newSheetId,
        color: BIM_LEVEL_COLORS[buildingLevels.length % BIM_LEVEL_COLORS.length],
      };

      const srcItems = itemsRef.current.filter((it) => it.sheetId === srcSheet.id);
      const clonedItems: TakeoffItem[] = srcItems.map((it, idx) => ({
        ...it,
        id: `item-dup-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        sheetId: newSheetId,
        bim: {
          ...it.bim,
          levelId: newLevelId,
          ifcGlobalId: undefined,
        },
      }));

      const nextSheets = [...sheetsRef.current, newSheet];
      const nextItems = [...itemsRef.current, ...clonedItems];
      sheetsRef.current = nextSheets;
      itemsRef.current = nextItems;
      setSheets(nextSheets);
      setItems(nextItems);
      setBuildingLevels((prev) => [...prev, newLevel].sort((a, b) => a.elevationM - b.elevationM));
      setHasUnsavedChanges(true);
      showSaveNotice(`Duplicated ${clonedItems.length} elements to ${newLevel.name} (+${newLevel.elevationM.toFixed(2)}m)`);
    },
    [buildingLevels, pushHistory, showSaveNotice]
  );

  const handleExportIfc4 = useCallback(() => {
    if (itemsRef.current.length === 0) {
      setErrorBanner('Trace or load at least one structural/architectural element before exporting IFC4.');
      return;
    }
    const res = downloadIfc4File({
      projectName,
      settings: bimSettings,
      levels: buildingLevels,
      sheets: sheetsRef.current,
      classifications: classificationsRef.current,
      items: itemsRef.current,
    });
    showSaveNotice(`Exported OpenBIM IFC4: ${res.fileName} (${res.elementCount} elements, ${res.storeyCount} storeys)`);
  }, [projectName, bimSettings, buildingLevels, showSaveNotice]);

  const handlePreviewBimIn3D = useCallback(
    (opts: { colorMode?: BimColorMode; itemId?: string | null; maxPhaseOrder?: number | null }) => {
      if (opts.colorMode) setBim3dColorMode(opts.colorMode);
      setBimMaxPhaseOrder(opts.maxPhaseOrder !== undefined ? opts.maxPhaseOrder : null);
      if (opts.itemId !== undefined) setSelectedItemId(opts.itemId);
      setWorkspaceMode('3d');
    },
    []
  );

  const handleChangePaymentMeta = useCallback((next: PaymentSheetMeta) => {
    setPaymentMeta(next);
    savePaymentMeta(next);
  }, []);

  const handleExportExcel = () => {
    if (sheets.length === 0 && rebarEntries.length === 0) {
      setErrorBanner('Upload a floor plan or add rebar entries before exporting to Excel.');
      return;
    }
    exportTakeoffToExcel(projectName, sheets, classifications, items, rebarEntries, rates, {
      ...paymentMeta,
      projectName: paymentMeta.projectName || projectName,
    });
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1A1D22] text-slate-900 overflow-hidden">
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      {/* Authentic AutoCAD Title Bar: Application Menu + Quick Access Toolbar + Drawing Title + Info Center */}
      <header className="h-8 px-1.5 bg-[#1D232B] border-b border-[#0F1318] text-[#E5E9F0] flex items-center justify-between gap-2 shrink-0 select-none z-40">
        {/* Left Zone: Red Application Menu ('A/F') + Quick Access Toolbar */}
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          {/* Application Menu Button */}
          <div className="relative" ref={loadDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setShowExportDropdown(false);
                setShowLoadDropdown((v) => !v);
                setLocalProjectsList(listLocalProjects());
                if (isSupabaseConfigured) {
                  listProjects()
                    .then(setProjectsList)
                    .catch(() => {});
                }
              }}
              title="Application Menu — New, Open, Save, Export & Start Screen"
              aria-label="Application Menu"
              className="h-7 px-1.5 rounded-[3px] bg-gradient-to-b from-[#DC2626] to-[#991B1B] hover:from-[#EF4444] hover:to-[#B91C1C] border border-[#F87171]/35 flex items-center gap-0.5 shrink-0 shadow-xs transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                <path d="M5 19L11 4H14.8L20 19H16.2L12.9 9L9.6 19H5Z" fill="#FFFFFF" />
                <path d="M8.5 14.5H15.8" stroke="#FCA5A5" strokeWidth="1.8" />
              </svg>
              <ChevronDown className="w-2.5 h-2.5 text-red-100/90" />
            </button>

            {showLoadDropdown && (
              <div className="absolute left-0 top-full mt-1 w-80 bg-[#232A34] border border-[#434F60] rounded shadow-2xl z-50 py-1.5 text-xs text-[#E2E8F0] overflow-hidden">
                <div className="px-3 py-1.5 border-b border-[#343E4D] flex items-center justify-between">
                  <span className="font-display font-bold tracking-wide text-white text-xs">
                    FEYSEL CAD 2026
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setShowSplash(true);
                    }}
                    className="text-[10px] text-sky-400 hover:text-sky-300 font-medium"
                  >
                    Start Screen
                  </button>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleNewProject();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-sky-400" />
                    <span>New Project</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleNewBlankCad();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>New Blank CAD Drawing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      cadFileInputRef.current?.click();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                    <span>Open CAD File (.dwg / .dxf / .pdf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      bundleInputRef.current?.click();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-300" />
                    <span>Open Project from Computer (.feysel)</span>
                  </button>
                </div>

                <div className="my-1 border-t border-[#343E4D]" />

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleSaveProjectToComputer(false);
                    }}
                    className="w-full px-3 py-1.5 text-left font-medium text-white hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Save className="w-3.5 h-3.5 text-sky-400" />
                    <span>Save Project on Computer (.feysel)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleSaveProjectToComputer(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileDown className="w-3.5 h-3.5 text-slate-300" />
                    <span>Save Project As... (.feysel)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleExportFeyselBundle();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-300" />
                    <span>Download Backup (.feysel)</span>
                  </button>
                </div>

                <div className="my-1 border-t border-[#343E4D]" />

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setShowCadExportModal(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
                    <span>Export AutoCAD (.dxf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleExportIfc4();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Box className="w-3.5 h-3.5 text-blue-400" />
                    <span>Export OpenBIM IFC4 (.ifc)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setPaymentWorkbookModal({ open: true, tab: 'boq' });
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Payment Sheets (BOQ / Takeoff / BBS)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleExportExcel();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-300" />
                    <span>Export Excel Workbook (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      handleOpenRebarDetail(selectedItemId);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Ruler className="w-3.5 h-3.5 text-amber-400" />
                    <span>Rebar Detailing Studio</span>
                  </button>
                </div>

                <div className="my-1 border-t border-[#343E4D]" />

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setShowSqlModal(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2.5">
                      {saveStatus === 'saved' && isSupabaseConfigured ? (
                        <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Database className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <span>Cloud Sync &amp; SQL Setup</span>
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {isSupabaseConfigured ? (saveStatus === 'saved' ? 'Synced' : 'Error') : 'Local'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setShowSheetGallery(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-slate-400" />
                    <span>Sheet Gallery &amp; Compare</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenTakeoffState((prev) => ({
                        ...prev,
                        unitSystem: prev.unitSystem === 'metric' ? 'imperial' : 'metric',
                      }));
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2.5">
                      <Ruler className="w-3.5 h-3.5 text-slate-400" />
                      <span>Drawing Units</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular text-sky-400">
                      {openTakeoffState.unitSystem === 'metric' ? 'Metric (m)' : 'Imperial (ft)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoadDropdown(false);
                      setShowShortcutsModal(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2.5">
                      <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                      <span>Shortcuts &amp; Guide</span>
                    </span>
                    <kbd className="text-[10px] font-mono-tabular text-slate-400">?</kbd>
                  </button>
                </div>

                {localProjectsList.length > 0 && (
                  <>
                    <div className="my-1 border-t border-[#343E4D]" />
                    <div className="px-3 py-1 text-[10px] font-medium text-slate-400">
                      Recent Local Projects
                    </div>
                    <div className="max-h-36 overflow-y-auto">
                      {localProjectsList.map((p) => (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between px-3 py-1 hover:bg-[#314155] ${
                            p.id === projectId ? 'text-sky-300 font-medium bg-sky-500/10' : 'text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleLoadProject(p.id)}
                            className="flex-1 text-left truncate pr-2"
                          >
                            {p.name}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowLoadDropdown(false);
                              setConfirmAction({
                                title: `Delete "${p.name}"?`,
                                message:
                                  'This permanently deletes the locally saved project and its cached drawing assets from this browser.',
                                confirmLabel: 'Delete Project',
                                destructive: true,
                                onConfirm: async () => {
                                  setConfirmAction(null);
                                  await deleteLocalProject(p.id);
                                  setLocalProjectsList(listLocalProjects());
                                },
                              });
                            }}
                            title="Delete saved local project"
                            className="p-0.5 text-slate-400 hover:text-red-400 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {isSupabaseConfigured && projectsList.length > 0 && (
                  <>
                    <div className="my-1 border-t border-[#343E4D]" />
                    <div className="px-3 py-1 text-[10px] font-medium text-slate-400">
                      Cloud Projects
                    </div>
                    <div className="max-h-32 overflow-y-auto">
                      {projectsList.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleLoadProject(p.id)}
                          className={`w-full text-left px-3 py-1 hover:bg-[#314155] flex items-center justify-between ${
                            p.id === projectId ? 'text-sky-300 font-medium bg-sky-500/10' : 'text-slate-200'
                          }`}
                        >
                          <span className="truncate">{p.name}</span>
                          {p.id === projectId && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Quick Access Toolbar */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-[#343E4B]">
            <button
              type="button"
              onClick={handleNewBlankCad}
              title="New Blank CAD Drawing"
              aria-label="New Blank CAD Drawing"
              className="p-1 text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => cadFileInputRef.current?.click()}
              title="Open CAD File (.dwg / .dxf / .pdf)"
              aria-label="Open CAD File"
              className="p-1 text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSaveProject}
              disabled={saveStatus === 'saving'}
              title={hasUnsavedChanges ? 'Save Project* (Ctrl+S)' : 'Save Project (Ctrl+S)'}
              aria-label="Save Project"
              className={`p-1 rounded-[3px] transition-colors relative ${
                justSaved
                  ? 'text-emerald-400 bg-emerald-500/15'
                  : hasUnsavedChanges
                  ? 'text-sky-300 hover:text-white hover:bg-[#313A47]'
                  : 'text-[#CBD5E1] hover:text-white hover:bg-[#313A47]'
              }`}
            >
              {saveStatus === 'saving' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : justSaved ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSaveProjectToComputer(true)}
              title="Save As... (.feysel)"
              aria-label="Save Project As"
              className="hidden sm:flex p-1 text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
            </button>
            <span className="hidden sm:inline w-px h-3.5 bg-[#343E4B] mx-0.5" />
            <button
              type="button"
              disabled={historyPast.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="p-1 text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] disabled:opacity-30 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={historyFuture.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="p-1 text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] disabled:opacity-30 transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="hidden md:inline w-px h-3.5 bg-[#343E4B] mx-0.5" />
            <div className="relative hidden md:block" ref={exportDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setShowLoadDropdown(false);
                  setShowExportDropdown((v) => !v);
                }}
                title="Plot / Export (DXF, Payment Workbook, Excel)"
                aria-label="Export Menu"
                className="px-1.5 py-1 text-[10px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#313A47] rounded-[3px] flex items-center gap-0.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <ChevronDown className="w-2.5 h-2.5 opacity-75" />
              </button>

              {showExportDropdown && (
                <div className="absolute left-0 top-full mt-1 w-60 bg-[#232A34] border border-[#434F60] rounded shadow-2xl z-50 py-1 text-xs text-[#E2E8F0] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportDropdown(false);
                      handleOpenRebarDetail(selectedItemId);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Ruler className="w-3.5 h-3.5 text-amber-400" />
                    <span>Rebar Detailing Studio</span>
                  </button>
                  <div className="my-1 border-t border-[#343E4D]" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportDropdown(false);
                      setShowCadExportModal(true);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
                    <span>Export AutoCAD (.dxf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportDropdown(false);
                      handleExportIfc4();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Box className="w-3.5 h-3.5 text-blue-400" />
                    <span>Export OpenBIM IFC4 (.ifc)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportDropdown(false);
                      setPaymentWorkbookModal({ open: true, tab: 'boq' });
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Payment Sheets (BOQ / Takeoff / BBS)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportDropdown(false);
                      handleExportExcel();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-300" />
                    <span>Export Excel Workbook (.xlsx)</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <input
            ref={bundleInputRef}
            type="file"
            accept=".feysel,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleImportFeyselFile(file);
                e.target.value = '';
              }
            }}
          />
          <input
            ref={cadFileInputRef}
            type="file"
            multiple
            accept=".dwg,.dxf,.bin,.pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleUploadFiles(e.target.files);
                setWorkspaceMode('drafting');
                e.target.value = '';
              }
            }}
          />
        </div>

        {/* Center Zone: Classic AutoCAD Title Bar Caption */}
        <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-2">
          <span className="font-display text-[11px] font-semibold text-[#D8DEE9] whitespace-nowrap hidden sm:inline">
            FEYSEL CAD 2026
          </span>
          <span className="text-[#546070] hidden sm:inline">—</span>
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Project Name"
            title="Click to rename project"
            className="w-36 md:w-48 px-1.5 py-0.5 text-[11px] font-medium text-center text-[#E5E9F0] bg-transparent border border-transparent hover:border-[#3E4958] hover:bg-[#27303C] focus:bg-[#27303C] focus:border-[#3B82F6] rounded-[2px] outline-none truncate transition-colors"
          />
          {activeSheet && (
            <span className="hidden lg:inline text-[11px] text-[#8F9BAE] truncate max-w-[160px]">
              · {activeSheet.title}
              {hasUnsavedChanges ? '*' : ''}
            </span>
          )}
        </div>

        {/* Right Zone: Info Center (Search Box, Cloud Status, Help & Drawer Toggles) */}
        <div className="flex items-center justify-end gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title="Info Center — Search commands, tools & sheets (Ctrl+K)"
            aria-label="Open Command Palette"
            className="hidden sm:flex items-center gap-1.5 h-[22px] w-36 lg:w-48 px-2 text-[11px] text-[#9AA5B4] hover:text-white bg-[#13181E] hover:bg-[#192029] border border-[#3B4656] rounded-[2px] transition-colors shrink-0"
          >
            <Search className="w-3 h-3 text-[#7E8A9B] shrink-0" />
            <span className="truncate flex-1 text-left">Type a keyword...</span>
            <kbd className="font-mono-tabular text-[9px] text-[#647184] hidden md:inline">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setShowSqlModal(true)}
            title={isSupabaseConfigured ? 'Cloud Sync Connected' : 'Local Storage Mode — Setup Cloud Sync'}
            aria-label="Cloud Sync Setup"
            className="hidden md:flex p-1 text-[#A6B2C2] hover:text-white hover:bg-[#313A47] rounded-[3px] transition-colors"
          >
            {saveStatus === 'saved' && isSupabaseConfigured ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Database className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            title="Shortcuts & Help (?)"
            aria-label="Help and Shortcuts"
            className="p-1 text-[#A6B2C2] hover:text-white hover:bg-[#313A47] rounded-[3px] transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowLeftSidebar((v) => !v)}
            title={showLeftSidebar ? 'Hide Sheets & Layers ([)' : 'Show Sheets & Layers ([)'}
            aria-label="Toggle Sheets Sidebar"
            className={`p-1 rounded-[3px] transition-colors ${
              showLeftSidebar
                ? 'bg-[#2563EB] text-white'
                : 'text-[#A6B2C2] hover:text-white hover:bg-[#313A47]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            title={showRightPanel ? 'Hide Properties & BOQ (])' : 'Show Properties & BOQ (])'}
            aria-label="Toggle Properties Panel"
            className={`p-1 rounded-[3px] transition-colors ${
              showRightPanel
                ? 'bg-[#2563EB] text-white'
                : 'text-[#A6B2C2] hover:text-white hover:bg-[#313A47]'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {saveNotice && (
        <div className="px-4 py-1 bg-emerald-950/90 border-b border-emerald-700/60 text-emerald-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{saveNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            className="text-emerald-400 hover:text-white"
            aria-label="Dismiss save notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Non-blocking Validation Error Banner */}
      {errorBanner && (
        <div className="px-4 py-1.5 bg-red-950/90 border-b border-red-700/70 text-red-100 text-xs flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-0.5 text-red-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Collapsible 3-Pane CAD Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {showLeftSidebar && (
          <LeftSidebar
            sheets={sheets}
            activeSheetId={activeSheetId}
            onSelectSheet={(id) => {
              setActiveSheetId(id);
              setSelectedItemId(null);
            }}
            onDeleteSheet={handleDeleteSheet}
            onUpdateSheetTitle={handleUpdateSheetTitle}
            onUploadFiles={handleUploadFiles}
            onLoadSamplePlan={handleLoadSamplePlan}
            isLoadingFiles={isLoadingFiles}
            classifications={classifications}
            activeClassificationId={activeClassificationId}
            onSelectClassification={handleSelectClassification}
            onToggleClassificationVisibility={handleToggleClassificationVisibility}
            onAddClassification={handleAddClassification}
            items={items}
            activeSheet={activeSheet}
            onCollapse={() => setShowLeftSidebar(false)}
            onOpenGallery={() => setShowSheetGallery(true)}
          />
        )}

        {workspaceMode === 'drafting' || workspaceMode === 'takeoff' ? (
          <TakeoffCanvas
            sheet={activeSheet}
            sheets={sheets}
            activeSheetId={activeSheetId}
            onSelectSheet={(id) => {
              setActiveSheetId(id);
              setSelectedItemId(null);
            }}
            onDeleteSheet={handleDeleteSheet}
            onOpenStartScreen={() => setShowSplash(true)}
            workspaceMode={workspaceMode}
            onSetWorkspaceMode={(mode) => {
              setWorkspaceMode(mode);
              if (mode === 'takeoff') setShowRightPanel(true);
            }}
            onOpenPaymentWorkbook={(tab) => setPaymentWorkbookModal({ open: true, tab })}
            onOpenRebarStudio={() => handleOpenRebarDetail(selectedItemId)}
            onExportExcel={handleExportExcel}
            onOpenSheetGallery={() => setShowSheetGallery(true)}
            onOpenSqlModal={() => setShowSqlModal(true)}
            onOpenShortcutsModal={() => setShowShortcutsModal(true)}
            unitSystem={openTakeoffState.unitSystem}
            onToggleUnits={() =>
              setOpenTakeoffState((prev) => ({
                ...prev,
                unitSystem: prev.unitSystem === 'metric' ? 'imperial' : 'metric',
              }))
            }
            onOpenFeyselImport={() => bundleInputRef.current?.click()}
            classifications={classifications}
            activeClassificationId={activeClassificationId}
            activeComponentType={activeComponentType}
            onSelectComponentType={handleSelectComponentType}
            items={items}
            selectedItemId={selectedItemId}
            onSelectItem={setSelectedItemId}
            tool={tool}
            onChangeTool={setTool}
            onAddItem={handleAddItem}
            onAddMultipleItems={handleAddMultipleItems}
            onUpdateItemPoints={handleUpdateItemPoints}
            onCommitHistorySnapshot={(prevItems) => pushHistory({ items: prevItems })}
            onCommitGridHistorySnapshot={handleCommitGridHistorySnapshot}
            onUpdateItemLabel={handleUpdateItemLabel}
            onUpdateItemComponent={handleUpdateItemComponent}
            onUpdateItemDimensions={handleUpdateItemDimensions}
            onDuplicateItem={handleDuplicateItem}
            onDeleteItem={handleDeleteItem}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCalibrateScale={handleCalibrateScale}
            onUpdateSheetGrid={handleUpdateSheetGrid}
            onLoadSamplePlan={handleLoadSamplePlan}
            onUploadFiles={handleUploadFiles}
            focusRequest={focusRequest}
            showLeftSidebar={showLeftSidebar}
            showRightPanel={showRightPanel}
            onToggleLeftSidebar={() => setShowLeftSidebar((v) => !v)}
            onToggleRightPanel={() => setShowRightPanel((v) => !v)}
            measureLinesBySheet={measureLinesBySheet}
            onChangeMeasureLines={setMeasureLinesBySheet}
            persistedTransformsRef={persistedTransformsRef}
            cadPrefs={cadPrefs}
            onChangeCadPrefs={setCadPrefs}
            etabsLibrary={etabsLibrary}
            activeSectionId={activeSectionId}
            onSelectSectionId={setActiveSectionId}
            onOpenEtabsDefine={handleOpenEtabsDefine}
            onSaveToComputer={() => handleSaveProjectToComputer(false)}
            onSaveAsToComputer={() => handleSaveProjectToComputer(true)}
            onOpenCadFile={() => cadFileInputRef.current?.click()}
            onNewBlankCad={handleNewBlankCad}
            onOpenCadExport={() => setShowCadExportModal(true)}
            onMarkDirty={() => setHasUnsavedChanges(true)}
          />
        ) : workspaceMode === 'bar-schedule' ? (
          <BarScheduleWorkspace
            sheets={sheets}
            activeSheet={activeSheet}
            items={items}
            rebarEntries={rebarEntries}
            onAddRebarEntry={handleAddRebarEntry}
            onUpdateRebarEntry={handleUpdateRebarEntry}
            onDeleteRebarEntry={handleDeleteRebarEntry}
            onOpenRebarDetail={handleOpenRebarDetail}
            onAutoDetailAllRc={handleAutoDetailAllRc}
            onOpenCadExport={() => setShowCadExportModal(true)}
            onExportExcel={handleExportExcel}
            onSwitchToDrafting={() => setWorkspaceMode('drafting')}
            paymentMeta={{ ...paymentMeta, projectName: paymentMeta.projectName || projectName }}
            onOpenWorkbookSheet={(tab) => setPaymentWorkbookModal({ open: true, tab })}
          />
        ) : workspaceMode === 'estimate' ? (
          <EstimateWorkspace
            projectName={projectName}
            sheets={sheets}
            activeSheet={activeSheet}
            classifications={classifications}
            items={items}
            parsedElements={parsedElements}
            rebarEntries={rebarEntries}
            rates={rates}
            state={openTakeoffState}
            activeTab={estimateTab}
            onChangeTab={setEstimateTab}
            onUpdateState={setOpenTakeoffState}
            onUpdateRate={handleUpdateRate}
            onSelectSheet={(id) => {
              setActiveSheetId(id);
              setWorkspaceMode('drafting');
            }}
            onJumpToReadinessTarget={(target: BidReadinessCheck['target']) => {
              if (target.kind === 'sample') {
                handleLoadSamplePlan();
                setWorkspaceMode('drafting');
              } else if (target.kind === 'sheet') {
                setActiveSheetId(target.sheetId);
                setWorkspaceMode('drafting');
                setTool('calibrate');
              } else if (target.kind === 'mode') {
                setWorkspaceMode(target.mode);
              } else if (target.kind === 'estimate-tab') {
                setEstimateTab(target.tab);
              } else if (target.kind === 'rebar') {
                handleOpenRebarDetail(selectedItemId);
              }
            }}
          />
        ) : workspaceMode === 'bim' ? (
          <BimWorkspace
            projectName={projectName}
            sheets={sheets}
            classifications={classifications}
            items={items}
            levels={buildingLevels}
            bimSettings={bimSettings}
            clashes={bimClashes}
            resolvedClashIds={resolvedClashIds}
            onToggleClashResolved={handleToggleClashResolved}
            onRerunClashes={() => setClashRefreshTick((t) => t + 1)}
            onUpdateBimSettings={handleUpdateBimSettings}
            onAddLevel={handleAddLevel}
            onUpdateLevel={handleUpdateLevel}
            onDeleteLevel={handleDeleteLevel}
            onDuplicateLevelElements={handleDuplicateLevelElements}
            onUpdateItemBim={handleUpdateItemBim}
            onExportIfc4={handleExportIfc4}
            onPreviewIn3D={handlePreviewBimIn3D}
            onOpenItemIn2D={handleSelectAndFocusItem}
          />
        ) : (
          <Structural3DViewer
            sheet={activeSheet}
            sheets={sheets}
            levels={buildingLevels}
            classifications={classifications}
            items={items}
            selectedItemId={selectedItemId}
            onSelectItem={setSelectedItemId}
            onSwitchTo2D={() => setWorkspaceMode('drafting')}
            onLoadSamplePlan={handleLoadSamplePlan}
            showLeftSidebar={showLeftSidebar}
            showRightPanel={showRightPanel}
            onToggleLeftSidebar={() => setShowLeftSidebar((v) => !v)}
            onToggleRightPanel={() => setShowRightPanel((v) => !v)}
            initialColorMode={bim3dColorMode}
            clashItemIds={unresolvedClashItemIds}
            maxPhaseOrder={bimMaxPhaseOrder}
            onOpenBimWorkspace={() => setWorkspaceMode('bim')}
            onExportIfc={handleExportIfc4}
          />
        )}

        {showRightPanel &&
          workspaceMode !== 'bar-schedule' &&
          workspaceMode !== 'estimate' &&
          workspaceMode !== 'bim' && (
          <RightPanel
            sheets={sheets}
            activeSheet={activeSheet}
            classifications={classifications}
            items={items}
            selectedItemId={selectedItemId}
            onSelectAndFocusItem={handleSelectAndFocusItem}
            onUpdateItemLabel={handleUpdateItemLabel}
            onUpdateItemMark={handleUpdateItemMark}
            onUpdateItemComponent={handleUpdateItemComponent}
            onUpdateItemDimensions={handleUpdateItemDimensions}
            onUpdateItemReinforcement={handleUpdateItemReinforcement}
            onDeleteItem={handleDeleteItem}
            onUpdateWallHeight={handleUpdateWallHeight}
            onUpdateHcbThickness={handleUpdateHcbThickness}
            parsedElements={parsedElements}
            onAddParsedElement={handleAddParsedElement}
            onSeedStandardSpecs={handleSeedStandardSpecs}
            onUpdateParsedElement={handleUpdateParsedElement}
            onDeleteParsedElement={handleDeleteParsedElement}
            onLinkParsedSpecToItem={handleLinkParsedSpecToItem}
            onAutoLinkAllByMark={handleAutoLinkAllByMark}
            rebarEntries={rebarEntries}
            onAddRebarEntry={handleAddRebarEntry}
            onUpdateRebarEntry={handleUpdateRebarEntry}
            onDeleteRebarEntry={handleDeleteRebarEntry}
            rates={rates}
            onUpdateRate={handleUpdateRate}
            onOpenRebarDetail={handleOpenRebarDetail}
            onAutoDetailAllRc={handleAutoDetailAllRc}
            onOpenBarSchedule={() => setWorkspaceMode('bar-schedule')}
            onOpenPaymentWorkbook={(tab) => setPaymentWorkbookModal({ open: true, tab })}
            onCollapse={() => setShowRightPanel(false)}
            levels={buildingLevels}
            onUpdateItemBim={handleUpdateItemBim}
          />
        )}
      </main>

      {/* Matching Model & Layout Bar for non-drafting modes (Drafting/Takeoff renders it integrated with live coordinates) */}
      {workspaceMode !== 'drafting' && workspaceMode !== 'takeoff' && (
        <footer className="h-7 px-2 bg-[#1D232B] border-t border-[#0F1318] flex items-center justify-between gap-2 text-[11px] shrink-0 select-none">
          <div className="flex items-center h-full">
            {(
              [
                { id: 'drafting', label: 'Model' },
                { id: 'takeoff', label: 'Takeoff' },
                { id: 'bar-schedule', label: 'BBS' },
                { id: 'estimate', label: 'Estimate' },
                { id: 'bim', label: 'BIM Hub' },
                { id: '3d', label: '3D View' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setWorkspaceMode(tab.id);
                  if (tab.id === 'takeoff') setShowRightPanel(true);
                }}
                className={`h-full px-3 text-[11px] font-medium border-r border-[#2D3542] transition-colors whitespace-nowrap ${
                  workspaceMode === tab.id
                    ? 'bg-[#2B3442] text-white border-t-2 border-t-[#38BDF8]'
                    : 'text-[#9AA6B6] hover:text-white hover:bg-[#252C36]'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPaymentWorkbookModal({ open: true, tab: 'boq' })}
              className="h-full px-3 text-[11px] font-medium border-r border-[#2D3542] text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap"
            >
              BOQ
            </button>
            <button
              type="button"
              onClick={handleNewBlankCad}
              title="New Blank CAD Drawing"
              className="h-full px-2.5 text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors"
            >
              +
            </button>
          </div>
          <div className="flex items-center gap-2.5 font-mono-tabular text-[10px] text-[#8F9BAE]">
            <span>
              {workspaceMode === 'bar-schedule'
                ? 'BAR SCHEDULE'
                : workspaceMode === 'estimate'
                ? 'ESTIMATE'
                : workspaceMode === 'bim'
                ? 'BIM COORDINATION'
                : '3D MODEL'}
            </span>
            <button
              type="button"
              onClick={() => handleOpenRebarDetail(selectedItemId)}
              className="px-2 py-0.5 rounded bg-[#2563EB]/20 hover:bg-[#2563EB] text-sky-300 hover:text-white transition-colors"
            >
              Rebar Studio
            </button>
            <button
              type="button"
              onClick={handleSaveProject}
              className="px-2 py-0.5 rounded bg-[#28313E] hover:bg-[#364354] text-[#CBD5E1] hover:text-white transition-colors"
            >
              {hasUnsavedChanges ? 'Save*' : 'Saved'}
            </button>
          </div>
        </footer>
      )}

      <SupabaseSetupModal isOpen={showSqlModal} onClose={() => setShowSqlModal(false)} />

      <RebarDetailingModal
        isOpen={showRebarModal}
        onClose={() => setShowRebarModal(false)}
        sheets={sheets}
        activeSheet={activeSheet}
        classifications={classifications}
        items={items}
        rebarEntries={rebarEntries}
        initialSelectedItemId={rebarFocusItemId}
        onApplyMemberRebarDetail={handleApplyMemberRebarDetail}
        onApplyContinuousGradeBeam={handleApplyContinuousGradeBeam}
        onAutoDetailAllRc={handleAutoDetailAllRc}
        onOpenCadExport={() => setShowCadExportModal(true)}
      />

      <CadExportModal
        isOpen={showCadExportModal}
        onClose={() => setShowCadExportModal(false)}
        projectName={projectName}
        sheets={sheets}
        activeSheet={activeSheet}
        classifications={classifications}
        items={items}
        rebarEntries={rebarEntries}
        onExportIfc={handleExportIfc4}
      />

      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        sheets={sheets}
        items={items}
        rebarEntries={rebarEntries}
        unitSystem={openTakeoffState.unitSystem}
        onSetWorkspaceMode={(mode) => {
          setWorkspaceMode(mode);
          if (mode === 'takeoff') setShowRightPanel(true);
        }}
        onSelectTool={setTool}
        onSelectSheet={(id) => {
          setActiveSheetId(id);
          setSelectedItemId(null);
        }}
        onFocusItem={handleSelectAndFocusItem}
        onOpenSheetGallery={() => setShowSheetGallery(true)}
        onOpenRebarStudio={() => handleOpenRebarDetail(selectedItemId)}
        onOpenCadExport={() => setShowCadExportModal(true)}
        onExportIfc={handleExportIfc4}
        onExportExcel={handleExportExcel}
        onToggleUnits={() =>
          setOpenTakeoffState((prev) => ({
            ...prev,
            unitSystem: prev.unitSystem === 'metric' ? 'imperial' : 'metric',
          }))
        }
        onLoadSamplePlan={handleLoadSamplePlan}
      />

      <SheetGalleryModal
        isOpen={showSheetGallery}
        onClose={() => setShowSheetGallery(false)}
        sheets={sheets}
        activeSheetId={activeSheetId}
        items={items}
        onSelectSheet={(id) => {
          setActiveSheetId(id);
          setSelectedItemId(null);
          setWorkspaceMode('drafting');
        }}
      />

      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      <EtabsDefineModal
        isOpen={etabsDefineModal.open}
        initialTab={etabsDefineModal.tab}
        initialSectionId={etabsDefineModal.sectionId}
        library={etabsLibrary}
        onChangeLibrary={handleChangeEtabsLibrary}
        onUseAndDrawSection={handleUseAndDrawSection}
        onClose={() => setEtabsDefineModal((prev) => ({ ...prev, open: false }))}
      />

      {paymentWorkbookModal.open && (
        <PaymentWorkbookView
          meta={{
            ...paymentMeta,
            projectName: paymentMeta.projectName || projectName,
            clientName: paymentMeta.clientName || openTakeoffState.proposal.clientName,
            contractorName: paymentMeta.contractorName || openTakeoffState.proposal.companyName,
            location: paymentMeta.location || openTakeoffState.proposal.projectLocation,
          }}
          onChangeMeta={handleChangePaymentMeta}
          boq={computeEurocodeBoq(sheets, classifications, items, rebarEntries, rates)}
          rebarEntries={rebarEntries}
          activeTab={paymentWorkbookModal.tab}
          onChangeTab={(tab) => setPaymentWorkbookModal({ open: true, tab })}
          onExportExcel={handleExportExcel}
          onClose={() => setPaymentWorkbookModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel}
        destructive={confirmAction?.destructive}
        onConfirm={() => confirmAction?.onConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
