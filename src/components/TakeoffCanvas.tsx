import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Crosshair,
  Database,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileSearch,
  FileSpreadsheet,
  Focus,
  Grid,
  Grid3X3,
  Hand,
  HelpCircle,
  LayoutGrid,
  Magnet,
  MapPin,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  PanelLeftOpen,
  PanelRightOpen,
  Pentagon,
  Plus,
  Redo2,
  Ruler,
  Save,
  Spline,
  Square,
  Table2,
  Trash2,
  Undo2,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  Box,
  Layers,
  Columns3,
  Minus,
  Type,
  RotateCw,
  FlipHorizontal,
  Scissors,
  FolderOpen,
  FilePlus2,
} from 'lucide-react';
import {
  buildItemDimensionsFromSection,
  componentTypeToMemberKinds,
  EtabsLibraryState,
  memberKindToComponentType,
} from '../types/etabs';
import {
  CadMeasureLine,
  COMPONENT_PRESETS,
  HcbThicknessCm,
  isBeamComponentType,
  ItemDimensions,
  PlanSheet,
  Point,
  StructuralComponentType,
  StructuralGridConfig,
  TakeoffClassification,
  TakeoffItem,
  ToolMode,
} from '../types/takeoff';
import {
  computeAngleDegrees,
  computeItemMetrics,
  createCirclePolygonPoints,
  createRectanglePolygonPoints,
  distanceBetween,
  findSnapTarget,
  isPointInPolygon,
  isPointNearPolyline,
  pathLengthPx,
  polygonAreaPx,
  polygonCentroid,
  projectPointByDistance,
  SnapKind,
  snapOrthogonalPoint,
} from '../utils/geometry';
import {
  computeGridExtensionCandidate,
  computeGridGeometry,
  createDefaultStructuralGrid,
  findGridBayAtPoint,
  findGridIntersectionsInBox,
  findGridSnapTarget,
  findNearestGridSpan,
  GridAxisHit,
  GridBayCandidate,
  GridExtensionPreview,
  GridSpanCandidate,
  hitTestGridAxis,
  insertGridAxisAfter,
  makeAlphabetLabel,
  moveGridAxisToPoint,
  nextGridAxisLabel,
  removeGridAxis,
  renameGridAxis,
  resolveFirstGridXYFrame,
  updateGridAxisSpacing,
} from '../utils/gridSystem';
import { cacheCadDrawing, CadDrawingData, CadNormalizedEntity, getCachedCadDrawing } from '../utils/cadLoader';
import {
  buildCadLayerList,
  ensureSheetCadData,
  explodePolylineEntity,
  getCadEntityMetrics,
  hitTestCadEntity,
  mirrorCadEntity,
  offsetCadEntity,
  rotateCadEntity,
  sampleThreePointArc,
  scaleCadEntity,
  transformTakeoffPoints,
  translateCadEntity,
} from '../utils/cadEdit';
import { CadVectorLayer } from './CadVectorLayer';
import { CadLayerPanel } from './CadLayerPanel';
import { CadEntityInspector } from './CadEntityInspector';
import { CadCommandBar } from './CadCommandBar';
import { GridSetupModal } from './GridSetupModal';
import { PdfAxisGeneratorModal } from './PdfAxisGeneratorModal';
import { AxisCalibrationModal } from './AxisCalibrationModal';
import { CadEstimatorModal } from './CadEstimatorModal';

type SheetDisplayMode = 'normal' | 'dim' | 'blueprint';

type GridDrawWizardState =
  | { step: 'pick-origin'; templateGrid?: StructuralGridConfig | null }
  | { step: 'pick-x'; origin: Point; templateGrid?: StructuralGridConfig | null }
  | {
      step: 'pick-y';
      origin: Point;
      xTarget: Point;
      xDir: Point;
      rotationDeg: number;
      firstXSpacingM: number;
      templateGrid?: StructuralGridConfig | null;
    }
  | {
      step: 'extend-grid';
      firstXSpacingM: number;
      firstYSpacingM: number;
      lastAddedAxis?: 'xAxes' | 'yAxes';
    };

interface TakeoffCanvasProps {
  sheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  activeClassificationId: string;
  activeComponentType: StructuralComponentType;
  onSelectComponentType: (type: StructuralComponentType) => void;
  items: TakeoffItem[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  tool: ToolMode;
  onChangeTool: (tool: ToolMode) => void;
  onAddItem: (item: Omit<TakeoffItem, 'id'>) => string;
  onAddMultipleItems?: (itemsData: Array<Omit<TakeoffItem, 'id'>>) => void;
  onUpdateItemPoints: (id: string, points: Point[]) => void;
  onCommitHistorySnapshot?: (prevItems: TakeoffItem[]) => void;
  onCommitGridHistorySnapshot?: (sheetId: string, prevGrid: StructuralGridConfig | undefined) => void;
  onUpdateItemLabel: (id: string, label: string) => void;
  onUpdateItemComponent: (id: string, componentType: StructuralComponentType) => void;
  onUpdateItemDimensions: (id: string, dims: Partial<ItemDimensions>) => void;
  onDuplicateItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCalibrateScale: (
    sheetId: string,
    pixelsPerMeter: number,
    pts: [Point, Point],
    meters: number
  ) => void;
  onUpdateSheetGrid: (sheetId: string, grid: StructuralGridConfig, commitHistory?: boolean) => void;
  onLoadSamplePlan: () => void;
  onUploadFiles?: (files: FileList | File[]) => void;
  focusRequest: { itemId: string; nonce: number } | null;
  showLeftSidebar: boolean;
  showRightPanel: boolean;
  onToggleLeftSidebar: () => void;
  onToggleRightPanel: () => void;
  measureLinesBySheet?: Record<string, CadMeasureLine[]>;
  onChangeMeasureLines?: React.Dispatch<React.SetStateAction<Record<string, CadMeasureLine[]>>>;
  persistedTransformsRef?: React.MutableRefObject<Record<string, { scale: number; tx: number; ty: number }>>;
  cadPrefs?: {
    orthoMode: boolean;
    osnapEnabled: boolean;
    showGrid: boolean;
    showCrosshair: boolean;
    sheetViewMode: SheetDisplayMode;
  };
  onChangeCadPrefs?: React.Dispatch<
    React.SetStateAction<{
      orthoMode: boolean;
      osnapEnabled: boolean;
      showGrid: boolean;
      showCrosshair: boolean;
      sheetViewMode: SheetDisplayMode;
    }>
  >;
  etabsLibrary?: EtabsLibraryState;
  activeSectionId?: string;
  onSelectSectionId?: (id: string) => void;
  onOpenEtabsDefine?: (tab: 'materials' | 'sections', sectionId?: string | null) => void;
  onSaveToComputer?: () => void;
  onSaveAsToComputer?: () => void;
  onOpenCadFile?: () => void;
  onNewBlankCad?: () => void;
  onOpenCadExport?: () => void;
  onMarkDirty?: () => void;
  sheets?: PlanSheet[];
  activeSheetId?: string | null;
  onSelectSheet?: (id: string) => void;
  onDeleteSheet?: (id: string) => void;
  onOpenStartScreen?: () => void;
  workspaceMode?: 'drafting' | 'bar-schedule' | 'takeoff' | 'estimate' | 'bim' | '3d';
  onSetWorkspaceMode?: (mode: 'drafting' | 'bar-schedule' | 'takeoff' | 'estimate' | 'bim' | '3d') => void;
  onOpenPaymentWorkbook?: (tab: 'boq' | 'takeoff' | 'bbs') => void;
  onOpenRebarStudio?: () => void;
  onExportExcel?: () => void;
  onOpenSheetGallery?: () => void;
  onOpenSqlModal?: () => void;
  onOpenShortcutsModal?: () => void;
  unitSystem?: 'metric' | 'imperial';
  onToggleUnits?: () => void;
  onOpenFeyselImport?: () => void;
}

export const TakeoffCanvas: React.FC<TakeoffCanvasProps> = ({
  sheet,
  classifications,
  activeClassificationId,
  activeComponentType,
  onSelectComponentType,
  items,
  selectedItemId,
  onSelectItem,
  tool,
  onChangeTool,
  onAddItem,
  onAddMultipleItems,
  onUpdateItemPoints,
  onCommitHistorySnapshot,
  onCommitGridHistorySnapshot,
  onUpdateItemLabel,
  onUpdateItemComponent,
  onUpdateItemDimensions,
  onDuplicateItem,
  onDeleteItem,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCalibrateScale,
  onUpdateSheetGrid,
  onLoadSamplePlan,
  onUploadFiles,
  focusRequest,
  showLeftSidebar,
  showRightPanel,
  onToggleLeftSidebar,
  onToggleRightPanel,
  measureLinesBySheet,
  onChangeMeasureLines,
  persistedTransformsRef,
  cadPrefs,
  onChangeCadPrefs,
  etabsLibrary,
  activeSectionId,
  onSelectSectionId,
  onOpenEtabsDefine,
  onSaveToComputer,
  onSaveAsToComputer,
  onOpenCadFile,
  onNewBlankCad,
  onOpenCadExport,
  onMarkDirty,
  sheets,
  activeSheetId,
  onSelectSheet,
  onDeleteSheet,
  onOpenStartScreen,
  workspaceMode = 'drafting',
  onSetWorkspaceMode,
  onOpenPaymentWorkbook,
  onOpenRebarStudio,
  onExportExcel,
  onOpenSheetGallery,
  onOpenSqlModal,
  onOpenShortcutsModal,
  unitSystem = 'metric',
  onToggleUnits,
  onOpenFeyselImport,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const restoredSheetRef = useRef<string | null>(null);
  const [transform, setTransform] = useState(() =>
    sheet && persistedTransformsRef?.current[sheet.id]
      ? persistedTransformsRef.current[sheet.id]
      : { scale: 0.65, tx: 40, ty: 24 }
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);

  // CAD & ETABS Drafting Aids (controlled if provided so state persists across 2D <-> 3D)
  const [localPrefs, setLocalPrefs] = useState({
    orthoMode: false,
    osnapEnabled: true,
    showGrid: false,
    showCrosshair: true,
    sheetViewMode: 'normal' as SheetDisplayMode,
  });
  const activePrefs = cadPrefs ?? localPrefs;
  const orthoMode = activePrefs.orthoMode;
  const osnapEnabled = activePrefs.osnapEnabled;
  const showGrid = activePrefs.showGrid;
  const showCrosshair = activePrefs.showCrosshair;
  const sheetViewMode = activePrefs.sheetViewMode;

  const updatePrefs = onChangeCadPrefs ?? setLocalPrefs;
  const setOrthoMode = useCallback(
    (updater: boolean | ((v: boolean) => boolean)) =>
      updatePrefs((p) => ({
        ...p,
        orthoMode: typeof updater === 'function' ? updater(p.orthoMode) : updater,
      })),
    [updatePrefs]
  );
  const setOsnapEnabled = useCallback(
    (updater: boolean | ((v: boolean) => boolean)) =>
      updatePrefs((p) => ({
        ...p,
        osnapEnabled: typeof updater === 'function' ? updater(p.osnapEnabled) : updater,
      })),
    [updatePrefs]
  );
  const setShowGrid = useCallback(
    (updater: boolean | ((v: boolean) => boolean)) =>
      updatePrefs((p) => ({
        ...p,
        showGrid: typeof updater === 'function' ? updater(p.showGrid) : updater,
      })),
    [updatePrefs]
  );
  const setShowCrosshair = useCallback(
    (updater: boolean | ((v: boolean) => boolean)) =>
      updatePrefs((p) => ({
        ...p,
        showCrosshair: typeof updater === 'function' ? updater(p.showCrosshair) : updater,
      })),
    [updatePrefs]
  );
  const setSheetViewMode = useCallback(
    (updater: SheetDisplayMode | ((v: SheetDisplayMode) => SheetDisplayMode)) =>
      updatePrefs((p) => ({
        ...p,
        sheetViewMode: typeof updater === 'function' ? updater(p.sheetViewMode) : updater,
      })),
    [updatePrefs]
  );

  // ETABS Structural Grid & C/C Overlay State
  const [showGridSetupModal, setShowGridSetupModal] = useState(false);
  const [showPdfAxisModal, setShowPdfAxisModal] = useState(false);
  const [showAxisCalModal, setShowAxisCalModal] = useState(false);
  const [showCadEstimatorModal, setShowCadEstimatorModal] = useState(false);
  const [openCanvasMenu, setOpenCanvasMenu] = useState<'grid' | 'scale' | 'quick-draft' | null>(null);
  const [ribbonTab, setRibbonTab] = useState<
    'home' | 'structure' | 'insert' | 'annotate' | 'output' | 'manage'
  >('home');
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const canvasMenusRef = useRef<HTMLDivElement>(null);
  const quickDraftMenuRef = useRef<HTMLDivElement>(null);
  const [inlineAxisEdit, setInlineAxisEdit] = useState<{
    axisType: 'xAxes' | 'yAxes';
    index: number;
    value: string;
    x: number;
    y: number;
  } | null>(null);
  const [gridDrawState, setGridDrawState] = useState<GridDrawWizardState | null>(null);
  const [gridFillXCount, setGridFillXCount] = useState(4);
  const [gridFillYCount, setGridFillYCount] = useState(4);
  const [editingCcTarget, setEditingCcTarget] = useState<{
    axis: 'xAxes' | 'yAxes';
    index: number;
    value: string;
  } | null>(null);

  // ETABS Properties-of-Object draft overrides for newly drawn members
  const [draftDimsByType, setDraftDimsByType] = useState<Partial<Record<StructuralComponentType, ItemDimensions>>>({});

  // ETABS Quick-Draw hover & marquee batch-place state
  const [hoveredGridSpan, setHoveredGridSpan] = useState<GridSpanCandidate | null>(null);
  const [hoveredGridBay, setHoveredGridBay] = useState<GridBayCandidate | null>(null);
  const [countMarqueeStart, setCountMarqueeStart] = useState<Point | null>(null);
  const [gridExtendPreview, setGridExtendPreview] = useState<GridExtensionPreview | null>(null);
  const [hoveredGridAxis, setHoveredGridAxis] = useState<GridAxisHit | null>(null);
  const [selectedGridAxis, setSelectedGridAxis] = useState<{
    axisType: 'xAxes' | 'yAxes';
    index: number;
    id: string;
    label: string;
  } | null>(null);
  const [gridContextMenu, setGridContextMenu] = useState<{
    clientX: number;
    clientY: number;
    axisType: 'xAxes' | 'yAxes';
    index: number;
    id: string;
    label: string;
  } | null>(null);
  const [memberContextMenu, setMemberContextMenu] = useState<{
    clientX: number;
    clientY: number;
    itemId: string;
  } | null>(null);
  const [gridMenuPanel, setGridMenuPanel] = useState<'actions' | 'rename' | 'spacing'>('actions');
  const [gridMenuRenameVal, setGridMenuRenameVal] = useState('');
  const [gridMenuSpacingVal, setGridMenuSpacingVal] = useState('');
  const [draggingGridAxis, setDraggingGridAxis] = useState<{
    axisType: 'xAxes' | 'yAxes';
    index: number;
    label: string;
    moveWholeGrid: boolean;
  } | null>(null);

  // Direct Distance Entry buffer (e.g. typing "4.5" + Enter while drawing segment)
  const [ddeBuffer, setDdeBuffer] = useState('');

  // Panning state
  const panStartRef = useRef<{ clientX: number; clientY: number; tx: number; ty: number } | null>(
    null
  );

  // Calibration state
  const [calPts, setCalPts] = useState<Point[]>([]);
  const [calPromptDistPx, setCalPromptDistPx] = useState<number | null>(null);
  const [calInputMeters, setCalInputMeters] = useState('5.00');

  // Interactive CAD shape drafting state
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [rectStart, setRectStart] = useState<Point | null>(null);
  const [cadLineStart, setCadLineStart] = useState<Point | null>(null);
  const [cadArcPts, setCadArcPts] = useState<Point[]>([]);
  const [cadTextPrompt, setCadTextPrompt] = useState<{ pt: Point; text: string; heightM: string } | null>(null);

  // Full CAD Layer & Entity Editing state (per sheet)
  const [showCadLayerPanel, setShowCadLayerPanel] = useState(false);
  const [cadRevision, setCadRevision] = useState(0);
  const [cadUndoStack, setCadUndoStack] = useState<Record<string, CadNormalizedEntity[][]>>({});
  const [cadRedoStack, setCadRedoStack] = useState<Record<string, CadNormalizedEntity[][]>>({});
  const [selectedCadEntityIndex, setSelectedCadEntityIndex] = useState<number | null>(null);
  const [hiddenLayersBySheet, setHiddenLayersBySheet] = useState<Record<string, string[]>>({});
  const [lockedLayersBySheet, setLockedLayersBySheet] = useState<Record<string, string[]>>({});
  const [layerColorOverridesBySheet, setLayerColorOverridesBySheet] = useState<Record<string, Record<string, string>>>({});
  const [activeCadLayerBySheet, setActiveCadLayerBySheet] = useState<Record<string, string>>({});
  const [cmdMessage, setCmdMessage] = useState('Ready — open a DWG/DXF or type a CAD command');
  const [circleCenter, setCircleCenter] = useState<Point | null>(null);
  const [measureStart, setMeasureStart] = useState<Point | null>(null);
  const [localMeasureLines, setLocalMeasureLines] = useState<Record<string, CadMeasureLine[]>>({});
  const measureLines = measureLinesBySheet ?? localMeasureLines;
  const setMeasureLines = onChangeMeasureLines ?? setLocalMeasureLines;

  const [cursorSheetPt, setCursorSheetPt] = useState<Point | null>(null);
  const [snapTarget, setSnapTarget] = useState<{
    point: Point;
    kind: SnapKind | 'grid-intersection' | 'grid-line';
    label?: string;
  } | null>(null);

  // Vertex, item, or grid axis dragging state (records initial items snapshot for Undo)
  const dragActionRef = useRef<
    | { type: 'vertex'; itemId: string; vertexIdx: number; snapshotItems: TakeoffItem[] }
    | {
        type: 'move-item';
        itemId: string;
        startPt: Point;
        initialPoints: Point[];
        snapshotItems: TakeoffItem[];
        moved: boolean;
      }
      | {
          type: 'grid-axis';
          axisType: 'xAxes' | 'yAxes';
          axisIndex: number;
          label: string;
          moveWholeGrid: boolean;
          snapshotSheetId: string;
          snapshotGrid: StructuralGridConfig | undefined;
          moved: boolean;
        }
      | null
    >(null);

  const clsMap = useMemo(() => new Map(classifications.map((c) => [c.id, c])), [classifications]);
  const activeCls = clsMap.get(activeClassificationId) || classifications[0];

  const sheetItems = useMemo(() => {
    if (!sheet) return [];
    return items.filter((it) => {
      if (it.sheetId !== sheet.id) return false;
      const cls = clsMap.get(it.classificationId);
      return cls ? cls.visible : true;
    });
  }, [items, sheet, clsMap]);

  const activeMeasureLines = useMemo(
    () => (sheet ? measureLines[sheet.id] || [] : []),
    [measureLines, sheet]
  );

  const cachedCadDrawing = useMemo(
    () => (sheet ? getCachedCadDrawing(sheet.id) : null),
    // cadRevision explicitly invalidates when user adds/edits/deletes CAD entities
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet?.id, cadRevision]
  );

  const hiddenLayersSet = useMemo(
    () => new Set(sheet ? hiddenLayersBySheet[sheet.id] || [] : []),
    [sheet, hiddenLayersBySheet]
  );
  const lockedLayersSet = useMemo(
    () => new Set(sheet ? lockedLayersBySheet[sheet.id] || [] : []),
    [sheet, lockedLayersBySheet]
  );
  const layerColorOverrides = useMemo(
    () => (sheet ? layerColorOverridesBySheet[sheet.id] || {} : {}),
    [sheet, layerColorOverridesBySheet]
  );
  const activeCadLayer = useMemo(
    () => (sheet ? activeCadLayerBySheet[sheet.id] || '0' : '0'),
    [sheet, activeCadLayerBySheet]
  );
  const cadLayerList = useMemo(
    () => buildCadLayerList(cachedCadDrawing, hiddenLayersSet, lockedLayersSet, layerColorOverrides),
    [cachedCadDrawing, hiddenLayersSet, lockedLayersSet, layerColorOverrides]
  );
  const selectedCadEntity = useMemo(() => {
    if (!cachedCadDrawing || selectedCadEntityIndex === null) return null;
    return cachedCadDrawing.entities[selectedCadEntityIndex] || null;
  }, [cachedCadDrawing, selectedCadEntityIndex]);
  const selectedCadEntityMetrics = useMemo(() => {
    if (!selectedCadEntity) return null;
    return getCadEntityMetrics(selectedCadEntity, sheet?.pixelsPerMeter ?? null);
  }, [selectedCadEntity, sheet?.pixelsPerMeter]);

  const mutateSheetCadEntities = useCallback(
    (
      updater: (cad: CadDrawingData) => {
        entities: CadNormalizedEntity[];
        layerColors?: Record<string, string>;
      },
      recordUndo = true
    ) => {
      if (!sheet) return;
      const current = getCachedCadDrawing(sheet.id) || ensureSheetCadData(sheet);
      if (recordUndo) {
        const snapshot = current.entities.map((e) => ({ ...e }));
        setCadUndoStack((prev) => ({
          ...prev,
          [sheet.id]: [...(prev[sheet.id] || []).slice(-29), snapshot],
        }));
        setCadRedoStack((prev) => ({ ...prev, [sheet.id]: [] }));
      }
      const next = updater(current);
      const updated: CadDrawingData = {
        ...current,
        entities: next.entities,
        layerColors: next.layerColors ?? current.layerColors,
      };
      cacheCadDrawing(sheet.id, updated);
      setCadRevision((r) => r + 1);
      onMarkDirty?.();
    },
    [sheet, onMarkDirty]
  );

  const handleCadUndo = useCallback(() => {
    if (!sheet) return false;
    const stack = cadUndoStack[sheet.id] || [];
    if (stack.length === 0) return false;
    const current = getCachedCadDrawing(sheet.id);
    const prevEntities = stack[stack.length - 1];
    setCadUndoStack((prev) => ({ ...prev, [sheet.id]: stack.slice(0, -1) }));
    if (current) {
      setCadRedoStack((prev) => ({
        ...prev,
        [sheet.id]: [...(prev[sheet.id] || []).slice(-29), current.entities],
      }));
      cacheCadDrawing(sheet.id, { ...current, entities: prevEntities });
      setCadRevision((r) => r + 1);
      setSelectedCadEntityIndex(null);
      setCmdMessage('Undo CAD edit');
      return true;
    }
    return false;
  }, [sheet, cadUndoStack]);

  const handleCadRedo = useCallback(() => {
    if (!sheet) return false;
    const stack = cadRedoStack[sheet.id] || [];
    if (stack.length === 0) return false;
    const current = getCachedCadDrawing(sheet.id);
    const nextEntities = stack[stack.length - 1];
    setCadRedoStack((prev) => ({ ...prev, [sheet.id]: stack.slice(0, -1) }));
    if (current) {
      setCadUndoStack((prev) => ({
        ...prev,
        [sheet.id]: [...(prev[sheet.id] || []).slice(-29), current.entities],
      }));
      cacheCadDrawing(sheet.id, { ...current, entities: nextEntities });
      setCadRevision((r) => r + 1);
      setCmdMessage('Redo CAD edit');
      return true;
    }
    return false;
  }, [sheet, cadRedoStack]);

  const handleExecuteCadCommand = useCallback(
    (rawCmd: string, arg?: string): boolean => {
      const cmd = rawCmd.toUpperCase();
      const ppm = sheet?.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 60;

      if (cmd === 'L' || cmd === 'LINE') {
        onChangeTool('cad-line');
        setCmdMessage('LINE: Click start point, then end point (Esc to stop)');
        return true;
      }
      if (cmd === 'PL' || cmd === 'PLINE') {
        onChangeTool('linear');
        setCmdMessage('PLINE: Click vertices · Enter/dbl-click to finish');
        return true;
      }
      if (cmd === 'REC' || cmd === 'RECT' || cmd === 'BOX') {
        onChangeTool('rectangle');
        setCmdMessage('RECT: Click first corner, then opposite corner');
        return true;
      }
      if (cmd === 'C' || cmd === 'CIRCLE') {
        onChangeTool('circle');
        setCmdMessage('CIRCLE: Click center point, then radius');
        return true;
      }
      if (cmd === 'A' || cmd === 'ARC') {
        onChangeTool('cad-arc');
        setCadArcPts([]);
        setCmdMessage('ARC: Click start point, mid point, and end point');
        return true;
      }
      if (cmd === 'T' || cmd === 'TEXT' || cmd === 'MT' || cmd === 'MTEXT') {
        onChangeTool('cad-text');
        setCmdMessage('TEXT: Click insertion point on drawing to place text note');
        return true;
      }
      if (cmd === 'P' || cmd === 'POLY' || cmd === 'AREA') {
        onChangeTool('polygon');
        setCmdMessage('AREA: Click polygon corners · Enter to close');
        return true;
      }
      if (cmd === 'DI' || cmd === 'DIST' || cmd === 'MEASURE') {
        onChangeTool('measure');
        setCmdMessage('DIST: Click two points to measure distance');
        return true;
      }
      if (cmd === 'Z' || cmd === 'ZE' || cmd === 'ZOOM' || cmd === 'EXTENTS') {
        fitToScreen();
        setCmdMessage('ZOOM Extents applied');
        return true;
      }
      if (cmd === 'LA' || cmd === 'LAY' || cmd === 'LAYER') {
        setShowCadLayerPanel((v) => !v);
        setCmdMessage('Toggled CAD Layer Properties Manager');
        return true;
      }
      if (cmd === 'G' || cmd === 'GRID') {
        setShowGrid((v) => !v);
        setCmdMessage('Toggled reference grid');
        return true;
      }
      if (cmd === 'OPEN' || cmd === 'OPENFILE') {
        onOpenCadFile?.();
        setCmdMessage('Opening CAD file picker (.dwg / .dxf)...');
        return true;
      }
      if (cmd === 'NEW' || cmd === 'NEWCAD') {
        onNewBlankCad?.();
        setCmdMessage('Created new blank CAD drawing');
        return true;
      }
      if (cmd === 'SAVE' || cmd === 'QSAVE') {
        onSaveToComputer?.();
        setCmdMessage('Saving project on computer...');
        return true;
      }
      if (cmd === 'SAVEAS' || cmd === 'BACKUP') {
        onSaveAsToComputer?.();
        setCmdMessage('Saving project copy on computer...');
        return true;
      }
      if (cmd === 'DXF' || cmd === 'EXPORT') {
        onOpenCadExport?.();
        setCmdMessage('Opening AutoCAD .DXF export dialog');
        return true;
      }
      if (cmd === 'U' || cmd === 'UNDO') {
        if (!handleCadUndo()) onUndo();
        return true;
      }
      if (cmd === 'RE' || cmd === 'REDO') {
        if (!handleCadRedo()) onRedo();
        return true;
      }

      // Modify commands operate on selected CAD entity or selected Takeoff item
      const parseNumPair = (s?: string): [number, number] => {
        if (!s) return [0.5, 0];
        const m = s.split(/[,\s]+/).map(Number).filter(Number.isFinite);
        return [m[0] ?? 0.5, m[1] ?? 0];
      };

      if (cmd === 'M' || cmd === 'MOVE') {
        const [dxM, dyM] = parseNumPair(arg);
        if (selectedCadEntityIndex !== null && cachedCadDrawing) {
          mutateSheetCadEntities((cad) => ({
            entities: cad.entities.map((e, idx) =>
              idx === selectedCadEntityIndex ? translateCadEntity(e, dxM * ppm, dyM * ppm) : e
            ),
          }));
          setCmdMessage(`Moved CAD entity by (${dxM}m, ${dyM}m)`);
          return true;
        }
        if (selectedItemId) {
          const item = items.find((i) => i.id === selectedItemId);
          if (item) {
            onCommitHistorySnapshot?.(items);
            onUpdateItemPoints(
              item.id,
              transformTakeoffPoints(item.points, { kind: 'move', dx: dxM * ppm, dy: dyM * ppm })
            );
            setCmdMessage(`Moved "${item.label}" by (${dxM}m, ${dyM}m)`);
            return true;
          }
        }
        setCmdMessage('MOVE: Select a CAD entity or item first');
        return false;
      }

      if (cmd === 'CO' || cmd === 'CP' || cmd === 'COPY') {
        if (selectedCadEntityIndex !== null && cachedCadDrawing) {
          const ent = cachedCadDrawing.entities[selectedCadEntityIndex];
          if (ent) {
            const copy = translateCadEntity(ent, 0.4 * ppm, 0.4 * ppm);
            mutateSheetCadEntities((cad) => ({ entities: [...cad.entities, copy] }));
            setSelectedCadEntityIndex(cachedCadDrawing.entities.length);
            setCmdMessage('Copied CAD entity (+0.4m, +0.4m)');
            return true;
          }
        }
        if (selectedItemId) {
          onDuplicateItem(selectedItemId);
          setCmdMessage('Duplicated selected item');
          return true;
        }
        setCmdMessage('COPY: Select a CAD entity or item first');
        return false;
      }

      if (cmd === 'RO' || cmd === 'ROTATE') {
        const deg = Number(arg) || 90;
        if (selectedCadEntityIndex !== null && selectedCadEntityMetrics) {
          mutateSheetCadEntities((cad) => ({
            entities: cad.entities.map((e, idx) =>
              idx === selectedCadEntityIndex
                ? rotateCadEntity(e, selectedCadEntityMetrics.center, deg)
                : e
            ),
          }));
          setCmdMessage(`Rotated CAD entity by ${deg}°`);
          return true;
        }
        if (selectedItemId) {
          const item = items.find((i) => i.id === selectedItemId);
          if (item && item.points.length > 0) {
            const cx = item.points.reduce((s, p) => s + p.x, 0) / item.points.length;
            const cy = item.points.reduce((s, p) => s + p.y, 0) / item.points.length;
            onCommitHistorySnapshot?.(items);
            onUpdateItemPoints(
              item.id,
              transformTakeoffPoints(item.points, { kind: 'rotate', pivot: { x: cx, y: cy }, angleDeg: deg })
            );
            setCmdMessage(`Rotated "${item.label}" by ${deg}°`);
            return true;
          }
        }
        setCmdMessage('ROTATE: Select a CAD entity or item first');
        return false;
      }

      if (cmd === 'SC' || cmd === 'SCALE') {
        const factor = Number(arg) || 1.5;
        if (selectedCadEntityIndex !== null && selectedCadEntityMetrics) {
          mutateSheetCadEntities((cad) => ({
            entities: cad.entities.map((e, idx) =>
              idx === selectedCadEntityIndex
                ? scaleCadEntity(e, selectedCadEntityMetrics.center, factor)
                : e
            ),
          }));
          setCmdMessage(`Scaled CAD entity ×${factor}`);
          return true;
        }
        if (selectedItemId) {
          const item = items.find((i) => i.id === selectedItemId);
          if (item && item.points.length > 0) {
            const cx = item.points.reduce((s, p) => s + p.x, 0) / item.points.length;
            const cy = item.points.reduce((s, p) => s + p.y, 0) / item.points.length;
            onCommitHistorySnapshot?.(items);
            onUpdateItemPoints(
              item.id,
              transformTakeoffPoints(item.points, { kind: 'scale', pivot: { x: cx, y: cy }, factor })
            );
            setCmdMessage(`Scaled "${item.label}" ×${factor}`);
            return true;
          }
        }
        setCmdMessage('SCALE: Select a CAD entity or item first');
        return false;
      }

      if (cmd === 'MI' || cmd === 'MIRROR') {
        const axis: 'horizontal' | 'vertical' =
          arg && arg.toLowerCase().startsWith('v') ? 'vertical' : 'horizontal';
        if (selectedCadEntityIndex !== null && selectedCadEntityMetrics) {
          mutateSheetCadEntities((cad) => ({
            entities: cad.entities.map((e, idx) =>
              idx === selectedCadEntityIndex
                ? mirrorCadEntity(e, selectedCadEntityMetrics.center, axis)
                : e
            ),
          }));
          setCmdMessage(`Mirrored CAD entity (${axis})`);
          return true;
        }
        if (selectedItemId) {
          const item = items.find((i) => i.id === selectedItemId);
          if (item && item.points.length > 0) {
            const cx = item.points.reduce((s, p) => s + p.x, 0) / item.points.length;
            const cy = item.points.reduce((s, p) => s + p.y, 0) / item.points.length;
            onCommitHistorySnapshot?.(items);
            onUpdateItemPoints(
              item.id,
              transformTakeoffPoints(item.points, { kind: 'mirror', pivot: { x: cx, y: cy }, axis })
            );
            setCmdMessage(`Mirrored "${item.label}" (${axis})`);
            return true;
          }
        }
        setCmdMessage('MIRROR: Select a CAD entity or item first');
        return false;
      }

      if (cmd === 'O' || cmd === 'OFFSET') {
        const distM = Number(arg) || 0.25;
        if (selectedCadEntityIndex !== null && cachedCadDrawing) {
          const ent = cachedCadDrawing.entities[selectedCadEntityIndex];
          const off = ent ? offsetCadEntity(ent, distM * ppm) : null;
          if (off) {
            mutateSheetCadEntities((cad) => ({ entities: [...cad.entities, off] }));
            setSelectedCadEntityIndex(cachedCadDrawing.entities.length);
            setCmdMessage(`Offset CAD entity by ${distM}m`);
            return true;
          }
        }
        setCmdMessage('OFFSET: Select a CAD polyline or circle first');
        return false;
      }

      if (cmd === 'X' || cmd === 'EXPLODE') {
        if (selectedCadEntityIndex !== null && cachedCadDrawing) {
          const ent = cachedCadDrawing.entities[selectedCadEntityIndex];
          if (ent && ent.kind === 'polyline' && ent.points.length > 2) {
            const parts = explodePolylineEntity(ent);
            mutateSheetCadEntities((cad) => ({
              entities: [
                ...cad.entities.slice(0, selectedCadEntityIndex),
                ...parts,
                ...cad.entities.slice(selectedCadEntityIndex + 1),
              ],
            }));
            setSelectedCadEntityIndex(null);
            setCmdMessage(`Exploded polyline into ${parts.length} line segments`);
            return true;
          }
        }
        setCmdMessage('EXPLODE: Select a multi-vertex CAD polyline first');
        return false;
      }

      if (cmd === 'E' || cmd === 'ERASE' || cmd === 'DEL' || cmd === 'DELETE') {
        if (selectedCadEntityIndex !== null) {
          mutateSheetCadEntities((cad) => ({
            entities: cad.entities.filter((_, idx) => idx !== selectedCadEntityIndex),
          }));
          setSelectedCadEntityIndex(null);
          setCmdMessage('Erased selected CAD entity');
          return true;
        }
        if (selectedItemId) {
          onDeleteItem(selectedItemId);
          setCmdMessage('Deleted selected item');
          return true;
        }
        setCmdMessage('ERASE: Select a CAD entity or item first');
        return false;
      }

      setCmdMessage(`Unknown command "${rawCmd}". Try L, PL, REC, C, A, T, M, RO, SC, MI, O, X, LA, SAVE, DXF`);
      return false;
    },
    [
      sheet,
      onChangeTool,
      onOpenCadFile,
      onNewBlankCad,
      onSaveToComputer,
      onSaveAsToComputer,
      onOpenCadExport,
      handleCadUndo,
      handleCadRedo,
      onUndo,
      onRedo,
      selectedCadEntityIndex,
      selectedCadEntityMetrics,
      cachedCadDrawing,
      mutateSheetCadEntities,
      selectedItemId,
      items,
      onCommitHistorySnapshot,
      onUpdateItemPoints,
      onDuplicateItem,
      onDeleteItem,
    ]
  );

  const cadSnap = useMemo(() => {
    if (!cachedCadDrawing) return null;
    const polylines: Array<{ points: Point[]; closed: boolean }> = [];
    const points: Point[] = [];
    for (const ent of cachedCadDrawing.entities) {
      if (ent.kind === 'polyline' && ent.points.length >= 2) {
        if (polylines.length < 12000) {
          polylines.push({ points: ent.points, closed: ent.closed });
        }
      } else if (ent.kind === 'circle') {
        points.push(ent.center);
      } else if (ent.kind === 'insert') {
        points.push(ent.center);
      }
    }
    return { polylines, points };
  }, [cachedCadDrawing]);

  const fitToScreen = useCallback(() => {
    if (!sheet || !viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    const pad = 44;
    const availW = Math.max(200, rect.width - pad * 2);
    const availH = Math.max(200, rect.height - pad * 2);
    const scale = Math.min(availW / sheet.width, availH / sheet.height, 2.5);
    const tx = (rect.width - sheet.width * scale) / 2;
    const ty = (rect.height - sheet.height * scale) / 2;
    setTransform({ scale, tx, ty });
  }, [sheet]);

  const zoomToItem = useCallback(
    (item: TakeoffItem) => {
      if (!viewportRef.current || item.points.length === 0) return;
      const rect = viewportRef.current.getBoundingClientRect();
      const xs = item.points.map((p) => p.x);
      const ys = item.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const spanW = Math.max(120, maxX - minX);
      const spanH = Math.max(120, maxY - minY);
      const scale = Math.min(rect.width * 0.48 / spanW, rect.height * 0.48 / spanH, 8);
      const center = polygonCentroid(item.points);
      setTransform({
        scale: Math.max(0.4, scale),
        tx: rect.width / 2 - center.x * Math.max(0.4, scale),
        ty: rect.height / 2 - center.y * Math.max(0.4, scale),
      });
    },
    []
  );

  // Restore persisted transform or fit on sheet switch
  useEffect(() => {
    if (sheet && persistedTransformsRef?.current[sheet.id]) {
      setTransform(persistedTransformsRef.current[sheet.id]);
      restoredSheetRef.current = sheet.id;
    } else {
      fitToScreen();
      if (sheet) restoredSheetRef.current = sheet.id;
    }
    setDraftPoints([]);
    setRectStart(null);
    setCircleCenter(null);
    setMeasureStart(null);
    setCalPts([]);
    setCalPromptDistPx(null);
    setDdeBuffer('');
    setGridDrawState(null);
    setGridExtendPreview(null);
  }, [sheet?.id, fitToScreen, persistedTransformsRef]);

  useEffect(() => {
    if (sheet && persistedTransformsRef && restoredSheetRef.current === sheet.id) {
      persistedTransformsRef.current[sheet.id] = transform;
    }
  }, [sheet?.id, transform, persistedTransformsRef]);

  // Center on item when requested from Quantities panel
  useEffect(() => {
    if (!focusRequest || !sheet || !viewportRef.current) return;
    const target = items.find((i) => i.id === focusRequest.itemId && i.sheetId === sheet.id);
    if (!target || target.points.length === 0) return;
    const center = polygonCentroid(target.points);
    const rect = viewportRef.current.getBoundingClientRect();
    setTransform((prev) => ({
      scale: Math.max(prev.scale, 0.85),
      tx: rect.width / 2 - center.x * Math.max(prev.scale, 0.85),
      ty: rect.height / 2 - center.y * Math.max(prev.scale, 0.85),
    }));
  }, [focusRequest, items, sheet]);

  // Reset tool-specific transient states when tool changes
  useEffect(() => {
    setDraftPoints([]);
    setRectStart(null);
    setCircleCenter(null);
    setMeasureStart(null);
    setCalPts([]);
    setCalPromptDistPx(null);
    setDdeBuffer('');
    setSnapTarget(null);
  }, [tool]);

  const toSheetCoords = useCallback(
    (clientX: number, clientY: number): Point | null => {
      if (!viewportRef.current) return null;
      const rect = viewportRef.current.getBoundingClientRect();
      const x = (clientX - rect.left - transform.tx) / transform.scale;
      const y = (clientY - rect.top - transform.ty) / transform.scale;
      return { x, y };
    },
    [transform]
  );

  const activePreset = useMemo(
    () => COMPONENT_PRESETS.find((p) => p.type === activeComponentType) || COMPONENT_PRESETS[0],
    [activeComponentType]
  );

  const matchingSections = useMemo(() => {
    if (!etabsLibrary) return [];
    const allowedKinds = componentTypeToMemberKinds(activeComponentType);
    if (allowedKinds.length === 0) return [];
    return etabsLibrary.sections.filter((s) => allowedKinds.includes(s.elementKind));
  }, [etabsLibrary, activeComponentType]);

  const activeSection = useMemo(() => {
    if (!etabsLibrary) return null;
    const byId = etabsLibrary.sections.find((s) => s.id === activeSectionId);
    if (byId && matchingSections.some((m) => m.id === byId.id)) return byId;
    return matchingSections[0] || null;
  }, [etabsLibrary, activeSectionId, matchingSections]);

  const activeSectionMaterial = useMemo(() => {
    if (!etabsLibrary || !activeSection) return undefined;
    return etabsLibrary.materials.find((m) => m.id === activeSection.materialId);
  }, [etabsLibrary, activeSection]);

  const effectiveDraftDims = useMemo<ItemDimensions>(() => {
    const sectionDims = activeSection
      ? buildItemDimensionsFromSection(activeSection, activeSectionMaterial)
      : {};
    return {
      ...activePreset.defaultDims,
      ...sectionDims,
      ...(draftDimsByType[activePreset.type] || {}),
    };
  }, [activePreset, activeSection, activeSectionMaterial, draftDimsByType]);

  const computedGrid = useMemo(() => {
    if (!sheet?.structuralGrid?.enabled) return null;
    return computeGridGeometry(sheet.structuralGrid, sheet.pixelsPerMeter);
  }, [sheet?.structuralGrid, sheet?.pixelsPerMeter]);

  const selectedItem = useMemo(
    () => (sheet ? items.find((i) => i.id === selectedItemId && i.sheetId === sheet.id) || null : null),
    [items, selectedItemId, sheet]
  );

  const resolveInteractivePoint = useCallback(
    (
      rawPt: Point,
      isShiftHeld: boolean,
      anchorPt: Point | null,
      excludeItemId?: string | null
    ): {
      point: Point;
      snap: { point: Point; kind: SnapKind | 'grid-intersection' | 'grid-line'; label?: string } | null;
    } => {
      const effectiveOrtho = orthoMode ? !isShiftHeld : isShiftHeld;
      let candidate = rawPt;
      if (effectiveOrtho && anchorPt) {
        candidate = snapOrthogonalPoint(anchorPt, rawPt);
      }

      const snapThreshold = 13 / transform.scale;

      // Priority 1: ETABS Structural Grid intersection
      const gridSnap =
        computedGrid && computedGrid.config.snapToGrid
          ? findGridSnapTarget(candidate, computedGrid, snapThreshold)
          : null;

      if (gridSnap && gridSnap.kind === 'grid-intersection') {
        return { point: gridSnap.point, snap: gridSnap };
      }

      // Priority 2: CAD Object Snap (Endpoint / Midpoint / Edge / Close)
      if (osnapEnabled) {
        const snap = findSnapTarget(
          candidate,
          sheetItems,
          tool === 'polygon' ? draftPoints : [],
          snapThreshold,
          excludeItemId,
          cadSnap
        );
        if (snap) {
          return { point: snap.point, snap };
        }
      }

      // Priority 3: ETABS Structural Grid line
      if (gridSnap && gridSnap.kind === 'grid-line') {
        return { point: gridSnap.point, snap: gridSnap };
      }

      return { point: candidate, snap: null };
    },
    [transform.scale, sheetItems, tool, draftPoints, orthoMode, osnapEnabled, computedGrid, cadSnap]
  );

  const createTakeoffPolygon = useCallback(
    (points: Point[], customLabel?: string) => {
      if (!sheet || !activeCls || points.length < 3) return;
      const existingCount = items.filter(
        (i) => i.sheetId === sheet.id && i.classificationId === activeCls.id
      ).length;
      const markPrefix = activeSection?.markPrefix || activePreset.defaultMarkPrefix;
      const mark = `${markPrefix}${existingCount + 1}`;
      const dimsToUse: ItemDimensions = { ...effectiveDraftDims };
      if (
        (activePreset.type === 'door' || activePreset.type === 'window') &&
        sheet.pixelsPerMeter &&
        !draftDimsByType[activePreset.type]?.openingWidthM &&
        !draftDimsByType[activePreset.type]?.widthMm
      ) {
        delete dimsToUse.openingWidthM;
        delete dimsToUse.widthMm;
      }
      const secSuffix = activeSection ? `${activeSection.name}` : activePreset.label;
      const newId = onAddItem({
        sheetId: sheet.id,
        classificationId: activeCls.id,
        componentType: activePreset.type,
        boqDivision: activePreset.boqDivision,
        memberMark: mark,
        reinforcementSummary: activeSection?.rebarSummary,
        label: customLabel ? `${customLabel} (${mark})` : `${secSuffix} ${mark}`,
        geometryType: 'polygon',
        points,
        dimensions: dimsToUse,
        source: 'traced',
      });
      onSelectItem(newId);
    },
    [sheet, activeCls, activePreset, activeSection, effectiveDraftDims, draftDimsByType, items, onAddItem, onSelectItem]
  );

  const finishDraftShape = useCallback((overridePoints?: Point[]) => {
    if (!sheet || !activeCls) return;
    const rawPts = overridePoints ?? draftPoints;
    const deduped = rawPts.filter((pt, idx, arr) => {
      if (idx === 0) return true;
      return distanceBetween(pt, arr[idx - 1]) > 3;
    });

    if (tool === 'polygon' && deduped.length >= 3) {
      createTakeoffPolygon(deduped);
    } else if (tool === 'linear' && deduped.length >= 2) {
      const existingCount = items.filter(
        (i) => i.sheetId === sheet.id && i.classificationId === activeCls.id
      ).length;
      const markPrefix = activeSection?.markPrefix || activePreset.defaultMarkPrefix;
      const mark = `${markPrefix}${existingCount + 1}`;
      const dimsToUse: ItemDimensions = { ...effectiveDraftDims };
      if (
        (activePreset.type === 'door' || activePreset.type === 'window') &&
        sheet.pixelsPerMeter &&
        !draftDimsByType[activePreset.type]?.openingWidthM &&
        !draftDimsByType[activePreset.type]?.widthMm
      ) {
        delete dimsToUse.openingWidthM;
        delete dimsToUse.widthMm;
      }
      const secSuffix = activeSection ? `${activeSection.name}` : activePreset.label;
      const newId = onAddItem({
        sheetId: sheet.id,
        classificationId: activeCls.id,
        componentType: activePreset.type,
        boqDivision: activePreset.boqDivision,
        memberMark: mark,
        reinforcementSummary: activeSection?.rebarSummary,
        label: `${secSuffix} ${mark}`,
        geometryType: 'linear',
        points: deduped,
        dimensions: dimsToUse,
        source: 'traced',
      });
      onSelectItem(newId);
    }
    setDraftPoints([]);
    setSnapTarget(null);
    setDdeBuffer('');
  }, [
    sheet,
    activeCls,
    activePreset,
    activeSection,
    effectiveDraftDims,
    draftDimsByType,
    tool,
    draftPoints,
    items,
    onAddItem,
    onSelectItem,
    createTakeoffPolygon,
  ]);

  // Keyboard shortcuts (CAD hotkeys, Undo/Redo, F3 OSNAP, F7 GRID, F8 ORTHO, Direct Distance Entry)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftPressed(true);
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // CAD Function keys
      if (e.key === 'F3') {
        e.preventDefault();
        setOsnapEnabled((v) => !v);
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        setShowGrid((v) => !v);
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        setOrthoMode((v) => !v);
        return;
      }

      // Duplicate (Undo/Redo Ctrl+Z / Ctrl+Y are handled globally in App.tsx)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedItemId) {
        e.preventDefault();
        onDuplicateItem(selectedItemId);
        return;
      }

      // Direct Distance Entry numeric typing while drafting with an anchor
      const activeAnchor =
        (tool === 'polygon' || tool === 'linear') && draftPoints.length > 0
          ? draftPoints[draftPoints.length - 1]
          : tool === 'measure' && measureStart
          ? measureStart
          : tool === 'calibrate' && calPts.length === 1
          ? calPts[0]
          : null;

      if (activeAnchor && !e.ctrlKey && !e.metaKey && /^[0-9.]$/.test(e.key)) {
        if (e.key === '.' && ddeBuffer.includes('.')) return;
        e.preventDefault();
        setDdeBuffer((prev) => (prev.length < 10 ? prev + e.key : prev));
        return;
      }

      if (activeAnchor && ddeBuffer.length > 0 && e.key === 'Backspace') {
        e.preventDefault();
        setDdeBuffer((prev) => prev.slice(0, -1));
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Escape') {
        setGridContextMenu(null);
        setSelectedGridAxis(null);
        setGridDrawState(null);
        setGridExtendPreview(null);
        setEditingCcTarget(null);
        setCountMarqueeStart(null);
        setHoveredGridSpan(null);
        setHoveredGridBay(null);
        setDraftPoints([]);
        setRectStart(null);
        setCircleCenter(null);
        setCadLineStart(null);
        setCadArcPts([]);
        setCadTextPrompt(null);
        setSelectedCadEntityIndex(null);
        setMeasureStart(null);
        setSnapTarget(null);
        setCalPts([]);
        setCalPromptDistPx(null);
        setDdeBuffer('');
        if (tool !== 'select') onChangeTool('select');
      } else if (e.key === 'Enter') {
        if (gridDrawState?.step === 'extend-grid') {
          setGridDrawState(null);
          setGridExtendPreview(null);
          return;
        }
        if (activeAnchor && ddeBuffer.length > 0 && cursorSheetPt && sheet) {
          const valMeters = parseFloat(ddeBuffer);
          if (Number.isFinite(valMeters) && valMeters > 0) {
            const ppm = sheet.pixelsPerMeter || 50;
            const distPx = valMeters * ppm;
            const effectiveOrtho = orthoMode ? !shiftPressed : shiftPressed;
            const nextPt = projectPointByDistance(activeAnchor, cursorSheetPt, distPx, effectiveOrtho);
            setDdeBuffer('');
            if (tool === 'polygon' || tool === 'linear') {
              setDraftPoints((prev) => [...prev, nextPt]);
            } else if (tool === 'measure') {
              setMeasureLines((prev) => ({
                ...prev,
                [sheet.id]: [
                  ...(prev[sheet.id] || []),
                  { id: `msr-${Date.now()}`, p1: activeAnchor, p2: nextPt },
                ],
              }));
              setMeasureStart(null);
            }
            return;
          }
        }
        if (tool === 'polygon' || tool === 'linear') {
          finishDraftShape();
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItemId) {
        onDeleteItem(selectedItemId);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedCadEntityIndex !== null
      ) {
        e.preventDefault();
        mutateSheetCadEntities((cad) => ({
          entities: cad.entities.filter((_, idx) => idx !== selectedCadEntityIndex),
        }));
        setSelectedCadEntityIndex(null);
        setCmdMessage('Erased selected CAD entity');
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedGridAxis &&
        sheet?.structuralGrid
      ) {
        const axes = sheet.structuralGrid[selectedGridAxis.axisType];
        if (axes.length > 1) {
          e.preventDefault();
          const nextGrid = removeGridAxis(
            sheet.structuralGrid,
            selectedGridAxis.axisType,
            selectedGridAxis.index,
            sheet.pixelsPerMeter
          );
          onUpdateSheetGrid(sheet.id, nextGrid, true);
          setSelectedGridAxis(null);
          setGridContextMenu(null);
        }
      } else if (!e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'v') onChangeTool('select');
        else if (lower === 'h') onChangeTool('pan');
        else if (lower === 'p') onChangeTool('polygon');
        else if (lower === 'r') onChangeTool('rectangle');
        else if (lower === 'o') onChangeTool('circle');
        else if (lower === 'l') onChangeTool('linear');
        else if (lower === 'q') onChangeTool('quick-beam');
        else if (lower === 'b') onChangeTool('quick-area');
        else if (lower === 'm') onChangeTool('count');
        else if (lower === 'd') onChangeTool('measure');
        else if (lower === 'c') onChangeTool('calibrate');
        else if (lower === 'g' && sheet) {
          if (e.shiftKey) {
            const current = sheet.structuralGrid || createDefaultStructuralGrid(sheet);
            onUpdateSheetGrid(sheet.id, { ...current, enabled: !current.enabled });
          } else {
            setShowGridSetupModal(true);
          }
        }
        else if (e.key === '[') onToggleLeftSidebar();
        else if (e.key === ']') onToggleRightPanel();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    tool,
    gridDrawState,
    selectedItemId,
    onDeleteItem,
    onDuplicateItem,
    onUndo,
    onRedo,
    onChangeTool,
    finishDraftShape,
    draftPoints,
    measureStart,
    calPts,
    ddeBuffer,
    cursorSheetPt,
    sheet,
    orthoMode,
    shiftPressed,
    selectedGridAxis,
    onUpdateSheetGrid,
    onToggleLeftSidebar,
    onToggleRightPanel,
  ]);

  // Clear or re-sync selected grid axis & CAD entity selection when sheet changes
  useEffect(() => {
    setGridContextMenu(null);
    setMemberContextMenu(null);
    setSelectedGridAxis(null);
    setSelectedCadEntityIndex(null);
    setCadLineStart(null);
    setCadArcPts([]);
  }, [sheet?.id]);

  useEffect(() => {
    if (!selectedGridAxis || !sheet?.structuralGrid) return;
    const axes = sheet.structuralGrid[selectedGridAxis.axisType];
    const foundIdx = axes.findIndex((a) => a.id === selectedGridAxis.id);
    if (foundIdx === -1) {
      setSelectedGridAxis(null);
    } else if (
      foundIdx !== selectedGridAxis.index ||
      axes[foundIdx].label !== selectedGridAxis.label
    ) {
      setSelectedGridAxis({
        axisType: selectedGridAxis.axisType,
        index: foundIdx,
        id: axes[foundIdx].id,
        label: axes[foundIdx].label,
      });
    }
  }, [sheet?.structuralGrid, selectedGridAxis]);

  useEffect(() => {
    if (!gridContextMenu && !memberContextMenu && !openCanvasMenu) return;
    const onGlobalPointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (gridContextMenu && !(target && target.closest('.grid-context-menu'))) {
        setGridContextMenu(null);
      }
      if (memberContextMenu && !(target && target.closest('.member-context-menu'))) {
        setMemberContextMenu(null);
      }
      if (openCanvasMenu) {
        const inCanvasMenus = canvasMenusRef.current?.contains(ev.target as Node);
        const inQuickDraft = quickDraftMenuRef.current?.contains(ev.target as Node);
        if (!inCanvasMenus && !inQuickDraft) {
          setOpenCanvasMenu(null);
        }
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenCanvasMenu(null);
        setGridContextMenu(null);
        setMemberContextMenu(null);
      }
    };
    window.addEventListener('mousedown', onGlobalPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onGlobalPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [gridContextMenu, memberContextMenu, openCanvasMenu]);

  const startXYGridDrawFlow = useCallback(
    (templateGrid?: StructuralGridConfig | null) => {
      setShowGridSetupModal(false);
      setCountMarqueeStart(null);
      setDraftPoints([]);
      setRectStart(null);
      setCircleCenter(null);
      setGridExtendPreview(null);
      setGridDrawState({ step: 'pick-origin', templateGrid: templateGrid || null });
    },
    []
  );

  const handleWheel = (e: React.WheelEvent) => {
    if (!viewportRef.current || !sheet) return;
    e.preventDefault();
    const rect = viewportRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const zoomFactor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextScale = Math.min(64, Math.max(0.05, transform.scale * zoomFactor));
    const ratio = nextScale / transform.scale;
    setTransform({
      scale: nextScale,
      tx: mouseX - (mouseX - transform.tx) * ratio,
      ty: mouseY - (mouseY - transform.ty) * ratio,
    });
  };

  const zoomBy = (factor: number) => {
    if (!viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const nextScale = Math.min(64, Math.max(0.05, transform.scale * factor));
    const ratio = nextScale / transform.scale;
    setTransform({
      scale: nextScale,
      tx: cx - (cx - transform.tx) * ratio,
      ty: cy - (cy - transform.ty) * ratio,
    });
  };

  const handlePointerDown = (e: React.MouseEvent) => {
    if (!sheet) return;
    if (gridContextMenu && e.button !== 2) {
      setGridContextMenu(null);
    }
    if (memberContextMenu && e.button !== 2) {
      setMemberContextMenu(null);
    }

    // Middle click, Pan tool, or Spacebar triggers pan
    if (e.button === 1 || tool === 'pan' || spacePressed) {
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        tx: transform.tx,
        ty: transform.ty,
      };
      return;
    }

    if (e.button !== 0) return;
    const pt = toSheetCoords(e.clientX, e.clientY);
    if (!pt) return;

    // ETABS Assign First Grid (XY Direction) -> Draw Grid Interactive Flow
    if (gridDrawState) {
      if (gridDrawState.step === 'pick-origin') {
        const { point: snappedOrigin } = resolveInteractivePoint(pt, false, null);
        setGridDrawState({
          step: 'pick-x',
          origin: snappedOrigin,
          templateGrid: gridDrawState.templateGrid,
        });
        return;
      }

      if (gridDrawState.step === 'pick-x') {
        const { point: snappedX } = resolveInteractivePoint(pt, e.shiftKey, gridDrawState.origin);
        const frame = resolveFirstGridXYFrame(
          gridDrawState.origin,
          snappedX,
          null,
          sheet.pixelsPerMeter
        );
        if (!frame) return;
        setGridDrawState({
          step: 'pick-y',
          origin: gridDrawState.origin,
          xTarget: snappedX,
          xDir: frame.xDir,
          rotationDeg: frame.rotationDeg,
          firstXSpacingM: frame.xSpacingM,
          templateGrid: gridDrawState.templateGrid,
        });
        return;
      }

      if (gridDrawState.step === 'pick-y') {
        const { point: snappedY } = resolveInteractivePoint(pt, false, null);
        const frame = resolveFirstGridXYFrame(
          gridDrawState.origin,
          gridDrawState.xTarget,
          snappedY,
          sheet.pixelsPerMeter
        );
        if (!frame) return;

        if (gridDrawState.templateGrid) {
          onUpdateSheetGrid(sheet.id, {
            ...gridDrawState.templateGrid,
            enabled: true,
            originX: Math.round(frame.origin.x),
            originY: Math.round(frame.origin.y),
            rotationDeg: frame.rotationDeg,
            yInvert: frame.yInvert,
          });
          setGridDrawState(null);
          return;
        }

        const stamp = Date.now();
        const initialGrid: StructuralGridConfig = {
          enabled: true,
          showCcDimensions: true,
          snapToGrid: true,
          originX: Math.round(frame.origin.x),
          originY: Math.round(frame.origin.y),
          rotationDeg: frame.rotationDeg,
          yInvert: frame.yInvert,
          xAxes: [
            { id: `gx-0-${stamp}`, label: 'A', spacingFromPrevM: 0 },
            { id: `gx-1-${stamp}`, label: 'B', spacingFromPrevM: frame.xSpacingM },
          ],
          yAxes: [
            { id: `gy-0-${stamp}`, label: '1', spacingFromPrevM: 0 },
            { id: `gy-1-${stamp}`, label: '2', spacingFromPrevM: frame.ySpacingM },
          ],
        };
        onUpdateSheetGrid(sheet.id, initialGrid);
        setGridFillXCount(4);
        setGridFillYCount(4);
        setGridDrawState({
          step: 'extend-grid',
          firstXSpacingM: frame.xSpacingM,
          firstYSpacingM: frame.ySpacingM,
        });
        return;
      }

      if (gridDrawState.step === 'extend-grid' && computedGrid && sheet.structuralGrid) {
        const { point: snappedPt } = resolveInteractivePoint(pt, e.shiftKey, null);
        const candidate = computeGridExtensionCandidate(snappedPt, computedGrid);
        if (!candidate) return;
        const nextAxis = {
          id: `${candidate.axisType}-${Date.now()}`,
          label: candidate.nextLabel,
          spacingFromPrevM: candidate.spacingM,
        };
        const currentCfg = sheet.structuralGrid;
        onUpdateSheetGrid(sheet.id, {
          ...currentCfg,
          [candidate.axisType]: [...currentCfg[candidate.axisType], nextAxis],
        });
        setGridExtendPreview(null);
        setGridDrawState((prev) =>
          prev && prev.step === 'extend-grid'
            ? { ...prev, lastAddedAxis: candidate.axisType }
            : prev
        );
        return;
      }
    }

    if (tool === 'calibrate') {
      const anchor = calPts.length === 1 ? calPts[0] : null;
      const { point: resolved } = resolveInteractivePoint(pt, e.shiftKey, anchor);
      if (calPts.length === 0 || calPts.length === 2) {
        setCalPts([resolved]);
        setCalPromptDistPx(null);
      } else if (calPts.length === 1) {
        const distPx = distanceBetween(calPts[0], resolved);
        if (distPx > 4) {
          setCalPts([calPts[0], resolved]);
          setCalPromptDistPx(distPx);
        }
      }
      return;
    }

    if (tool === 'measure') {
      const { point: resolved } = resolveInteractivePoint(pt, e.shiftKey, measureStart);
      if (!measureStart) {
        setMeasureStart(resolved);
      } else {
        if (distanceBetween(measureStart, resolved) > 3) {
          setMeasureLines((prev) => ({
            ...prev,
            [sheet.id]: [
              ...(prev[sheet.id] || []),
              { id: `msr-${Date.now()}`, p1: measureStart, p2: resolved },
            ],
          }));
        }
        setMeasureStart(null);
        setDdeBuffer('');
      }
      return;
    }

    // ETABS 1-Click Quick Draw Beam / HCB Wall along highlighted Grid Span
    if (tool === 'quick-beam') {
      if (!activeCls) return;
      if (!computedGrid) {
        setShowGridSetupModal(true);
        return;
      }
      const span = findNearestGridSpan(pt, computedGrid, 28 / transform.scale);
      if (!span) return;
      const targetPreset =
        isBeamComponentType(activePreset.type) ||
        activePreset.type === 'hcb-wall' ||
        activePreset.type === 'truss'
          ? activePreset
          : COMPONENT_PRESETS.find((p) => p.type === 'grade-beam') || activePreset;
      const secForSpan =
        activeSection && memberKindToComponentType(activeSection.elementKind) === targetPreset.type
          ? activeSection
          : null;
      const secMatForSpan = secForSpan
        ? etabsLibrary?.materials.find((m) => m.id === secForSpan.materialId)
        : undefined;
      const targetDims = {
        ...targetPreset.defaultDims,
        ...(secForSpan ? buildItemDimensionsFromSection(secForSpan, secMatForSpan) : {}),
        ...(draftDimsByType[targetPreset.type] || {}),
      };
      const existingCount = items.filter(
        (i) => i.sheetId === sheet.id && i.classificationId === targetPreset.classificationId
      ).length;
      const markPrefix = secForSpan?.markPrefix || targetPreset.defaultMarkPrefix;
      const mark = `${markPrefix}${existingCount + 1}`;
      const newId = onAddItem({
        sheetId: sheet.id,
        classificationId: targetPreset.classificationId,
        componentType: targetPreset.type,
        boqDivision: targetPreset.boqDivision,
        memberMark: mark,
        reinforcementSummary: secForSpan?.rebarSummary,
        label: `${secForSpan ? secForSpan.name : targetPreset.label} ${mark} (${span.axisLabel}: ${span.fromLabel}–${span.toLabel})`,
        geometryType: 'linear',
        points: [span.p1, span.p2],
        dimensions: targetDims,
        source: 'traced',
      });
      onSelectItem(newId);
      return;
    }

    // ETABS 1-Click Quick Draw Slab / Floor Area inside Grid Bay
    if (tool === 'quick-area') {
      if (!activeCls) return;
      if (!computedGrid) {
        setShowGridSetupModal(true);
        return;
      }
      const bay = findGridBayAtPoint(pt, computedGrid);
      if (!bay) return;
      const targetPreset =
        activePreset.type === 'slab' ||
        activePreset.type === 'room-finish' ||
        activePreset.type === 'roofing'
          ? activePreset
          : COMPONENT_PRESETS.find((p) => p.type === 'slab') || activePreset;
      const secForBay =
        activeSection && memberKindToComponentType(activeSection.elementKind) === targetPreset.type
          ? activeSection
          : null;
      const secMatForBay = secForBay
        ? etabsLibrary?.materials.find((m) => m.id === secForBay.materialId)
        : undefined;
      const targetDims = {
        ...targetPreset.defaultDims,
        ...(secForBay ? buildItemDimensionsFromSection(secForBay, secMatForBay) : {}),
        ...(draftDimsByType[targetPreset.type] || {}),
      };
      const existingCount = items.filter(
        (i) => i.sheetId === sheet.id && i.classificationId === targetPreset.classificationId
      ).length;
      const markPrefix = secForBay?.markPrefix || targetPreset.defaultMarkPrefix;
      const mark = `${markPrefix}${existingCount + 1}`;
      const newId = onAddItem({
        sheetId: sheet.id,
        classificationId: targetPreset.classificationId,
        componentType: targetPreset.type,
        boqDivision: targetPreset.boqDivision,
        memberMark: mark,
        reinforcementSummary: secForBay?.rebarSummary,
        label: `${secForBay ? secForBay.name : targetPreset.label} ${mark} (${bay.label})`,
        geometryType: 'polygon',
        points: bay.corners,
        dimensions: targetDims,
        source: 'traced',
      });
      onSelectItem(newId);
      return;
    }

    if (tool === 'rectangle') {
      const { point: resolved } = resolveInteractivePoint(pt, false, null);
      if (!rectStart) {
        setRectStart(resolved);
      } else {
        if (
          Math.abs(resolved.x - rectStart.x) > 4 &&
          Math.abs(resolved.y - rectStart.y) > 4
        ) {
          createTakeoffPolygon(createRectanglePolygonPoints(rectStart, resolved));
        }
        setRectStart(null);
      }
      return;
    }

    if (tool === 'circle') {
      const { point: resolved } = resolveInteractivePoint(pt, false, null);
      if (!circleCenter) {
        setCircleCenter(resolved);
      } else {
        const radius = distanceBetween(circleCenter, resolved);
        if (radius > 4) {
          createTakeoffPolygon(createCirclePolygonPoints(circleCenter, radius, 24));
        }
        setCircleCenter(null);
      }
      return;
    }

    if (tool === 'polygon') {
      if (e.detail >= 2) return;
      const anchor = draftPoints.length > 0 ? draftPoints[draftPoints.length - 1] : null;
      const { point: resolved, snap } = resolveInteractivePoint(pt, e.shiftKey, anchor);
      if (snap?.kind === 'start' && draftPoints.length >= 3) {
        finishDraftShape();
        return;
      }
      setDraftPoints((prev) => [...prev, resolved]);
      setDdeBuffer('');
      return;
    }

    if (tool === 'linear') {
      if (e.detail >= 2) return;
      const anchor = draftPoints.length > 0 ? draftPoints[draftPoints.length - 1] : null;
      const { point: resolved } = resolveInteractivePoint(pt, e.shiftKey, anchor);
      // 2-click opening placement for doors and windows: start jamb -> end jamb immediately finishes
      if (
        (activeComponentType === 'door' || activeComponentType === 'window') &&
        draftPoints.length === 1
      ) {
        if (distanceBetween(draftPoints[0], resolved) > 3) {
          finishDraftShape([draftPoints[0], resolved]);
          setCmdMessage(
            activeComponentType === 'door'
              ? 'Door placed on plan (synced to exact 3D position)'
              : 'Window placed on plan (synced to exact 3D position & sill elevation)'
          );
        }
        return;
      }
      setDraftPoints((prev) => [...prev, resolved]);
      setDdeBuffer('');
      if (
        (activeComponentType === 'door' || activeComponentType === 'window') &&
        draftPoints.length === 0
      ) {
        setCmdMessage(
          `Click second jamb point to finish ${activeComponentType === 'door' ? 'door' : 'window'} opening line (Shift for horizontal/vertical lock)`
        );
      }
      return;
    }

    if (tool === 'cad-line') {
      const { point: resolved } = resolveInteractivePoint(pt, e.shiftKey, cadLineStart);
      if (!cadLineStart) {
        setCadLineStart(resolved);
        setCmdMessage('LINE: Click next endpoint (Esc to finish chain)');
      } else if (distanceBetween(cadLineStart, resolved) > 2) {
        const col = layerColorOverrides[activeCadLayer] || cachedCadDrawing?.layerColors[activeCadLayer] || '#0F172A';
        mutateSheetCadEntities((cad) => ({
          entities: [
            ...cad.entities,
            {
              kind: 'polyline',
              layer: activeCadLayer,
              color: col,
              dashed: false,
              closed: false,
              points: [cadLineStart, resolved],
            },
          ],
          layerColors: { ...cad.layerColors, [activeCadLayer]: col },
        }));
        setCadLineStart(resolved);
        setCmdMessage(`LINE added on layer ${activeCadLayer}`);
      }
      return;
    }

    if (tool === 'cad-arc') {
      const anchor = cadArcPts.length > 0 ? cadArcPts[cadArcPts.length - 1] : null;
      const { point: resolved } = resolveInteractivePoint(pt, e.shiftKey, anchor);
      if (cadArcPts.length < 2) {
        setCadArcPts((prev) => [...prev, resolved]);
        setCmdMessage(cadArcPts.length === 0 ? 'ARC: Click mid point on curve' : 'ARC: Click arc end point');
      } else {
        const sampled = sampleThreePointArc(cadArcPts[0], cadArcPts[1], resolved, 28);
        const col = layerColorOverrides[activeCadLayer] || cachedCadDrawing?.layerColors[activeCadLayer] || '#0F172A';
        mutateSheetCadEntities((cad) => ({
          entities: [
            ...cad.entities,
            {
              kind: 'polyline',
              layer: activeCadLayer,
              color: col,
              dashed: false,
              closed: false,
              points: sampled,
            },
          ],
          layerColors: { ...cad.layerColors, [activeCadLayer]: col },
        }));
        setCadArcPts([]);
        setCmdMessage(`ARC added on layer ${activeCadLayer}`);
      }
      return;
    }

    if (tool === 'cad-text') {
      const { point: resolved } = resolveInteractivePoint(pt, false, null);
      setCadTextPrompt({ pt: resolved, text: 'Note / Label', heightM: '0.35' });
      return;
    }

    if (tool === 'count') {
      if (!activeCls) return;
      // Support ETABS drag-window batch column/footing placement across grid intersections
      if (computedGrid && (activePreset.type === 'column' || activePreset.type === 'footing')) {
        setCountMarqueeStart(pt);
        return;
      }
      const { point: resolved, snap } = resolveInteractivePoint(pt, false, null);
      const existingCount = items.filter(
        (i) => i.sheetId === sheet.id && i.classificationId === activeCls.id
      ).length;
      const mark = `${activePreset.defaultMarkPrefix}${existingCount + 1}`;
      const gridSuffix = snap?.label && snap.label.startsWith('GRID ') ? ` @ ${snap.label.replace('GRID ', '')}` : '';
      const newId = onAddItem({
        sheetId: sheet.id,
        classificationId: activeCls.id,
        componentType: activePreset.type,
        boqDivision: activePreset.boqDivision,
        memberMark: mark,
        label: `${activePreset.label} ${mark}${gridSuffix}`,
        geometryType: 'count',
        points: [resolved],
        dimensions: { ...effectiveDraftDims },
        source: 'manual',
      });
      onSelectItem(newId);
      return;
    }

    if (tool === 'select') {
      const hitRadius = 10 / transform.scale;
      const bubbleRadius = 15 / transform.scale;

      // 0. Grid axis bubbles sit outside the plan — always allow grabbing/selecting them directly
      if (computedGrid) {
        const bubbleHit = hitTestGridAxis(pt, computedGrid, hitRadius, bubbleRadius, true);
        if (bubbleHit) {
          const hitAxis = computedGrid[bubbleHit.axisType][bubbleHit.index];
          onSelectItem(null);
          if (hitAxis) {
            setSelectedGridAxis({
              axisType: bubbleHit.axisType,
              index: bubbleHit.index,
              id: hitAxis.id,
              label: hitAxis.label,
            });
          }
          dragActionRef.current = {
            type: 'grid-axis',
            axisType: bubbleHit.axisType,
            axisIndex: bubbleHit.index,
            label: bubbleHit.label,
            moveWholeGrid: e.altKey,
            snapshotSheetId: sheet.id,
            snapshotGrid: sheet.structuralGrid ? structuredClone(sheet.structuralGrid) : undefined,
            moved: false,
          };
          setDraggingGridAxis({
            axisType: bubbleHit.axisType,
            index: bubbleHit.index,
            label: bubbleHit.label,
            moveWholeGrid: e.altKey,
          });
          return;
        }
      }

      // 1. Check if clicking a vertex handle or edge midpoint handle of the currently selected item
      if (selectedItemId) {
        const sel = sheetItems.find((i) => i.id === selectedItemId);
        if (sel) {
          for (let idx = 0; idx < sel.points.length; idx++) {
            if (distanceBetween(pt, sel.points[idx]) <= hitRadius) {
              if (e.shiftKey) {
                const minPts = sel.geometryType === 'polygon' ? 3 : 2;
                if (sel.points.length > minPts) {
                  onCommitHistorySnapshot?.(items);
                  const nextPts = sel.points.filter((_, i) => i !== idx);
                  onUpdateItemPoints(sel.id, nextPts);
                }
                return;
              }
              dragActionRef.current = {
                type: 'vertex',
                itemId: sel.id,
                vertexIdx: idx,
                snapshotItems: items,
              };
              return;
            }
          }

          // Check edge midpoint handles to insert a new vertex
          if (sel.geometryType === 'polygon' || sel.geometryType === 'linear') {
            const edgeCount =
              sel.geometryType === 'polygon' ? sel.points.length : sel.points.length - 1;
            for (let idx = 0; idx < edgeCount; idx++) {
              const a = sel.points[idx];
              const b = sel.points[(idx + 1) % sel.points.length];
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
              if (distanceBetween(pt, mid) <= hitRadius) {
                const snapshot = items;
                const insertIdx = idx + 1;
                const nextPts = [
                  ...sel.points.slice(0, insertIdx),
                  mid,
                  ...sel.points.slice(insertIdx),
                ];
                onCommitHistorySnapshot?.(snapshot);
                onUpdateItemPoints(sel.id, nextPts);
                dragActionRef.current = {
                  type: 'vertex',
                  itemId: sel.id,
                  vertexIdx: insertIdx,
                  snapshotItems: snapshot,
                };
                return;
              }
            }
          }
        }
      }

      // 2. Hit test items (top-most first -> doors/windows/columns before walls/beams/slabs)
      const hitRank = (it: TakeoffItem): number => {
        const t = it.componentType;
        if (t === 'door' || t === 'window') return 4;
        if (t === 'plumbing' || t === 'electrical') return 5;
        if (t === 'column') return 3;
        if (t === 'hcb-wall' || t === 'shear-wall' || t === 'lift-core' || t === 'stair') return 2;
        if (t === 'beam' || t === 'grade-beam' || t === 'intermediate-beam' || t === 'truss') return 1;
        return 0;
      };
      const hitOrdered = [...sheetItems].sort((a, b) => hitRank(a) - hitRank(b));
      for (let i = hitOrdered.length - 1; i >= 0; i--) {
        const item = hitOrdered[i];
        let hit = false;
        if (item.geometryType === 'count') {
          if (item.points[0] && distanceBetween(pt, item.points[0]) <= 16 / transform.scale) {
            hit = true;
          } else if (item.box) {
            const [x1, y1, x2, y2] = item.box;
            if (pt.x >= x1 && pt.x <= x2 && pt.y >= y1 && pt.y <= y2) hit = true;
          }
        } else if (item.geometryType === 'polygon') {
          hit = isPointInPolygon(pt, item.points);
        } else if (item.geometryType === 'linear') {
          hit = isPointNearPolyline(pt, item.points, hitRadius);
        }

        if (hit) {
          setSelectedGridAxis(null);
          onSelectItem(item.id);
          dragActionRef.current = {
            type: 'move-item',
            itemId: item.id,
            startPt: pt,
            initialPoints: item.points.map((p) => ({ ...p })),
            snapshotItems: items,
            moved: false,
          };
          return;
        }
      }

      // 3. Check if clicking any structural grid line to select or drag it to a new location
      if (computedGrid) {
        const axisHit = hitTestGridAxis(pt, computedGrid, 8 / transform.scale, bubbleRadius, false);
        if (axisHit) {
          const hitAxis = computedGrid[axisHit.axisType][axisHit.index];
          onSelectItem(null);
          if (hitAxis) {
            setSelectedGridAxis({
              axisType: axisHit.axisType,
              index: axisHit.index,
              id: hitAxis.id,
              label: hitAxis.label,
            });
          }
          dragActionRef.current = {
            type: 'grid-axis',
            axisType: axisHit.axisType,
            axisIndex: axisHit.index,
            label: axisHit.label,
            moveWholeGrid: e.altKey,
            snapshotSheetId: sheet.id,
            snapshotGrid: sheet.structuralGrid ? structuredClone(sheet.structuralGrid) : undefined,
            moved: false,
          };
          setDraggingGridAxis({
            axisType: axisHit.axisType,
            index: axisHit.index,
            label: axisHit.label,
            moveWholeGrid: e.altKey,
          });
          return;
        }
      }

      // 4. Hit-test imported/drafted CAD vector entities for direct CAD editing
      if (cachedCadDrawing && cachedCadDrawing.entities.length > 0) {
        const cadHit = hitTestCadEntity(
          cachedCadDrawing,
          pt,
          9 / transform.scale,
          hiddenLayersSet,
          lockedLayersSet
        );
        if (cadHit !== null) {
          setSelectedGridAxis(null);
          onSelectItem(null);
          setSelectedCadEntityIndex(cadHit);
          const ent = cachedCadDrawing.entities[cadHit];
          setCmdMessage(`Selected CAD ${ent.kind} on layer "${ent.layer}"`);
          return;
        }
      }

      setSelectedGridAxis(null);
      setSelectedCadEntityIndex(null);
      onSelectItem(null);
    }
  };

  const handleViewportContextMenu = (e: React.MouseEvent) => {
    if (!sheet || gridDrawState) return;
    const pt = toSheetCoords(e.clientX, e.clientY);
    if (!pt) return;

    // 1. Hit-test structural members first (doors/windows/columns above walls/beams/slabs)
    const hitRadius = 10 / transform.scale;
    const ctxHitRank = (it: TakeoffItem): number => {
      const t = it.componentType;
      if (t === 'door' || t === 'window') return 4;
      if (t === 'plumbing' || t === 'electrical') return 5;
      if (t === 'column') return 3;
      if (t === 'hcb-wall' || t === 'shear-wall' || t === 'lift-core' || t === 'stair') return 2;
      if (t === 'beam' || t === 'grade-beam' || t === 'intermediate-beam' || t === 'truss') return 1;
      return 0;
    };
    const ctxOrdered = [...sheetItems].sort((a, b) => ctxHitRank(a) - ctxHitRank(b));
    for (let i = ctxOrdered.length - 1; i >= 0; i--) {
      const item = ctxOrdered[i];
      let hit = false;
      if (item.geometryType === 'count') {
        if (item.points[0] && distanceBetween(pt, item.points[0]) <= 16 / transform.scale) {
          hit = true;
        } else if (item.box) {
          const [x1, y1, x2, y2] = item.box;
          if (pt.x >= x1 && pt.x <= x2 && pt.y >= y1 && pt.y <= y2) hit = true;
        }
      } else if (item.geometryType === 'polygon') {
        hit = isPointInPolygon(pt, item.points);
      } else if (item.geometryType === 'linear') {
        hit = isPointNearPolyline(pt, item.points, hitRadius);
      }

      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        setGridContextMenu(null);
        setSelectedGridAxis(null);
        setSelectedCadEntityIndex(null);
        onSelectItem(item.id);
        const menuW = 228;
        const menuH = 220;
        const clampedX = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 12));
        const clampedY = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 12));
        setMemberContextMenu({
          clientX: clampedX,
          clientY: clampedY,
          itemId: item.id,
        });
        return;
      }
    }

    setMemberContextMenu(null);

    // 2. Fall back to structural grid line context menu
    if (!computedGrid || !sheet.structuralGrid) {
      setGridContextMenu(null);
      return;
    }
    const axisHit = hitTestGridAxis(
      pt,
      computedGrid,
      12 / transform.scale,
      17 / transform.scale,
      false
    );
    if (!axisHit) {
      setGridContextMenu(null);
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    const hitAxis = computedGrid[axisHit.axisType][axisHit.index];
    if (!hitAxis) return;

    onSelectItem(null);
    setSelectedGridAxis({
      axisType: axisHit.axisType,
      index: axisHit.index,
      id: hitAxis.id,
      label: hitAxis.label,
    });
    const menuW = 248;
    const menuH = 290;
    const clampedX = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 12));
    const clampedY = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 12));
    setGridMenuPanel('actions');
    setGridMenuRenameVal(hitAxis.label);
    setGridMenuSpacingVal(String(hitAxis.spacingFromPrevM));
    setGridContextMenu({
      clientX: clampedX,
      clientY: clampedY,
      axisType: axisHit.axisType,
      index: axisHit.index,
      id: hitAxis.id,
      label: hitAxis.label,
    });
  };

  const handlePointerMove = (e: React.MouseEvent) => {
    if (e.shiftKey !== shiftPressed) setShiftPressed(e.shiftKey);

    const panStart = panStartRef.current;
    if (panStart) {
      const nextTx = panStart.tx + (e.clientX - panStart.clientX);
      const nextTy = panStart.ty + (e.clientY - panStart.clientY);
      setTransform((prev) => ({
        ...prev,
        tx: nextTx,
        ty: nextTy,
      }));
      return;
    }

    const pt = toSheetCoords(e.clientX, e.clientY);
    if (!pt) return;

    const isDraftingTool =
      gridDrawState !== null ||
      tool === 'polygon' ||
      tool === 'linear' ||
      tool === 'rectangle' ||
      tool === 'circle' ||
      tool === 'cad-line' ||
      tool === 'cad-arc' ||
      tool === 'cad-text' ||
      tool === 'count' ||
      tool === 'measure' ||
      tool === 'calibrate';

    if (gridDrawState?.step === 'extend-grid' && computedGrid) {
      const { point: resolved, snap } = resolveInteractivePoint(pt, e.shiftKey, null);
      setCursorSheetPt(resolved);
      setSnapTarget(snap);
      setGridExtendPreview(computeGridExtensionCandidate(resolved, computedGrid));
      setHoveredGridSpan(null);
      setHoveredGridBay(null);
    } else if (tool === 'quick-beam' && computedGrid && !gridDrawState) {
      setHoveredGridSpan(findNearestGridSpan(pt, computedGrid, 28 / transform.scale));
      setHoveredGridBay(null);
      setGridExtendPreview(null);
      setCursorSheetPt(pt);
      setSnapTarget(null);
    } else if (tool === 'quick-area' && computedGrid && !gridDrawState) {
      setHoveredGridBay(findGridBayAtPoint(pt, computedGrid));
      setHoveredGridSpan(null);
      setGridExtendPreview(null);
      setCursorSheetPt(pt);
      setSnapTarget(null);
    } else if (isDraftingTool) {
      setHoveredGridSpan(null);
      setHoveredGridBay(null);
      setGridExtendPreview(null);
      const anchor =
        gridDrawState?.step === 'pick-x'
          ? gridDrawState.origin
          : (tool === 'polygon' || tool === 'linear') && draftPoints.length > 0
          ? draftPoints[draftPoints.length - 1]
          : tool === 'measure' && measureStart
          ? measureStart
          : tool === 'calibrate' && calPts.length === 1
          ? calPts[0]
          : null;
      const { point: resolved, snap } = resolveInteractivePoint(pt, e.shiftKey, anchor);
      setCursorSheetPt(resolved);
      setSnapTarget(snap);
    } else {
      setHoveredGridSpan(null);
      setHoveredGridBay(null);
      setGridExtendPreview(null);
      setCursorSheetPt(pt);
      setSnapTarget(null);
      if (tool === 'select' && computedGrid && !dragActionRef.current) {
        const axisHit = hitTestGridAxis(
          pt,
          computedGrid,
          8 / transform.scale,
          15 / transform.scale,
          false
        );
        setHoveredGridAxis(axisHit);
      } else if (!dragActionRef.current) {
        setHoveredGridAxis(null);
      }
    }

    if (dragActionRef.current) {
      const action = dragActionRef.current;

      if (action.type === 'grid-axis') {
        if (!sheet?.structuralGrid) return;
        let targetPt = pt;
        if (osnapEnabled && !e.shiftKey) {
          const cadSnapHit = findSnapTarget(
            pt,
            sheetItems,
            [],
            11 / transform.scale,
            null,
            cadSnap
          );
          if (cadSnapHit) {
            targetPt = cadSnapHit.point;
            setSnapTarget(cadSnapHit);
          } else {
            setSnapTarget(null);
          }
        } else {
          setSnapTarget(null);
        }
        setCursorSheetPt(targetPt);
        const updatedGrid = moveGridAxisToPoint(
          sheet.structuralGrid,
          action.axisType,
          action.axisIndex,
          targetPt,
          sheet.pixelsPerMeter,
          action.moveWholeGrid || e.altKey
        );
        action.moved = true;
        onUpdateSheetGrid(sheet.id, updatedGrid, false);
        return;
      }

      const item = items.find((i) => i.id === action.itemId);
      if (!item) return;

      if (action.type === 'vertex') {
        const prevIdx =
          action.vertexIdx > 0 ? action.vertexIdx - 1 : item.points.length - 1;
        const anchor = item.points.length > 1 ? item.points[prevIdx] : null;
        const { point: resolved, snap } = resolveInteractivePoint(
          pt,
          e.shiftKey,
          anchor,
          item.id
        );
        setSnapTarget(snap);
        const nextPts = item.points.map((p, idx) => (idx === action.vertexIdx ? resolved : p));
        onUpdateItemPoints(item.id, nextPts);
      } else if (action.type === 'move-item') {
        const dx = pt.x - action.startPt.x;
        const dy = pt.y - action.startPt.y;
        if (Math.hypot(dx, dy) > 1.5) action.moved = true;
        const nextPts = action.initialPoints.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        onUpdateItemPoints(item.id, nextPts);
      }
    }
  };

  const handlePointerUp = (e: React.MouseEvent) => {
    // Handle ETABS drag-window batch column/footing placement or single click
    if (countMarqueeStart && sheet && activeCls) {
      const pt = toSheetCoords(e.clientX, e.clientY) || countMarqueeStart;
      const dragDist = distanceBetween(countMarqueeStart, pt);
      if (dragDist > 12 / transform.scale && computedGrid) {
        const intersections = findGridIntersectionsInBox(countMarqueeStart, pt, computedGrid);
        if (intersections.length > 0) {
          const existingCount = items.filter(
            (i) => i.sheetId === sheet.id && i.classificationId === activeCls.id
          ).length;
          const markPrefix = activeSection?.markPrefix || activePreset.defaultMarkPrefix;
          const secLabel = activeSection ? activeSection.name : activePreset.label;
          const batch: Array<Omit<TakeoffItem, 'id'>> = intersections.map((inter, idx) => {
            const mark = `${markPrefix}${existingCount + idx + 1}`;
            return {
              sheetId: sheet.id,
              classificationId: activeCls.id,
              componentType: activePreset.type,
              boqDivision: activePreset.boqDivision,
              memberMark: mark,
              reinforcementSummary: activeSection?.rebarSummary,
              label: `${secLabel} ${mark} @ ${inter.key}`,
              geometryType: 'count',
              points: [{ ...inter.point }],
              dimensions: { ...effectiveDraftDims },
              source: 'manual',
            };
          });
          if (onAddMultipleItems) {
            onAddMultipleItems(batch);
          } else {
            batch.forEach((b) => onAddItem(b));
          }
        }
      } else {
        const { point: resolved, snap } = resolveInteractivePoint(pt, false, null);
        const existingCount = items.filter(
          (i) => i.sheetId === sheet.id && i.classificationId === activeCls.id
        ).length;
        const markPrefix = activeSection?.markPrefix || activePreset.defaultMarkPrefix;
        const mark = `${markPrefix}${existingCount + 1}`;
        const gridSuffix =
          snap?.label && snap.label.startsWith('GRID ')
            ? ` @ ${snap.label.replace('GRID ', '')}`
            : '';
        const newId = onAddItem({
          sheetId: sheet.id,
          classificationId: activeCls.id,
          componentType: activePreset.type,
          boqDivision: activePreset.boqDivision,
          memberMark: mark,
          reinforcementSummary: activeSection?.rebarSummary,
          label: `${activeSection ? activeSection.name : activePreset.label} ${mark}${gridSuffix}`,
          geometryType: 'count',
          points: [resolved],
          dimensions: { ...effectiveDraftDims },
          source: 'manual',
        });
        onSelectItem(newId);
      }
      setCountMarqueeStart(null);
    }

    if (dragActionRef.current) {
      const act = dragActionRef.current;
      if (act.type === 'vertex' || (act.type === 'move-item' && act.moved)) {
        onCommitHistorySnapshot?.(act.snapshotItems);
      } else if (act.type === 'grid-axis' && act.moved) {
        onCommitGridHistorySnapshot?.(act.snapshotSheetId, act.snapshotGrid);
      }
    }
    panStartRef.current = null;
    dragActionRef.current = null;
    setDraggingGridAxis(null);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (sheet?.structuralGrid?.enabled && computedGrid) {
      const pt = toSheetCoords(e.clientX, e.clientY);
      if (pt) {
        const bubbleRadius = 20 / Math.max(0.2, transform.scale);
        const hit = hitTestGridAxis(pt, computedGrid, 8 / Math.max(0.2, transform.scale), bubbleRadius, true);
        if (hit) {
          const ax =
            hit.axisType === 'xAxes'
              ? computedGrid.xAxes[hit.index]
              : computedGrid.yAxes[hit.index];
          if (ax) {
            const dStart = Math.hypot(pt.x - ax.bubbleStart.x, pt.y - ax.bubbleStart.y);
            const dEnd = Math.hypot(pt.x - ax.bubbleEnd.x, pt.y - ax.bubbleEnd.y);
            const bPt = dStart <= dEnd ? ax.bubbleStart : ax.bubbleEnd;
            setSelectedGridAxis({
              axisType: hit.axisType,
              index: hit.index,
              id: ax.id,
              label: ax.label,
            });
            setInlineAxisEdit({
              axisType: hit.axisType,
              index: hit.index,
              value: ax.label,
              x: bPt.x,
              y: bPt.y,
            });
            return;
          }
        }
      }
    }
    if (tool === 'polygon' && draftPoints.length >= 3) {
      finishDraftShape();
    } else if (tool === 'linear' && draftPoints.length >= 2) {
      finishDraftShape();
    }
  };

  const handleConfirmCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || calPts.length !== 2 || !calPromptDistPx) return;
    const meters = parseFloat(calInputMeters);
    if (!Number.isFinite(meters) || meters <= 0) return;
    const ppm = calPromptDistPx / meters;
    onCalibrateScale(sheet.id, ppm, [calPts[0], calPts[1]], meters);
    setCalPromptDistPx(null);
    setCalPts([]);
    onChangeTool('select');
  };

  // Live segment length & angle readout for HUD + cursor badge
  const liveSegmentHud = useMemo(() => {
    if (!sheet || !cursorSheetPt) return null;
    const anchor =
      (tool === 'polygon' || tool === 'linear') && draftPoints.length > 0
        ? draftPoints[draftPoints.length - 1]
        : tool === 'rectangle' && rectStart
        ? rectStart
        : tool === 'circle' && circleCenter
        ? circleCenter
        : tool === 'measure' && measureStart
        ? measureStart
        : tool === 'calibrate' && calPts.length === 1
        ? calPts[0]
        : null;
    if (!anchor) return null;
    const distPx = distanceBetween(anchor, cursorSheetPt);
    const angle = computeAngleDegrees(anchor, cursorSheetPt);
    const distM = sheet.pixelsPerMeter ? distPx / sheet.pixelsPerMeter : null;
    return { distPx, distM, angle };
  }, [
    sheet,
    cursorSheetPt,
    tool,
    draftPoints,
    rectStart,
    circleCenter,
    measureStart,
    calPts,
  ]);

  // Live draft readout
  const draftReadout = useMemo(() => {
    if (!sheet || !cursorSheetPt) return null;
    if (tool === 'rectangle' && rectStart) {
      const pts = createRectanglePolygonPoints(rectStart, cursorSheetPt);
      const areaPx = polygonAreaPx(pts);
      const wPx = Math.abs(cursorSheetPt.x - rectStart.x);
      const hPx = Math.abs(cursorSheetPt.y - rectStart.y);
      if (sheet.pixelsPerMeter) {
        const wM = wPx / sheet.pixelsPerMeter;
        const hM = hPx / sheet.pixelsPerMeter;
        return `${wM.toFixed(2)}m × ${hM.toFixed(2)}m · ${(areaPx / sheet.pixelsPerMeter ** 2).toFixed(2)} m²`;
      }
      return `${Math.round(wPx)} × ${Math.round(hPx)} px`;
    }
    if (tool === 'circle' && circleCenter) {
      const rPx = distanceBetween(circleCenter, cursorSheetPt);
      if (sheet.pixelsPerMeter) {
        const rM = rPx / sheet.pixelsPerMeter;
        const areaM2 = Math.PI * rM * rM;
        return `R=${rM.toFixed(2)} m · Area=${areaM2.toFixed(2)} m²`;
      }
      return `R=${Math.round(rPx)} px`;
    }
    if (draftPoints.length === 0) return null;
    const previewPts = [...draftPoints, cursorSheetPt];
    if (tool === 'polygon' && previewPts.length >= 3) {
      const areaPx = polygonAreaPx(previewPts);
      const perimPx = pathLengthPx(previewPts, true);
      if (sheet.pixelsPerMeter) {
        return `${(areaPx / sheet.pixelsPerMeter ** 2).toFixed(2)} m² · ${(
          perimPx / sheet.pixelsPerMeter
        ).toFixed(2)} m`;
      }
      return `${Math.round(perimPx)} px perimeter`;
    }
    if (tool === 'linear' && previewPts.length >= 2) {
      const lenPx = pathLengthPx(previewPts, false);
      if (sheet.pixelsPerMeter) {
        return `${(lenPx / sheet.pixelsPerMeter).toFixed(2)} m`;
      }
      return `${Math.round(lenPx)} px`;
    }
    return null;
  }, [sheet, draftPoints, rectStart, circleCenter, cursorSheetPt, tool]);

  const cursorStyle = useMemo(() => {
    if (spacePressed || tool === 'pan') return 'grab';
    if (draggingGridAxis) {
      if (draggingGridAxis.moveWholeGrid) return 'grabbing';
      return draggingGridAxis.axisType === 'xAxes' ? 'ew-resize' : 'ns-resize';
    }
    if (gridDrawState) return showCrosshair ? 'none' : 'crosshair';
    if (tool === 'select') {
      if (hoveredGridAxis) {
        return hoveredGridAxis.axisType === 'xAxes' ? 'ew-resize' : 'ns-resize';
      }
      return showCrosshair ? 'none' : 'default';
    }
    return showCrosshair ? 'none' : 'crosshair';
  }, [spacePressed, tool, showCrosshair, gridDrawState, hoveredGridAxis, draggingGridAxis]);

  const gridSpacingPx = useMemo(() => {
    if (!sheet) return 50;
    return sheet.pixelsPerMeter ? sheet.pixelsPerMeter : 60;
  }, [sheet]);

  const sheetImageFilterClass =
    sheetViewMode === 'blueprint'
      ? 'invert hue-rotate-180 contrast-125 brightness-95'
      : sheetViewMode === 'dim'
      ? 'opacity-50'
      : '';

  const effectiveOrthoDisplay = orthoMode ? !shiftPressed : shiftPressed;

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-[#212830] relative overflow-hidden">
      {/* Authentic AutoCAD Ribbon Tab Strip + Collapsible Dark Ribbon Panel */}
      <div className="shrink-0 z-30 select-none">
        {/* Ribbon Tabs Row */}
        <div className="h-[24px] px-2 bg-[#232A34] border-b border-[#3A4554] flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center h-full gap-0.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'structure', label: 'Structure' },
                { id: 'insert', label: 'Insert' },
                { id: 'annotate', label: 'Annotate' },
                { id: 'output', label: 'Output' },
                { id: 'manage', label: 'Manage' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setRibbonTab(tab.id);
                  if (ribbonCollapsed) setRibbonCollapsed(false);
                }}
                className={`h-full px-3 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 border-t-2 ${
                  ribbonTab === tab.id && !ribbonCollapsed
                    ? 'bg-[#323B47] text-white border-t-[#38BDF8] rounded-t-[2px]'
                    : 'text-[#AEB9C8] hover:text-white hover:bg-[#2B333F] border-t-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onOpenRebarStudio && (
              <button
                type="button"
                onClick={onOpenRebarStudio}
                className="hidden sm:flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-sky-300 hover:text-white hover:bg-[#323B47] rounded-[2px] transition-colors whitespace-nowrap"
                title="Open Rebar Detailing Studio"
              >
                <Ruler className="w-3 h-3" />
                <span>Rebar Studio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setRibbonCollapsed((v) => !v)}
              title={ribbonCollapsed ? 'Expand Ribbon' : 'Collapse Ribbon for maximum Drawing Area'}
              aria-label={ribbonCollapsed ? 'Expand Ribbon' : 'Collapse Ribbon'}
              className="p-0.5 text-[#9AA6B6] hover:text-white hover:bg-[#323B47] rounded-[2px] transition-colors"
            >
              <ChevronUp
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  ribbonCollapsed ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Ribbon Panels Row */}
        {!ribbonCollapsed && (
          <div className="acad-ribbon-surface border-b border-[#161B22] text-[#E2E8F0] px-2 pt-1 pb-0.5 flex items-stretch overflow-x-auto gap-0.5 min-h-[70px]">
            {/* HOME TAB — Classic AutoCAD dense drafting layout */}
            {ribbonTab === 'home' && (
              <>
                {/* Group: Draw */}
                <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'cad-line'}
                      disabled={!sheet}
                      onClick={() => {
                        setCadLineStart(null);
                        onChangeTool('cad-line');
                      }}
                      title="CAD Line — draws directly to active CAD layer (Command: L)"
                      label="Line"
                      icon={<Minus className="w-4 h-4 -rotate-45" />}
                    />
                    <RibbonToolButton
                      active={tool === 'linear'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('linear')}
                      title="Polyline / Linear Run — Beam / Wall (L)"
                      label="Pline"
                      icon={<Spline className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'circle'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('circle')}
                      title="Circle (O)"
                      label="Circle"
                      icon={<Circle className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'cad-arc'}
                      disabled={!sheet}
                      onClick={() => {
                        setCadArcPts([]);
                        onChangeTool('cad-arc');
                      }}
                      title="3-Point CAD Arc (Command: A)"
                      label="Arc"
                      icon={<Spline className="w-4 h-4 text-sky-300" />}
                    />
                    <RibbonToolButton
                      active={tool === 'rectangle'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('rectangle')}
                      title="Rectangle (R)"
                      label="Rect"
                      icon={<Square className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'polygon'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('polygon')}
                      title="Polygon Area (P)"
                      label="Area"
                      icon={<Pentagon className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'count'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('count')}
                      title="Count / Stamp — Column / Footing / Opening (M)"
                      label="Stamp"
                      icon={<MapPin className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Draw</span>
                </div>

                {/* Group: Modify */}
                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'select'}
                      onClick={() => onChangeTool('select')}
                      title="Select & Move (V / Esc)"
                      label="Select"
                      icon={<MousePointer2 className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'pan'}
                      onClick={() => onChangeTool('pan')}
                      title="Pan Canvas (H / hold Space)"
                      label="Pan"
                      icon={<Hand className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={selectedCadEntityIndex === null && !selectedItemId}
                      onClick={() => handleExecuteCadCommand('RO', '90')}
                      title="Rotate selected 90° (Command: RO)"
                      label="Rotate"
                      icon={<RotateCw className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={selectedCadEntityIndex === null && !selectedItemId}
                      onClick={() => handleExecuteCadCommand('MI', 'h')}
                      title="Mirror selected (Command: MI)"
                      label="Mirror"
                      icon={<FlipHorizontal className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={selectedCadEntityIndex === null}
                      onClick={() => handleExecuteCadCommand('X')}
                      title="Explode selected polyline into lines (Command: X)"
                      label="Explode"
                      icon={<Scissors className="w-4 h-4" />}
                    />
                    {selectedItem && (
                      <>
                        <RibbonToolButton
                          active={false}
                          onClick={() => onDuplicateItem(selectedItem.id)}
                          title="Duplicate selected"
                          label="Copy"
                          icon={<Copy className="w-4 h-4" />}
                        />
                        <RibbonToolButton
                          active={false}
                          onClick={() => onDeleteItem(selectedItem.id)}
                          title="Delete selected (Del)"
                          label="Erase"
                          icon={<Trash2 className="w-4 h-4 text-red-400" />}
                        />
                      </>
                    )}
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Modify</span>
                </div>

                {/* Group: Annotation */}
                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'cad-text'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('cad-text')}
                      title="CAD Text Annotation (Command: T)"
                      label="Text"
                      icon={<Type className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'measure'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('measure')}
                      title="Tape Measure / Dimension (D)"
                      label="Dim"
                      icon={<MoveHorizontal className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Annotation</span>
                </div>

                {/* Group: Layers */}
                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-1">
                    <RibbonToolButton
                      active={showCadLayerPanel}
                      disabled={!sheet}
                      onClick={() => setShowCadLayerPanel((v) => !v)}
                      title="CAD Layer Properties Manager (Command: LA)"
                      label="Layers"
                      icon={<Layers className="w-4 h-4 text-sky-400" />}
                    />
                    <div className="flex flex-col gap-1 justify-center">
                      {matchingSections.length > 0 && onSelectSectionId ? (
                        <select
                          value={activeSection?.id || ''}
                          onChange={(e) => {
                            const secId = e.target.value;
                            onSelectSectionId(secId);
                            const chosen = etabsLibrary?.sections.find((s) => s.id === secId);
                            if (chosen) {
                              const comp = memberKindToComponentType(chosen.elementKind);
                              setDraftDimsByType((prev) => {
                                const next = { ...prev };
                                delete next[comp];
                                return next;
                              });
                              if (comp !== activeComponentType) onSelectComponentType(comp);
                            }
                          }}
                          className="h-6 px-1.5 text-[10px] font-medium border border-[#475569] rounded-[2px] bg-[#1E242C] hover:border-[#64748B] text-[#E5E9F0] outline-none focus:border-[#38BDF8] max-w-[155px]"
                          title="Active defined member section"
                        >
                          {matchingSections.map((sec) => {
                            const mat = etabsLibrary?.materials.find((m) => m.id === sec.materialId);
                            return (
                              <option key={sec.id} value={sec.id}>
                                {sec.name} ({mat?.name || 'C25'})
                              </option>
                            );
                          })}
                        </select>
                      ) : (
                        <select
                          id="component-type-select"
                          value={activeComponentType}
                          onChange={(e) => onSelectComponentType(e.target.value as StructuralComponentType)}
                          className="h-6 px-1.5 text-[10px] font-medium border border-[#475569] rounded-[2px] bg-[#1E242C] hover:border-[#64748B] text-[#E5E9F0] outline-none focus:border-[#38BDF8] max-w-[140px]"
                          title="Choose member type before tracing"
                        >
                          {COMPONENT_PRESETS.map((preset) => (
                            <option key={preset.type} value={preset.type}>
                              {preset.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-[#9AA6B6] font-mono-tabular truncate max-w-[110px]">
                          Layer: {activeCadLayer}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Layers</span>
                </div>

                {/* Group: Structure & Quick Draft */}
                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    {onOpenEtabsDefine && (
                      <>
                        <RibbonToolButton
                          active={false}
                          onClick={() => onOpenEtabsDefine('materials')}
                          title="Define Structural Materials (Concrete, Rebar, Masonry, Steel)"
                          label="Material"
                          icon={<Box className="w-4 h-4 text-sky-400" />}
                        />
                        <RibbonToolButton
                          active={false}
                          onClick={() => onOpenEtabsDefine('sections', activeSection?.id)}
                          title="Define Member Sections (Columns, Beams, Slabs, Walls, Footings)"
                          label="Member"
                          icon={<Columns3 className="w-4 h-4 text-indigo-300" />}
                        />
                      </>
                    )}
                    <div ref={quickDraftMenuRef} className="relative mx-0.5">
                      <button
                        type="button"
                        disabled={!sheet}
                        onClick={() => setOpenCanvasMenu((m) => (m === 'quick-draft' ? null : 'quick-draft'))}
                        className={`h-[44px] px-2 text-[10px] font-semibold rounded-[3px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap transition-colors disabled:opacity-35 ${
                          openCanvasMenu === 'quick-draft'
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-amber-500/15 border border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
                        }`}
                        title="Quick Draft structural members (Stair, Beam, Column, Shear Wall, Lift Core, Slab)"
                      >
                        <Zap className="w-4 h-4 text-amber-300" />
                        <span className="flex items-center gap-0.5 leading-tight">
                          Quick Draft
                          <ChevronDown className="w-2.5 h-2.5 opacity-80" />
                        </span>
                      </button>
                      {openCanvasMenu === 'quick-draft' && sheet && (
                        <div className="absolute left-0 top-full mt-1 w-60 bg-[#232A34] border border-[#455163] rounded shadow-2xl z-50 py-1.5 text-xs text-[#E2E8F0] overflow-hidden">
                          <div className="px-3 py-1 text-[10px] font-medium text-slate-400 border-b border-[#343E4D] mb-1">
                            Quick Draft Members
                          </div>
                          {(
                            [
                              {
                                type: 'stair' as StructuralComponentType,
                                label: 'Stair',
                                layer: 'S-STAIR',
                                color: '#047857',
                                kind: 'stair' as const,
                                toolMode: 'polygon' as ToolMode,
                                hint: 'Polygon',
                              },
                              {
                                type: 'beam' as StructuralComponentType,
                                label: 'Beam',
                                layer: 'S-BEAM',
                                color: '#0284C7',
                                kind: 'beam' as const,
                                toolMode: (sheet.structuralGrid?.enabled ? 'quick-beam' : 'linear') as ToolMode,
                                hint: sheet.structuralGrid?.enabled ? 'Grid Span' : 'Linear',
                              },
                              {
                                type: 'column' as StructuralComponentType,
                                label: 'Column',
                                layer: 'S-COLS',
                                color: '#DC2626',
                                kind: 'column' as const,
                                toolMode: 'count' as ToolMode,
                                hint: 'Click / Box',
                              },
                              {
                                type: 'shear-wall' as StructuralComponentType,
                                label: 'Shear Wall',
                                layer: 'S-SWALL',
                                color: '#BE123C',
                                kind: 'shear-wall' as const,
                                toolMode: 'linear' as ToolMode,
                                hint: 'Linear',
                              },
                              {
                                type: 'lift-core' as StructuralComponentType,
                                label: 'Lift Core',
                                layer: 'S-CORE',
                                color: '#7E22CE',
                                kind: 'lift-core' as const,
                                toolMode: 'rectangle' as ToolMode,
                                hint: 'Rect / Poly',
                              },
                              {
                                type: 'slab' as StructuralComponentType,
                                label: 'Slab',
                                layer: 'S-SLAB',
                                color: '#4F46E5',
                                kind: 'slab' as const,
                                toolMode: (sheet.structuralGrid?.enabled ? 'quick-area' : 'polygon') as ToolMode,
                                hint: sheet.structuralGrid?.enabled ? 'Grid Bay' : 'Polygon',
                              },
                            ]
                          ).map((entry) => (
                            <button
                              key={entry.type}
                              type="button"
                              onClick={() => {
                                setOpenCanvasMenu(null);
                                onSelectComponentType(entry.type);
                                const sec = etabsLibrary?.sections.find((s) => s.elementKind === entry.kind);
                                if (sec && onSelectSectionId) onSelectSectionId(sec.id);
                                onChangeTool(entry.toolMode);
                                setCmdMessage(`Quick Draft: ${entry.label} (${entry.layer} · ${entry.hint})`);
                              }}
                              className={`w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2 ${
                                activeComponentType === entry.type ? 'bg-sky-500/20 text-white' : ''
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                />
                                <span className="font-medium">{entry.label}</span>
                              </span>
                              <span className="text-[10px] font-mono-tabular text-slate-400">
                                {entry.layer} · {entry.hint}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <RibbonToolButton
                      active={tool === 'quick-beam'}
                      disabled={!sheet}
                      onClick={() => {
                        if (!sheet) return;
                        if (!sheet.structuralGrid?.enabled) {
                          onUpdateSheetGrid(
                            sheet.id,
                            sheet.structuralGrid
                              ? { ...sheet.structuralGrid, enabled: true }
                              : createDefaultStructuralGrid(sheet)
                          );
                        }
                        if (
                          !isBeamComponentType(activeComponentType) &&
                          activeComponentType !== 'hcb-wall' &&
                          activeComponentType !== 'shear-wall' &&
                          activeComponentType !== 'truss'
                        ) {
                          onSelectComponentType('grade-beam');
                        }
                        onChangeTool('quick-beam');
                      }}
                      title="Quick Beam on Grid Span (Q)"
                      label="Q-Beam"
                      icon={<Zap className="w-4 h-4 text-sky-300" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Members</span>
                </div>

                {/* Group: Grid & Scale */}
                <div ref={canvasMenusRef} className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-1">
                    <div className="relative">
                      <button
                        type="button"
                        disabled={!sheet}
                        onClick={() => setOpenCanvasMenu((m) => (m === 'grid' ? null : 'grid'))}
                        className={`h-[44px] px-2 text-[10px] font-medium rounded-[3px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap transition-colors disabled:opacity-35 ${
                          openCanvasMenu === 'grid' || gridDrawState
                            ? 'bg-[#2563EB] text-white'
                            : 'hover:bg-[#3A4554] text-[#CBD5E1]'
                        }`}
                      >
                        <Grid className="w-4 h-4" />
                        <span className="flex items-center gap-0.5 leading-tight">
                          Grid
                          <ChevronDown className="w-2.5 h-2.5 opacity-70" />
                        </span>
                      </button>

                      {openCanvasMenu === 'grid' && sheet && (
                        <div className="absolute left-0 top-full mt-1 w-60 bg-[#232A34] border border-[#455163] rounded shadow-2xl z-50 py-1 text-xs text-[#E2E8F0] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              startXYGridDrawFlow(null);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                          >
                            <Crosshair className="w-3.5 h-3.5 text-sky-400" />
                            <span>Draw Grid Manually (XY)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              setShowGridSetupModal(true);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-2.5">
                              <Grid className="w-3.5 h-3.5 text-slate-400" />
                              <span>Grid &amp; C/C Setup</span>
                            </span>
                            <kbd className="text-[10px] font-mono-tabular text-slate-400">G</kbd>
                          </button>
                          <div className="my-1 border-t border-[#343E4D]" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              setShowPdfAxisModal(true);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                          >
                            <FileSearch className="w-3.5 h-3.5 text-slate-400" />
                            <span>Detect Axes from PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              setShowCadEstimatorModal(true);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2.5"
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
                            <span>Import CAD Layers (.dwg/.dxf)</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        disabled={!sheet}
                        onClick={() => setOpenCanvasMenu((m) => (m === 'scale' ? null : 'scale'))}
                        className={`h-[44px] px-2 text-[10px] rounded-[3px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap transition-colors disabled:opacity-35 ${
                          sheet?.pixelsPerMeter
                            ? 'hover:bg-[#3A4554] text-[#CBD5E1] font-mono-tabular'
                            : 'bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 font-medium'
                        }`}
                      >
                        <Ruler className="w-4 h-4 shrink-0" />
                        <span className="flex items-center gap-0.5 leading-tight">
                          {sheet?.pixelsPerMeter ? `${sheet.pixelsPerMeter.toFixed(0)}px/m` : 'Scale'}
                          <ChevronDown className="w-2.5 h-2.5 opacity-70" />
                        </span>
                      </button>

                      {openCanvasMenu === 'scale' && sheet && (
                        <div className="absolute left-0 top-full mt-1 w-56 bg-[#232A34] border border-[#455163] rounded shadow-2xl z-50 py-1 text-xs text-[#E2E8F0] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              onChangeTool('calibrate');
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2"
                          >
                            <span>2-Point Scale Pick</span>
                            <kbd className="text-[10px] font-mono-tabular text-slate-400">C</kbd>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCanvasMenu(null);
                              setShowAxisCalModal(true);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-[#314155] flex items-center gap-2"
                          >
                            <span>Axis-to-Axis Calibration</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Utilities</span>
                </div>

                {/* Group: Files & View */}
                <div className="flex flex-col items-center justify-between px-2 shrink-0 ml-auto">
                  <div className="flex items-center gap-0.5">
                    {onOpenCadFile && (
                      <RibbonToolButton
                        active={false}
                        onClick={onOpenCadFile}
                        title="Open CAD file (.dwg / .dxf / .pdf)"
                        label="Open"
                        icon={<FolderOpen className="w-4 h-4 text-amber-300" />}
                      />
                    )}
                    {onSetWorkspaceMode && (
                      <RibbonToolButton
                        active={false}
                        onClick={() => onSetWorkspaceMode('3d')}
                        title="Open 3D Structural Preview"
                        label="3D View"
                        icon={<Box className="w-4 h-4 text-sky-400" />}
                      />
                    )}
                    <RibbonToolButton
                      active={false}
                      onClick={fitToScreen}
                      title="Zoom Extents / Fit Sheet (Z)"
                      label="Extents"
                      icon={<Maximize2 className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">View</span>
                </div>
              </>
            )}

            {/* STRUCTURE TAB — Full ETABS Member Tools */}
            {ribbonTab === 'structure' && (
              <>
                {onOpenEtabsDefine && (
                  <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                    <div className="flex items-center gap-0.5">
                      <RibbonToolButton
                        active={false}
                        onClick={() => onOpenEtabsDefine('materials')}
                        title="Define Structural Materials (Concrete, Rebar, Masonry, Steel)"
                        label="Material"
                        icon={<Box className="w-4 h-4 text-sky-400" />}
                      />
                      <RibbonToolButton
                        active={false}
                        onClick={() => onOpenEtabsDefine('sections', activeSection?.id)}
                        title="Define Member Sections"
                        label="Member"
                        icon={<Layers className="w-4 h-4 text-indigo-300" />}
                      />
                    </div>
                    <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Define</span>
                  </div>
                )}

                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'count' && activeComponentType === 'column'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('column');
                        onChangeTool('count');
                        const firstCol = etabsLibrary?.sections.find((s) => s.elementKind === 'column');
                        if (firstCol && onSelectSectionId) onSelectSectionId(firstCol.id);
                      }}
                      title="Draw Column — click or drag window over grid intersections"
                      label="Column"
                      icon={<Columns3 className="w-4 h-4 text-red-400" />}
                    />
                    <RibbonToolButton
                      active={isBeamComponentType(activeComponentType) && (tool === 'quick-beam' || tool === 'linear')}
                      disabled={!sheet}
                      onClick={() => {
                        if (!sheet) return;
                        onSelectComponentType('beam');
                        const firstBeam = etabsLibrary?.sections.find((s) => s.elementKind === 'beam' || s.elementKind === 'grade-beam');
                        if (firstBeam && onSelectSectionId) onSelectSectionId(firstBeam.id);
                        onChangeTool(sheet.structuralGrid?.enabled ? 'quick-beam' : 'linear');
                      }}
                      title="Draw Beam — 1-click on grid span or linear run"
                      label="Beam"
                      icon={<Minus className="w-4 h-4 text-sky-400" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'grade-beam'}
                      disabled={!sheet}
                      onClick={() => {
                        if (!sheet) return;
                        onSelectComponentType('grade-beam');
                        onChangeTool(sheet.structuralGrid?.enabled ? 'quick-beam' : 'linear');
                      }}
                      title="Draw Grade Beam"
                      label="G-Beam"
                      icon={<Zap className="w-4 h-4 text-amber-300" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'slab'}
                      disabled={!sheet}
                      onClick={() => {
                        if (!sheet) return;
                        onSelectComponentType('slab');
                        const firstSlab = etabsLibrary?.sections.find((s) => s.elementKind === 'slab');
                        if (firstSlab && onSelectSectionId) onSelectSectionId(firstSlab.id);
                        onChangeTool(sheet.structuralGrid?.enabled ? 'quick-area' : 'rectangle');
                      }}
                      title="Draw Slab"
                      label="Slab"
                      icon={<LayoutGrid className="w-4 h-4 text-indigo-300" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'hcb-wall'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('hcb-wall');
                        onChangeTool('linear');
                      }}
                      title="Draw HCB Wall"
                      label="Wall"
                      icon={<Spline className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'shear-wall'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('shear-wall');
                        onChangeTool('linear');
                      }}
                      title="Draw Shear Wall"
                      label="S-Wall"
                      icon={<Minus className="w-4 h-4 text-rose-400" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'lift-core'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('lift-core');
                        onChangeTool('rectangle');
                      }}
                      title="Draw Lift Core"
                      label="Core"
                      icon={<Square className="w-4 h-4 text-purple-300" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'stair'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('stair');
                        onChangeTool('polygon');
                      }}
                      title="Draw Stair"
                      label="Stair"
                      icon={<Pentagon className="w-4 h-4 text-emerald-400" />}
                    />
                    <RibbonToolButton
                      active={tool === 'count' && activeComponentType === 'footing'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('footing');
                        onChangeTool('count');
                      }}
                      title="Draw Pad Footing"
                      label="Footing"
                      icon={<Square className="w-4 h-4 text-amber-300" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'door'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('door');
                        onChangeTool('linear');
                      }}
                      title="Draw Door Opening (2-point line on wall)"
                      label="Door"
                      icon={<MapPin className="w-4 h-4 text-emerald-300" />}
                    />
                    <RibbonToolButton
                      active={activeComponentType === 'window'}
                      disabled={!sheet}
                      onClick={() => {
                        onSelectComponentType('window');
                        onChangeTool('linear');
                      }}
                      title="Draw Window Opening (2-point line on wall with Sill elevation)"
                      label="Window"
                      icon={<Square className="w-4 h-4 text-cyan-300" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Structural Members</span>
                </div>

                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={Boolean(gridDrawState)}
                      disabled={!sheet}
                      onClick={() => startXYGridDrawFlow(null)}
                      title="Draw XY Structural Grid"
                      label="XY Grid"
                      icon={<Crosshair className="w-4 h-4 text-sky-400" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={!sheet}
                      onClick={() => setShowGridSetupModal(true)}
                      title="Grid & C/C Setup (G)"
                      label="Axes"
                      icon={<Grid className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={!sheet}
                      onClick={() => setShowPdfAxisModal(true)}
                      title="Detect Axes from PDF"
                      label="Detect"
                      icon={<FileSearch className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Grid</span>
                </div>

                {onOpenRebarStudio && (
                  <div className="flex flex-col items-center justify-between px-2 shrink-0">
                    <div className="flex items-center gap-0.5">
                      <RibbonToolButton
                        active={false}
                        onClick={onOpenRebarStudio}
                        title="Open Rebar Detailing & Continuous Grade Beam Studio"
                        label="Rebar"
                        icon={<Ruler className="w-4 h-4 text-amber-300" />}
                      />
                    </div>
                    <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Detailing</span>
                  </div>
                )}
              </>
            )}

            {/* INSERT TAB */}
            {ribbonTab === 'insert' && (
              <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                <div className="flex items-center gap-0.5">
                  {onOpenCadFile && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenCadFile}
                      title="Open CAD File (.dwg / .dxf / .pdf / image)"
                      label="Open CAD"
                      icon={<FolderOpen className="w-4 h-4 text-amber-300" />}
                    />
                  )}
                  {onNewBlankCad && (
                    <RibbonToolButton
                      active={false}
                      onClick={onNewBlankCad}
                      title="New Blank CAD Drawing"
                      label="New CAD"
                      icon={<FilePlus2 className="w-4 h-4 text-emerald-300" />}
                    />
                  )}
                  {onOpenFeyselImport && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenFeyselImport}
                      title="Open Saved Project (.feysel)"
                      label="Project"
                      icon={<Upload className="w-4 h-4 text-sky-400" />}
                    />
                  )}
                  <RibbonToolButton
                    active={false}
                    disabled={!sheet}
                    onClick={() => setShowCadEstimatorModal(true)}
                    title="Import CAD Layers (.dwg / .dxf)"
                    label="CAD Layers"
                    icon={<FileCode2 className="w-4 h-4 text-sky-300" />}
                  />
                  {onOpenSheetGallery && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenSheetGallery}
                      title="Sheet Gallery & Compare"
                      label="Gallery"
                      icon={<LayoutGrid className="w-4 h-4" />}
                    />
                  )}
                  <RibbonToolButton
                    active={false}
                    onClick={onLoadSamplePlan}
                    title="Load Sample Floor Plan"
                    label="Sample"
                    icon={<FileSpreadsheet className="w-4 h-4 text-emerald-300" />}
                  />
                </div>
                <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Reference &amp; Files</span>
              </div>
            )}

            {/* ANNOTATE TAB */}
            {ribbonTab === 'annotate' && (
              <>
                <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'cad-text'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('cad-text')}
                      title="Place CAD Text Note (T)"
                      label="Text"
                      icon={<Type className="w-4 h-4" />}
                    />
                    <RibbonToolButton
                      active={tool === 'measure'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('measure')}
                      title="Tape Measure (D)"
                      label="Measure"
                      icon={<MoveHorizontal className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Text &amp; Dim</span>
                </div>
                <div className="flex flex-col items-center justify-between px-2 border-r border-[#434F60] shrink-0">
                  <div className="flex items-center gap-0.5">
                    <RibbonToolButton
                      active={tool === 'calibrate'}
                      disabled={!sheet}
                      onClick={() => onChangeTool('calibrate')}
                      title="2-Point Scale Calibration (C)"
                      label="2-Pt Scale"
                      icon={<Ruler className="w-4 h-4 text-amber-300" />}
                    />
                    <RibbonToolButton
                      active={false}
                      disabled={!sheet}
                      onClick={() => setShowAxisCalModal(true)}
                      title="Axis-to-Axis Calibration"
                      label="Axis Scale"
                      icon={<Grid className="w-4 h-4" />}
                    />
                  </div>
                  <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Calibration</span>
                </div>
              </>
            )}

            {/* OUTPUT TAB */}
            {ribbonTab === 'output' && (
              <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                <div className="flex items-center gap-0.5">
                  {onOpenCadExport && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenCadExport}
                      title="Export AutoCAD (.dxf)"
                      label="DXF"
                      icon={<FileCode2 className="w-4 h-4 text-sky-400" />}
                    />
                  )}
                  {onOpenPaymentWorkbook && (
                    <>
                      <RibbonToolButton
                        active={false}
                        onClick={() => onOpenPaymentWorkbook('boq')}
                        title="Open Payment Workbook — BOQ Sheet"
                        label="BOQ"
                        icon={<FileSpreadsheet className="w-4 h-4 text-emerald-400" />}
                      />
                      <RibbonToolButton
                        active={false}
                        onClick={() => onOpenPaymentWorkbook('takeoff')}
                        title="Open Payment Workbook — Takeoff Sheet"
                        label="Takeoff"
                        icon={<Table2 className="w-4 h-4 text-sky-300" />}
                      />
                      <RibbonToolButton
                        active={false}
                        onClick={() => onOpenPaymentWorkbook('bbs')}
                        title="Open Payment Workbook — BBS Sheet"
                        label="BBS"
                        icon={<Ruler className="w-4 h-4 text-amber-300" />}
                      />
                    </>
                  )}
                  {onExportExcel && (
                    <RibbonToolButton
                      active={false}
                      onClick={onExportExcel}
                      title="Export Excel Workbook (.xlsx)"
                      label="Excel"
                      icon={<Download className="w-4 h-4 text-emerald-300" />}
                    />
                  )}
                </div>
                <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Export &amp; Plot</span>
              </div>
            )}

            {/* MANAGE TAB */}
            {ribbonTab === 'manage' && (
              <div className="flex flex-col items-center justify-between pr-2 border-r border-[#434F60] shrink-0">
                <div className="flex items-center gap-0.5">
                  {onSaveToComputer && (
                    <RibbonToolButton
                      active={false}
                      onClick={onSaveToComputer}
                      title="Save Project on Computer (.feysel)"
                      label="Save"
                      icon={<Save className="w-4 h-4 text-sky-400" />}
                    />
                  )}
                  {onSaveAsToComputer && (
                    <RibbonToolButton
                      active={false}
                      onClick={onSaveAsToComputer}
                      title="Save Project As... (.feysel)"
                      label="Save As"
                      icon={<Download className="w-4 h-4" />}
                    />
                  )}
                  <RibbonToolButton
                    active={false}
                    disabled={!canUndo}
                    onClick={onUndo}
                    title="Undo (Ctrl+Z)"
                    label="Undo"
                    icon={<Undo2 className="w-4 h-4" />}
                  />
                  <RibbonToolButton
                    active={false}
                    disabled={!canRedo}
                    onClick={onRedo}
                    title="Redo (Ctrl+Y)"
                    label="Redo"
                    icon={<Redo2 className="w-4 h-4" />}
                  />
                  {onToggleUnits && (
                    <RibbonToolButton
                      active={false}
                      onClick={onToggleUnits}
                      title="Toggle Metric (m) / Imperial (ft)"
                      label={unitSystem === 'metric' ? 'Metric' : 'Imperial'}
                      icon={<Ruler className="w-4 h-4 text-sky-300" />}
                    />
                  )}
                  {onOpenSqlModal && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenSqlModal}
                      title="Cloud Sync & SQL Setup"
                      label="Cloud"
                      icon={<Database className="w-4 h-4" />}
                    />
                  )}
                  {onOpenShortcutsModal && (
                    <RibbonToolButton
                      active={false}
                      onClick={onOpenShortcutsModal}
                      title="Keyboard Shortcuts & Guide"
                      label="Help"
                      icon={<HelpCircle className="w-4 h-4" />}
                    />
                  )}
                </div>
                <span className="text-[10px] text-[#9AA6B6] leading-tight pb-0.5">Project &amp; Settings</span>
              </div>
            )}
          </div>
        )}

        {/* Authentic AutoCAD Drawing Switching Panel (Start + Open Sheet Tabs + '+') */}
        <div className="h-[26px] bg-[#1A2027] border-b border-[#0E1216] px-1 flex items-end justify-between gap-2 text-[11px]">
          <div className="flex items-end h-full gap-0.5 overflow-x-auto no-scrollbar">
            {onOpenStartScreen && (
              <button
                type="button"
                onClick={onOpenStartScreen}
                className="h-[23px] px-2.5 text-[11px] font-medium rounded-t-[3px] bg-[#242C36] hover:bg-[#2F3946] text-[#9AA6B6] hover:text-white border border-b-0 border-[#343E4D] transition-colors whitespace-nowrap shrink-0"
                title="Open Start Screen"
              >
                Start
              </button>
            )}
            {sheets && sheets.length > 0 ? (
              sheets.map((s) => {
                const isActive = s.id === (activeSheetId ?? sheet?.id);
                return (
                  <div
                    key={s.id}
                    className={`group h-[23px] pl-2.5 pr-1.5 flex items-center gap-1.5 rounded-t-[3px] border border-b-0 text-[11px] transition-colors shrink-0 ${
                      isActive
                        ? 'bg-[#212830] text-white border-[#4B586B] font-medium'
                        : 'bg-[#1F262F] hover:bg-[#29323E] text-[#9AA6B6] hover:text-white border-[#303946]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSheet?.(s.id)}
                      className="max-w-[160px] truncate"
                      title={s.title}
                    >
                      {s.title}
                    </button>
                    {onDeleteSheet && sheets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSheet(s.id);
                        }}
                        title="Close drawing tab"
                        className="opacity-50 hover:opacity-100 hover:text-red-400 p-0.5 rounded"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="h-[23px] px-2.5 flex items-center rounded-t-[3px] bg-[#212830] border border-b-0 border-[#4B586B] text-[#D8DEE9] font-medium">
                Drawing1.dwg
              </div>
            )}
            {(onNewBlankCad || onOpenCadFile) && (
              <button
                type="button"
                onClick={() => (onNewBlankCad ? onNewBlankCad() : onOpenCadFile?.())}
                title="New Blank CAD Drawing"
                aria-label="New Drawing Tab"
                className="h-[23px] px-2 text-[#9AA6B6] hover:text-white hover:bg-[#2B333F] rounded-t-[3px] flex items-center transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2 pb-1 pr-1.5 text-[10px] font-mono-tabular text-[#7F8B9D] shrink-0">
            <span>{Math.round(transform.scale * 100)}%</span>
            {sheet?.pixelsPerMeter && <span>· {sheet.pixelsPerMeter.toFixed(1)} px/m</span>}
            {selectedItem && (
              <button
                type="button"
                onClick={() => zoomToItem(selectedItem)}
                className="text-sky-400 hover:text-sky-300 font-sans ml-1"
              >
                Zoom Selected
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Gentle One-Click Scale Reminder when Sheet is Uncalibrated */}
      {sheet && !sheet.pixelsPerMeter && !gridDrawState && (tool === 'select' || tool === 'pan') && (
        <div className="bg-[#2B2418] border-b border-amber-500/40 px-4 py-1 text-[11px] text-amber-100 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Ruler className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              <strong className="font-semibold text-amber-300">Step 1:</strong> Set drawing scale so measurements match real meters.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onChangeTool('calibrate')}
              className="px-2.5 py-0.5 text-[11px] font-medium bg-amber-600 hover:bg-amber-500 text-white rounded-[2px] transition-colors whitespace-nowrap"
            >
              2-Point Scale
            </button>
            <button
              type="button"
              onClick={() => setShowAxisCalModal(true)}
              className="px-2.5 py-0.5 text-[11px] font-medium bg-[#1D232B] hover:bg-[#2A3340] text-amber-200 border border-amber-500/40 rounded-[2px] transition-colors whitespace-nowrap"
            >
              Axis-to-Axis
            </button>
          </div>
        </div>
      )}

      {/* Contextual Drafting Guidance Strip */}
      {(gridDrawState || (tool !== 'select' && tool !== 'pan')) && (
        <div className="bg-slate-800 text-slate-100 px-4 py-1.5 text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 truncate">
            {gridDrawState ? (
              <span className="text-sky-300 font-medium">
                {gridDrawState.step === 'pick-origin' &&
                  'Step 1/4 · Click starting grid intersection (A-1) — Esc to cancel.'}
                {gridDrawState.step === 'pick-x' &&
                  'Step 2/4 · Click next X grid intersection along Grid 1 (Shift for 0°/90°).'}
                {gridDrawState.step === 'pick-y' &&
                  'Step 3/4 · Click to set Y direction and first bay spacing.'}
                {gridDrawState.step === 'extend-grid' &&
                  'Step 4/4 · Click past the outer X or Y edge to add grid lines, or press Done.'}
              </span>
            ) : (
              <>
                {tool === 'calibrate' && (
                  <span>
                    {calPts.length === 0
                      ? 'Calibrate: Click first endpoint of a known dimension.'
                      : calPts.length === 1
                      ? 'Calibrate: Click second endpoint (hold Shift for straight line).'
                      : 'Enter known real-world length in meters.'}
                  </span>
                )}
                {tool === 'measure' && (
                  <span>Tape Measure: Click start and end points (or type distance + Enter).</span>
                )}
                {tool === 'polygon' && (
                  <span>Polygon ({activePreset.label}): Click corners · Double-click or Enter to close.</span>
                )}
                {tool === 'rectangle' && (
                  <span>Rectangle ({activePreset.label}): {rectStart ? 'Click opposite corner.' : 'Click first corner.'}</span>
                )}
                {tool === 'circle' && (
                  <span>Circle ({activePreset.label}): {circleCenter ? 'Click radius edge.' : 'Click center point.'}</span>
                )}
                {tool === 'cad-line' && (
                  <span>CAD Line (Layer: {activeCadLayer}): {cadLineStart ? 'Click next endpoint · Esc to finish.' : 'Click start point.'}</span>
                )}
                {tool === 'cad-arc' && (
                  <span>CAD 3-Point Arc (Layer: {activeCadLayer}): {cadArcPts.length === 0 ? 'Click start point.' : cadArcPts.length === 1 ? 'Click point on curve.' : 'Click end point.'}</span>
                )}
                {tool === 'cad-text' && (
                  <span>CAD Text (Layer: {activeCadLayer}): Click insertion point to place text note.</span>
                )}
                {tool === 'linear' && (
                  <span>Linear ({activePreset.label}): Click points · Double-click or Enter to finish.</span>
                )}
                {tool === 'quick-beam' && (
                  <span>Quick Beam ({activePreset.label}): Click any grid C/C span.</span>
                )}
                {tool === 'quick-area' && (
                  <span>Quick Bay ({activePreset.label}): Click inside any grid bay.</span>
                )}
                {tool === 'count' && (
                  <span>
                    Stamp ({activePreset.label}):{' '}
                    {computedGrid && (activePreset.type === 'column' || activePreset.type === 'footing')
                      ? 'Click a grid node or drag a window to place multiple.'
                      : 'Click on the plan to place.'}
                  </span>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {ddeBuffer && (
              <span className="px-2 py-0.5 bg-blue-600 text-white rounded font-mono-tabular">
                {ddeBuffer} m
              </span>
            )}
            {draftReadout && (
              <span className="font-mono-tabular text-sky-300">{draftReadout}</span>
            )}
            {(tool === 'polygon' || tool === 'linear') && draftPoints.length >= 2 && (
              <button
                type="button"
                onClick={() => finishDraftShape()}
                className="px-2 py-0.5 bg-blue-600 hover:bg-blue-500 rounded text-white font-medium"
              >
                Finish
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setGridDrawState(null);
                setGridExtendPreview(null);
                onChangeTool('select');
              }}
              className="text-slate-300 hover:text-white font-medium"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Full-Width Uninterrupted AutoCAD Drafting Viewport (Zero Side Tool Rail) */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">

        {/* Main CAD Viewport */}
        <div
          ref={viewportRef}
          onWheel={handleWheel}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onContextMenu={handleViewportContextMenu}
          onMouseLeave={() => {
            setCursorSheetPt(null);
            setSnapTarget(null);
            setHoveredGridSpan(null);
            setHoveredGridBay(null);
            setHoveredGridAxis(null);
          }}
          onDoubleClick={handleDoubleClick}
          style={{ cursor: cursorStyle }}
          className={`flex-1 relative overflow-hidden select-none ${
            sheetViewMode === 'blueprint' ? 'bg-[#09111E]' : 'cad-grid-bg'
          }`}
        >
        {!sheet ? (
          <div className="absolute inset-0 flex items-center justify-center p-8">
            <div className="max-w-lg w-full bg-[#1B1F25]/95 border border-[#303640] rounded-xl p-8 text-center shadow-2xl">
              <div className="w-12 h-12 rounded-lg bg-[#2563EB]/20 border border-[#3B82F6]/30 text-sky-400 flex items-center justify-center mx-auto mb-4">
                <Ruler className="w-6 h-6" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Start Drafting in 3 Steps
              </h2>
              <p className="text-xs text-[#9AA3B0] mt-1.5">
                All tools are pinned to the top ribbon so the entire canvas stays open for drafting.
              </p>

              <div className="grid grid-cols-3 gap-2.5 mt-6 text-left">
                {[
                  { num: '1', title: 'Add Drawing', desc: 'DWG, DXF, PDF or image' },
                  { num: '2', title: 'Set Scale', desc: '2-point or axis-to-axis' },
                  { num: '3', title: 'Draft & Bid', desc: 'Takeoff, BBS & proposal' },
                ].map((step) => (
                  <div
                    key={step.num}
                    className="p-3 rounded-lg bg-[#232830] border border-[#313844]"
                  >
                    <div className="text-[11px] font-mono-tabular font-semibold text-sky-400">
                      Step {step.num}
                    </div>
                    <div className="text-xs font-semibold text-slate-100 mt-0.5">
                      {step.title}
                    </div>
                    <div className="text-[11px] text-[#8E98A7] mt-0.5">
                      {step.desc}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex items-center justify-center gap-2.5 flex-wrap">
                {onUploadFiles && (
                  <label className="px-4 py-2 text-xs font-medium bg-[#2A3039] hover:bg-[#343C47] text-white border border-[#3E4654] rounded-md cursor-pointer transition-colors flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-sky-400" />
                    <span>Upload Drawing</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.dwg,.dxf,.bin,.feysel,.json,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          onUploadFiles(e.target.files);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                )}
                {onNewBlankCad && (
                  <button
                    type="button"
                    onClick={onNewBlankCad}
                    className="px-4 py-2 text-xs font-medium bg-[#202B38] hover:bg-[#2A394A] text-sky-200 border border-[#35516E] rounded-md transition-colors flex items-center gap-1.5"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-sky-400" />
                    <span>New Blank CAD</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLoadSamplePlan}
                  className="px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md transition-colors"
                >
                  Try Sample Floor Plan
                </button>
              </div>
              <p className="text-[11px] text-[#7A8494] mt-4">
                Press <kbd className="px-1.5 py-0.5 font-mono-tabular bg-[#232830] border border-[#353C47] rounded text-[10px] text-[#CBD2DC]">Ctrl+K</kbd> to jump to any tool, sheet, or item
              </p>
            </div>
          </div>
        ) : (
          <>
            {cachedCadDrawing && (
              <CadVectorLayer
                cadData={cachedCadDrawing}
                cadRevision={cadRevision}
                sheetWidth={sheet.width}
                sheetHeight={sheet.height}
                transform={transform}
                viewMode={sheetViewMode}
                viewportRef={viewportRef}
                hiddenLayers={hiddenLayersSet}
                layerColorOverrides={layerColorOverrides}
                selectedEntityIndex={selectedCadEntityIndex}
              />
            )}

            <div
              style={{
                width: sheet.width,
                height: sheet.height,
                transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
                transformOrigin: '0 0',
              }}
              className={`absolute top-0 left-0 ${
                cachedCadDrawing
                  ? 'bg-transparent'
                  : `shadow-md ${sheetViewMode === 'blueprint' ? 'bg-[#0B1220]' : 'bg-white'}`
              }`}
            >
              {!cachedCadDrawing && (
                <img
                  src={sheet.imageDataUrl}
                  alt={sheet.title}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full block pointer-events-none select-none transition-all ${sheetImageFilterClass}`}
                />
              )}

            {/* Vector CAD Overlay */}
            <svg
              viewBox={`0 0 ${sheet.width} ${sheet.height}`}
              className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            >
              {/* Optional CAD Reference Grid (F7) */}
              {showGrid && (
                <g>
                  <defs>
                    <pattern
                      id="cad-sheet-grid"
                      width={gridSpacingPx}
                      height={gridSpacingPx}
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d={`M ${gridSpacingPx} 0 L 0 0 0 ${gridSpacingPx}`}
                        fill="none"
                        stroke={
                          sheetViewMode === 'blueprint'
                            ? 'rgba(148, 163, 184, 0.22)'
                            : 'rgba(37, 99, 235, 0.16)'
                        }
                        strokeWidth={1 / transform.scale}
                      />
                    </pattern>
                  </defs>
                  <rect
                    x={0}
                    y={0}
                    width={sheet.width}
                    height={sheet.height}
                    fill="url(#cad-sheet-grid)"
                  />
                </g>
              )}

              {/* ETABS Structural Axis Grid & C/C Dimension Overlay */}
              {computedGrid && (() => {
                const invScale = 1 / transform.scale;
                const isDark = sheetViewMode === 'blueprint';
                const axisStroke = isDark ? 'rgba(56, 189, 248, 0.62)' : 'rgba(2, 132, 199, 0.56)';
                const dimStroke = isDark ? 'rgba(148, 163, 184, 0.78)' : 'rgba(51, 65, 85, 0.75)';
                const bubbleBg = isDark ? '#0F172A' : '#FFFFFF';
                const bubbleText = isDark ? '#38BDF8' : '#0369A1';
                const dimOffsetPx = 38 * invScale;
                const firstY = computedGrid.yAxes[0];
                const firstX = computedGrid.xAxes[0];

                return (
                  <g>
                    {/* X-Axes (Vertical Grid Lines + Bubbles A, B, C...) */}
                    {computedGrid.xAxes.map((ax, xi) => {
                      const isSelected =
                        selectedGridAxis?.axisType === 'xAxes' &&
                        (selectedGridAxis.id === ax.id || selectedGridAxis.index === xi);
                      const isActive =
                        isSelected ||
                        (draggingGridAxis?.axisType === 'xAxes' && draggingGridAxis.index === xi) ||
                        (!draggingGridAxis && hoveredGridAxis?.axisType === 'xAxes' && hoveredGridAxis.index === xi);
                      const strokeCol = isActive ? '#F59E0B' : axisStroke;
                      const bFill = isActive ? '#F59E0B' : bubbleBg;
                      const bTxt = isActive ? '#FFFFFF' : bubbleText;
                      return (
                      <g key={`gx-${ax.id}`}>
                        {isSelected && (
                          <line
                            x1={ax.p1.x}
                            y1={ax.p1.y}
                            x2={ax.p2.x}
                            y2={ax.p2.y}
                            stroke="rgba(245, 158, 11, 0.24)"
                            strokeWidth={7 * invScale}
                          />
                        )}
                        <line
                          x1={ax.p1.x}
                          y1={ax.p1.y}
                          x2={ax.p2.x}
                          y2={ax.p2.y}
                          stroke={strokeCol}
                          strokeWidth={(isActive ? 2.4 : 1.35) * invScale}
                          strokeDasharray={`${14 * invScale} ${4 * invScale} ${3 * invScale} ${4 * invScale}`}
                        />
                        {[ax.bubbleStart, ax.bubbleEnd].map((bPt, bi) => (
                          <g key={bi} transform={`translate(${bPt.x}, ${bPt.y}) scale(${invScale})`}>
                            {isSelected && (
                              <circle
                                cx={0}
                                cy={0}
                                r={18.5}
                                fill="none"
                                stroke="#F59E0B"
                                strokeWidth={1.5}
                                strokeDasharray="3 2"
                              />
                            )}
                            <circle
                              cx={0}
                              cy={0}
                              r={isActive ? 14.5 : 13}
                              fill={bFill}
                              stroke={strokeCol}
                              strokeWidth={isActive ? 2.2 : 1.75}
                            />
                            <text
                              x={0}
                              y={4}
                              textAnchor="middle"
                              fill={bTxt}
                              fontSize={11}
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

                    {/* Y-Axes (Horizontal Grid Lines + Bubbles 1, 2, 3...) */}
                    {computedGrid.yAxes.map((ax, yi) => {
                      const isSelected =
                        selectedGridAxis?.axisType === 'yAxes' &&
                        (selectedGridAxis.id === ax.id || selectedGridAxis.index === yi);
                      const isActive =
                        isSelected ||
                        (draggingGridAxis?.axisType === 'yAxes' && draggingGridAxis.index === yi) ||
                        (!draggingGridAxis && hoveredGridAxis?.axisType === 'yAxes' && hoveredGridAxis.index === yi);
                      const strokeCol = isActive ? '#F59E0B' : axisStroke;
                      const bFill = isActive ? '#F59E0B' : bubbleBg;
                      const bTxt = isActive ? '#FFFFFF' : bubbleText;
                      return (
                      <g key={`gy-${ax.id}`}>
                        {isSelected && (
                          <line
                            x1={ax.p1.x}
                            y1={ax.p1.y}
                            x2={ax.p2.x}
                            y2={ax.p2.y}
                            stroke="rgba(245, 158, 11, 0.24)"
                            strokeWidth={7 * invScale}
                          />
                        )}
                        <line
                          x1={ax.p1.x}
                          y1={ax.p1.y}
                          x2={ax.p2.x}
                          y2={ax.p2.y}
                          stroke={strokeCol}
                          strokeWidth={(isActive ? 2.4 : 1.35) * invScale}
                          strokeDasharray={`${14 * invScale} ${4 * invScale} ${3 * invScale} ${4 * invScale}`}
                        />
                        {[ax.bubbleStart, ax.bubbleEnd].map((bPt, bi) => (
                          <g key={bi} transform={`translate(${bPt.x}, ${bPt.y}) scale(${invScale})`}>
                            {isSelected && (
                              <circle
                                cx={0}
                                cy={0}
                                r={18.5}
                                fill="none"
                                stroke="#F59E0B"
                                strokeWidth={1.5}
                                strokeDasharray="3 2"
                              />
                            )}
                            <circle
                              cx={0}
                              cy={0}
                              r={isActive ? 14.5 : 13}
                              fill={bFill}
                              stroke={strokeCol}
                              strokeWidth={isActive ? 2.2 : 1.75}
                            />
                            <text
                              x={0}
                              y={4}
                              textAnchor="middle"
                              fill={bTxt}
                              fontSize={11}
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

                    {/* Inline Editable Axis Bubble Input (Double-click any bubble) */}
                    {inlineAxisEdit && sheet?.structuralGrid && (
                      <foreignObject
                        x={inlineAxisEdit.x - 30 * invScale}
                        y={inlineAxisEdit.y - 16 * invScale}
                        width={60 * invScale}
                        height={32 * invScale}
                      >
                        <input
                          autoFocus
                          type="text"
                          value={inlineAxisEdit.value}
                          onChange={(e) =>
                            setInlineAxisEdit((prev) =>
                              prev ? { ...prev, value: e.target.value } : null
                            )
                          }
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              const next = renameGridAxis(
                                sheet.structuralGrid!,
                                inlineAxisEdit.axisType,
                                inlineAxisEdit.index,
                                inlineAxisEdit.value
                              );
                              onUpdateSheetGrid(sheet.id, next, true);
                              setInlineAxisEdit(null);
                            } else if (e.key === 'Escape') {
                              setInlineAxisEdit(null);
                            }
                          }}
                          onBlur={() => {
                            if (inlineAxisEdit.value.trim()) {
                              const next = renameGridAxis(
                                sheet.structuralGrid!,
                                inlineAxisEdit.axisType,
                                inlineAxisEdit.index,
                                inlineAxisEdit.value
                              );
                              onUpdateSheetGrid(sheet.id, next, true);
                            }
                            setInlineAxisEdit(null);
                          }}
                          style={{
                            width: '100%',
                            height: '100%',
                            fontSize: `${Math.max(10, 12 * invScale)}px`,
                            textAlign: 'center',
                            fontFamily: 'JetBrains Mono, monospace',
                            fontWeight: 700,
                            border: '2px solid #F59E0B',
                            borderRadius: '9999px',
                            background: '#FFFFFF',
                            color: '#0F172A',
                            outline: 'none',
                          }}
                        />
                      </foreignObject>
                    )}

                    {/* Live Readout Badge while Hovering or Dragging a Grid Axis */}
                    {(draggingGridAxis || hoveredGridAxis) && cursorSheetPt && (() => {
                      const target = draggingGridAxis || hoveredGridAxis!;
                      const axesList = computedGrid[target.axisType];
                      const idx = target.index;
                      const prevAx = idx > 0 ? axesList[idx - 1] : null;
                      const curAx = axesList[idx];
                      const nextAx = idx + 1 < axesList.length ? axesList[idx + 1] : null;
                      if (!curAx) return null;
                      const parts: string[] = [];
                      if (prevAx) parts.push(`${prevAx.label}–${curAx.label}: ${curAx.spacingFromPrevM.toFixed(2)}m`);
                      if (nextAx) parts.push(`${curAx.label}–${nextAx.label}: ${nextAx.spacingFromPrevM.toFixed(2)}m`);
                      const textStr = draggingGridAxis?.moveWholeGrid
                        ? `Move Grid Origin (${curAx.label})`
                        : `Grid ${curAx.label} · ${parts.join(' | ')}`;
                      const boxW = Math.max(150, textStr.length * 6.5 + 18);
                      return (
                        <g
                          transform={`translate(${cursorSheetPt.x + 14 * invScale}, ${
                            cursorSheetPt.y - 22 * invScale
                          }) scale(${invScale})`}
                        >
                          <rect
                            x={0}
                            y={-12}
                            width={boxW}
                            height={22}
                            rx={4}
                            fill="#0F172A"
                            stroke="#F59E0B"
                            strokeWidth={1.2}
                          />
                          <text
                            x={9}
                            y={2.5}
                            fill="#FDE68A"
                            fontSize={10.5}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {textStr}
                          </text>
                        </g>
                      );
                    })()}

                    {/* Grid Intersection Node Crosses */}
                    {computedGrid.intersections.map((inter) => (
                      <g
                        key={inter.key}
                        transform={`translate(${inter.point.x}, ${inter.point.y}) scale(${invScale})`}
                      >
                        <line x1={-4} y1={0} x2={4} y2={0} stroke={axisStroke} strokeWidth={1.25} />
                        <line x1={0} y1={-4} x2={0} y2={4} stroke={axisStroke} strokeWidth={1.25} />
                      </g>
                    ))}

                    {/* C/C Dimension Chains (X & Y Bay Spacing Labels - Clickable to Edit C/C!) */}
                    {computedGrid.config.showCcDimensions && firstY && firstX && (
                      <g>
                        {/* Top X C/C Dimension Chain */}
                        {computedGrid.xAxes.slice(1).map((ax, i) => {
                          const offX = -computedGrid.yDir.x * dimOffsetPx;
                          const offY = -computedGrid.yDir.y * dimOffsetPx;
                          // Anchor dimension line smoothly outside grid intersections
                          const a0 = computedGrid.intersections.find(
                            (it) => it.xIndex === i && it.yIndex === 0
                          )?.point;
                          const a1 = computedGrid.intersections.find(
                            (it) => it.xIndex === i + 1 && it.yIndex === 0
                          )?.point;
                          if (!a0 || !a1) return null;
                          const d1 = { x: a0.x + offX, y: a0.y + offY };
                          const d2 = { x: a1.x + offX, y: a1.y + offY };
                          const mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
                          const idxInAxes = i + 1;

                          return (
                            <g key={`ccx-${ax.id}`}>
                              <line x1={a0.x} y1={a0.y} x2={d1.x} y2={d1.y} stroke={dimStroke} strokeWidth={1 * invScale} strokeOpacity={0.55} />
                              <line x1={a1.x} y1={a1.y} x2={d2.x} y2={d2.y} stroke={dimStroke} strokeWidth={1 * invScale} strokeOpacity={0.55} />
                              <line x1={d1.x} y1={d1.y} x2={d2.x} y2={d2.y} stroke={dimStroke} strokeWidth={1.4 * invScale} />
                              <circle cx={d1.x} cy={d1.y} r={2.5 * invScale} fill={dimStroke} />
                              <circle cx={d2.x} cy={d2.y} r={2.5 * invScale} fill={dimStroke} />
                              <g
                                transform={`translate(${mid.x}, ${mid.y}) scale(${invScale})`}
                                className="pointer-events-auto cursor-pointer"
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setEditingCcTarget({
                                    axis: 'xAxes',
                                    index: idxInAxes,
                                    value: String(ax.spacingFromPrevM),
                                  });
                                }}
                              >
                                <rect x={-30} y={-9} width={60} height={18} rx={3} fill={isDark ? '#1E293B' : '#0F172A'} stroke="#38BDF8" strokeWidth={0.8} />
                                <text
                                  x={0}
                                  y={3.5}
                                  textAnchor="middle"
                                  fill="#F8FAFC"
                                  fontSize={10}
                                  fontWeight={600}
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {ax.spacingFromPrevM.toFixed(2)}m
                                </text>
                              </g>
                            </g>
                          );
                        })}

                        {/* Left Y C/C Dimension Chain */}
                        {computedGrid.yAxes.slice(1).map((ax, i) => {
                          const offX = -computedGrid.xDir.x * dimOffsetPx;
                          const offY = -computedGrid.xDir.y * dimOffsetPx;
                          const a0 = computedGrid.intersections.find(
                            (it) => it.xIndex === 0 && it.yIndex === i
                          )?.point;
                          const a1 = computedGrid.intersections.find(
                            (it) => it.xIndex === 0 && it.yIndex === i + 1
                          )?.point;
                          if (!a0 || !a1) return null;
                          const d1 = { x: a0.x + offX, y: a0.y + offY };
                          const d2 = { x: a1.x + offX, y: a1.y + offY };
                          const mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
                          const idxInAxes = i + 1;

                          return (
                            <g key={`ccy-${ax.id}`}>
                              <line x1={a0.x} y1={a0.y} x2={d1.x} y2={d1.y} stroke={dimStroke} strokeWidth={1 * invScale} strokeOpacity={0.55} />
                              <line x1={a1.x} y1={a1.y} x2={d2.x} y2={d2.y} stroke={dimStroke} strokeWidth={1 * invScale} strokeOpacity={0.55} />
                              <line x1={d1.x} y1={d1.y} x2={d2.x} y2={d2.y} stroke={dimStroke} strokeWidth={1.4 * invScale} />
                              <circle cx={d1.x} cy={d1.y} r={2.5 * invScale} fill={dimStroke} />
                              <circle cx={d2.x} cy={d2.y} r={2.5 * invScale} fill={dimStroke} />
                              <g
                                transform={`translate(${mid.x}, ${mid.y}) scale(${invScale})`}
                                className="pointer-events-auto cursor-pointer"
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setEditingCcTarget({
                                    axis: 'yAxes',
                                    index: idxInAxes,
                                    value: String(ax.spacingFromPrevM),
                                  });
                                }}
                              >
                                <rect x={-30} y={-9} width={60} height={18} rx={3} fill={isDark ? '#1E293B' : '#0F172A'} stroke="#38BDF8" strokeWidth={0.8} />
                                <text
                                  x={0}
                                  y={3.5}
                                  textAnchor="middle"
                                  fill="#F8FAFC"
                                  fontSize={10}
                                  fontWeight={600}
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {ax.spacingFromPrevM.toFixed(2)}m
                                </text>
                              </g>
                            </g>
                          );
                        })}
                      </g>
                    )}
                  </g>
                );
              })()}

              {/* Saved Takeoff Items (ordered so doors/windows always break cleanly above walls & columns) */}
              {[...sheetItems]
                .sort((a, b) => {
                  const rank = (it: TakeoffItem): number => {
                    const t = it.componentType;
                    if (t === 'plumbing' || t === 'electrical') return 5;
                    if (t === 'door' || t === 'window') return 4;
                    if (t === 'column') return 3;
                    if (t === 'hcb-wall' || t === 'shear-wall' || t === 'lift-core' || t === 'stair') return 2;
                    if (t === 'beam' || t === 'grade-beam' || t === 'intermediate-beam' || t === 'truss') return 1;
                    return 0;
                  };
                  return rank(a) - rank(b);
                })
                .map((item) => {
                const cls = clsMap.get(item.classificationId);
                const color = cls?.color || '#2563EB';
                const isSelected = item.id === selectedItemId;
                const invScale = 1 / transform.scale;
                const metrics = computeItemMetrics(
                  item,
                  sheet.pixelsPerMeter,
                  cls?.wallHeightMeters ?? 0,
                  cls?.defaultMemberDepthM ?? 0.15
                );

                if (item.geometryType === 'polygon') {
                  const ptsStr = item.points.map((p) => `${p.x},${p.y}`).join(' ');
                  const centroid = polygonCentroid(item.points);
                  const isRoofing = item.componentType === 'roofing';
                  const isOpenPoly =
                    item.componentType === 'door' || item.componentType === 'window';
                  const roofPitch = item.dimensions?.roofPitchDeg ?? 18;
                  const areaLabel = isOpenPoly
                    ? `-${metrics.openingAreaM2.toFixed(2)} m²`
                    : sheet.pixelsPerMeter
                    ? isRoofing
                      ? `${metrics.areaM2.toFixed(1)} m² (${roofPitch}°)`
                      : `${metrics.areaM2.toFixed(1)} m²`
                    : isRoofing
                    ? `Pitch ${roofPitch}°`
                    : '';

                  let roofMinX = 0;
                  let roofMaxX = 0;
                  let roofMidY = centroid.y;
                  if (isRoofing && item.points.length >= 3) {
                    const xs = item.points.map((p) => p.x);
                    const ys = item.points.map((p) => p.y);
                    roofMinX = Math.min(...xs);
                    roofMaxX = Math.max(...xs);
                    roofMidY = (Math.min(...ys) + Math.max(...ys)) / 2;
                  }

                  return (
                    <g key={item.id}>
                      <polygon
                        points={ptsStr}
                        fill={color}
                        fillOpacity={isSelected ? 0.34 : 0.2}
                        stroke={color}
                        strokeWidth={(isSelected ? 3 : 2) * invScale}
                        strokeDasharray={isOpenPoly ? `${5 * invScale} ${3 * invScale}` : undefined}
                      />
                      {isRoofing && roofMaxX - roofMinX > 10 && (
                        <line
                          x1={roofMinX}
                          y1={roofMidY}
                          x2={roofMaxX}
                          y2={roofMidY}
                          stroke={color}
                          strokeWidth={1.6 * invScale}
                          strokeDasharray={`${8 * invScale} ${4 * invScale}`}
                          strokeOpacity={0.8}
                        />
                      )}
                      {/* Room / Member Label & Area Tag */}
                      <g transform={`translate(${centroid.x}, ${centroid.y}) scale(${invScale})`}>
                        <rect
                          x={-68}
                          y={-18}
                          width={136}
                          height={areaLabel ? 34 : 20}
                          rx={4}
                          fill="rgba(15, 23, 42, 0.86)"
                        />
                        <text
                          x={0}
                          y={areaLabel ? -3 : 4}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={11}
                          fontWeight={600}
                          fontFamily="Plus Jakarta Sans, sans-serif"
                        >
                          {item.label.length > 20 ? `${item.label.slice(0, 19)}…` : item.label}
                        </text>
                        {areaLabel && (
                          <text
                            x={0}
                            y={11}
                            textAnchor="middle"
                            fill={isOpenPoly ? '#FCD34D' : '#93C5FD'}
                            fontSize={10.5}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {areaLabel}
                          </text>
                        )}
                      </g>

                      {/* Editable Vertex & Edge Midpoint Handles when selected */}
                      {isSelected &&
                        item.points.map((pt, idx) => {
                          const nextPt = item.points[(idx + 1) % item.points.length];
                          const mid = { x: (pt.x + nextPt.x) / 2, y: (pt.y + nextPt.y) / 2 };
                          return (
                            <React.Fragment key={idx}>
                              <circle
                                cx={mid.x}
                                cy={mid.y}
                                r={4.5 * invScale}
                                fill={color}
                                fillOpacity={0.75}
                                stroke="#FFFFFF"
                                strokeWidth={1.5 * invScale}
                              />
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={6.5 * invScale}
                                fill="#FFFFFF"
                                stroke={color}
                                strokeWidth={2.5 * invScale}
                              />
                            </React.Fragment>
                          );
                        })}
                    </g>
                  );
                }

                if (item.geometryType === 'linear') {
                  const ptsStr = item.points.map((p) => `${p.x},${p.y}`).join(' ');
                  const mid =
                    item.points.length >= 2
                      ? {
                          x: (item.points[0].x + item.points[item.points.length - 1].x) / 2,
                          y: (item.points[0].y + item.points[item.points.length - 1].y) / 2,
                        }
                      : item.points[0] || { x: 0, y: 0 };

                  const ppmEff = sheet.pixelsPerMeter || 72;
                  const isBeamLin = isBeamComponentType(item.componentType);
                  const isTrussLin = item.componentType === 'truss';
                  const isOpenLin =
                    item.componentType === 'door' || item.componentType === 'window';
                  const memberWM = isBeamLin || isTrussLin
                    ? (item.dimensions?.widthMm
                        ? item.dimensions.widthMm / 1000
                        : item.dimensions?.overrideWidthM ?? (isTrussLin ? 0.15 : 0.25))
                    : item.componentType === 'hcb-wall'
                    ? (item.dimensions?.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 100
                    : isOpenLin
                    ? 0.16
                    : 0.2;
                  const sectionBandPx = Math.max(5 * invScale, memberWM * ppmEff);

                  // Compute door swing / truss web geometry along segment
                  const pStart = item.points[0];
                  const pEnd = item.points[item.points.length - 1];
                  const segDx = pStart && pEnd ? pEnd.x - pStart.x : 0;
                  const segDy = pStart && pEnd ? pEnd.y - pStart.y : 0;
                  const segLenPx = Math.hypot(segDx, segDy);
                  const segNx = segLenPx > 1 ? -segDy / segLenPx : 0;
                  const segNy = segLenPx > 1 ? segDx / segLenPx : -1;

                  const trussZigzagPts: string[] = [];
                  if (isTrussLin && item.points.length >= 2) {
                    const halfW = Math.max(4 * invScale, sectionBandPx * 0.45);
                    for (let si = 0; si < item.points.length - 1; si++) {
                      const a = item.points[si];
                      const b = item.points[si + 1];
                      const dx = b.x - a.x;
                      const dy = b.y - a.y;
                      const l = Math.hypot(dx, dy);
                      if (l < 4) continue;
                      const nx = -dy / l;
                      const ny = dx / l;
                      const steps = Math.max(4, Math.min(20, Math.round(l / (18 * invScale))));
                      for (let k = 0; k <= steps; k++) {
                        const t = k / steps;
                        const side = k % 2 === 0 ? 1 : -1;
                        trussZigzagPts.push(
                          `${a.x + dx * t + nx * halfW * side},${a.y + dy * t + ny * halfW * side}`
                        );
                      }
                    }
                  }

                  return (
                    <g key={item.id}>
                      {/* Scaled Section Width Band */}
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={color}
                        strokeOpacity={isOpenLin ? 0.18 : isSelected ? 0.42 : 0.26}
                        strokeWidth={sectionBandPx}
                        strokeLinecap="butt"
                        strokeLinejoin="miter"
                      />
                      {/* Truss Web Diagonal Pattern */}
                      {isTrussLin && trussZigzagPts.length >= 2 && (
                        <polyline
                          points={trussZigzagPts.join(' ')}
                          fill="none"
                          stroke={color}
                          strokeWidth={1.3 * invScale}
                          strokeOpacity={0.85}
                        />
                      )}
                      {/* Architectural 2D Door Symbol (jamb ticks + leaf + 90 deg swing arc) */}
                      {item.componentType === 'door' && pStart && pEnd && segLenPx > 6 && (() => {
                        const flipSign = item.dimensions?.doorFlip ? -1 : 1;
                        const nx = segNx * flipSign;
                        const ny = segNy * flipSign;
                        const tickHalf = Math.max(4 * invScale, sectionBandPx * 0.55);
                        const leafTipX = pStart.x + nx * segLenPx;
                        const leafTipY = pStart.y + ny * segLenPx;
                        const sweepFlag = flipSign === 1 ? 0 : 1;
                        return (
                          <g>
                            {/* Wall break gap mask under door opening */}
                            <line
                              x1={pStart.x}
                              y1={pStart.y}
                              x2={pEnd.x}
                              y2={pEnd.y}
                              stroke="#FFFFFF"
                              strokeOpacity={0.92}
                              strokeWidth={Math.max(4 * invScale, sectionBandPx * 0.9)}
                            />
                            {/* Left & right jamb ticks */}
                            <line
                              x1={pStart.x - segNx * tickHalf}
                              y1={pStart.y - segNy * tickHalf}
                              x2={pStart.x + segNx * tickHalf}
                              y2={pStart.y + segNy * tickHalf}
                              stroke={color}
                              strokeWidth={2 * invScale}
                            />
                            <line
                              x1={pEnd.x - segNx * tickHalf}
                              y1={pEnd.y - segNy * tickHalf}
                              x2={pEnd.x + segNx * tickHalf}
                              y2={pEnd.y + segNy * tickHalf}
                              stroke={color}
                              strokeWidth={2 * invScale}
                            />
                            {/* Door leaf panel */}
                            <line
                              x1={pStart.x}
                              y1={pStart.y}
                              x2={leafTipX}
                              y2={leafTipY}
                              stroke={color}
                              strokeWidth={2.6 * invScale}
                              strokeLinecap="round"
                            />
                            {/* 90 degree swing arc */}
                            <path
                              d={`M ${leafTipX} ${leafTipY} A ${segLenPx} ${segLenPx} 0 0 ${sweepFlag} ${pEnd.x} ${pEnd.y}`}
                              fill="none"
                              stroke={color}
                              strokeWidth={1.3 * invScale}
                              strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                            />
                          </g>
                        );
                      })()}
                      {/* Architectural 2D Window Symbol (casing + double glazing + jambs + mullion) */}
                      {item.componentType === 'window' && pStart && pEnd && segLenPx > 6 && (() => {
                        const casingOff = Math.max(4.5 * invScale, sectionBandPx * 0.5);
                        const glassOff = Math.max(1.8 * invScale, sectionBandPx * 0.18);
                        const wMidX = (pStart.x + pEnd.x) / 2;
                        const wMidY = (pStart.y + pEnd.y) / 2;
                        return (
                          <g>
                            {/* Wall break mask */}
                            <line
                              x1={pStart.x}
                              y1={pStart.y}
                              x2={pEnd.x}
                              y2={pEnd.y}
                              stroke="#FFFFFF"
                              strokeOpacity={0.95}
                              strokeWidth={casingOff * 2}
                            />
                            {/* Outer sill / frame lines */}
                            <line
                              x1={pStart.x + segNx * casingOff}
                              y1={pStart.y + segNy * casingOff}
                              x2={pEnd.x + segNx * casingOff}
                              y2={pEnd.y + segNy * casingOff}
                              stroke="#0369A1"
                              strokeWidth={1.4 * invScale}
                            />
                            <line
                              x1={pStart.x - segNx * casingOff}
                              y1={pStart.y - segNy * casingOff}
                              x2={pEnd.x - segNx * casingOff}
                              y2={pEnd.y - segNy * casingOff}
                              stroke="#0369A1"
                              strokeWidth={1.4 * invScale}
                            />
                            {/* Jamb end lines */}
                            <line
                              x1={pStart.x - segNx * casingOff}
                              y1={pStart.y - segNy * casingOff}
                              x2={pStart.x + segNx * casingOff}
                              y2={pStart.y + segNy * casingOff}
                              stroke="#0369A1"
                              strokeWidth={1.8 * invScale}
                            />
                            <line
                              x1={pEnd.x - segNx * casingOff}
                              y1={pEnd.y - segNy * casingOff}
                              x2={pEnd.x + segNx * casingOff}
                              y2={pEnd.y + segNy * casingOff}
                              stroke="#0369A1"
                              strokeWidth={1.8 * invScale}
                            />
                            {/* Double glazing lines */}
                            <line
                              x1={pStart.x + segNx * glassOff}
                              y1={pStart.y + segNy * glassOff}
                              x2={pEnd.x + segNx * glassOff}
                              y2={pEnd.y + segNy * glassOff}
                              stroke="#0284C7"
                              strokeWidth={1.2 * invScale}
                            />
                            <line
                              x1={pStart.x - segNx * glassOff}
                              y1={pStart.y - segNy * glassOff}
                              x2={pEnd.x - segNx * glassOff}
                              y2={pEnd.y - segNy * glassOff}
                              stroke="#0284C7"
                              strokeWidth={1.2 * invScale}
                            />
                            {/* Center mullion */}
                            <line
                              x1={wMidX - segNx * casingOff}
                              y1={wMidY - segNy * casingOff}
                              x2={wMidX + segNx * casingOff}
                              y2={wMidY + segNy * casingOff}
                              stroke="#0369A1"
                              strokeWidth={1.2 * invScale}
                            />
                          </g>
                        );
                      })()}
                      {/* Structural Centerline (hidden for door/window so architectural symbol reads cleanly) */}
                      {!isOpenLin && (
                        <polyline
                          points={ptsStr}
                          fill="none"
                          stroke={color}
                          strokeWidth={(isSelected ? 3.5 : 2) * invScale}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {/* End-node squares */}
                      {item.points.map((np, ni) => (
                        <rect
                          key={ni}
                          x={np.x - 3 * invScale}
                          y={np.y - 3 * invScale}
                          width={6 * invScale}
                          height={6 * invScale}
                          fill={color}
                        />
                      ))}
                      {(sheet.pixelsPerMeter || isOpenLin) && (() => {
                        const sillStr =
                          item.componentType === 'window'
                            ? ` · Sill +${(item.dimensions?.sillHeightM ?? 0.9).toFixed(2)}m`
                            : '';
                        const badgeText = `${item.memberMark ? `${item.memberMark} · ` : ''}${
                          isOpenLin
                            ? `${metrics.rawLengthM.toFixed(2)}m${sillStr}`
                            : `${metrics.perimeterM.toFixed(2)}m`
                        }`;
                        const badgeW = Math.max(88, badgeText.length * 6.4 + 14);
                        return (
                          <g
                            transform={`translate(${mid.x}, ${mid.y - 14 * invScale}) scale(${invScale})`}
                          >
                            <rect
                              x={-badgeW / 2}
                              y={-10}
                              width={badgeW}
                              height={18}
                              rx={3}
                              fill="#0F172A"
                            />
                            <text
                              x={0}
                              y={3}
                              textAnchor="middle"
                              fill={isOpenLin ? '#FCD34D' : '#FFFFFF'}
                              fontSize={10}
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {badgeText}
                            </text>
                          </g>
                        );
                      })()}
                      {isSelected &&
                        item.points.map((pt, idx) => {
                          const nextPt = idx < item.points.length - 1 ? item.points[idx + 1] : null;
                          const segMid = nextPt
                            ? { x: (pt.x + nextPt.x) / 2, y: (pt.y + nextPt.y) / 2 }
                            : null;
                          return (
                            <React.Fragment key={idx}>
                              {segMid && (
                                <circle
                                  cx={segMid.x}
                                  cy={segMid.y}
                                  r={4 * invScale}
                                  fill={color}
                                  fillOpacity={0.75}
                                  stroke="#FFFFFF"
                                  strokeWidth={1.5 * invScale}
                                />
                              )}
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={5.5 * invScale}
                                fill="#FFFFFF"
                                stroke={color}
                                strokeWidth={2.5 * invScale}
                              />
                            </React.Fragment>
                          );
                        })}
                    </g>
                  );
                }

                // Numbered Count Stamp + ETABS Scaled Structural Column / Footing / Opening Section
                const pin = item.points[0];
                if (!pin) return null;
                const countOrder =
                  sheetItems
                    .filter(
                      (si) =>
                        si.geometryType === 'count' &&
                        si.classificationId === item.classificationId
                    )
                    .findIndex((si) => si.id === item.id) + 1;
                const stampBadge = item.memberMark
                  ? item.memberMark.slice(0, 4)
                  : String(countOrder || 1);

                const isCol = item.componentType === 'column';
                const isFoot = item.componentType === 'footing';
                const isDoorStamp = item.componentType === 'door';
                const isWindowStamp = item.componentType === 'window';
                const ppmEff = sheet.pixelsPerMeter || 72;
                const secWPx =
                  isCol || isFoot
                    ? Math.max(
                        12 * invScale,
                        ((item.dimensions?.widthMm ? item.dimensions.widthMm / 1000 : isFoot ? 1.5 : 0.3) *
                          ppmEff)
                      )
                    : 0;
                const secLPx =
                  isCol || isFoot
                    ? Math.max(
                        12 * invScale,
                        ((item.dimensions?.thicknessMm && isCol
                          ? item.dimensions.thicknessMm / 1000
                          : item.dimensions?.depthMm && isFoot
                          ? item.dimensions.depthMm / 1000
                          : isFoot
                          ? 1.5
                          : 0.3) *
                          ppmEff)
                      )
                    : 0;
                const openSpanM =
                  (item.dimensions?.openingWidthM && item.dimensions.openingWidthM > 0
                    ? item.dimensions.openingWidthM
                    : undefined) ??
                  (item.dimensions?.widthMm && item.dimensions.widthMm > 0
                    ? item.dimensions.widthMm / 1000
                    : undefined) ??
                  (isDoorStamp ? 0.9 : 1.5);
                const openSpanPx = Math.max(18 * invScale, openSpanM * ppmEff);

                return (
                  <g key={item.id}>
                    {item.box && (
                      <rect
                        x={item.box[0]}
                        y={item.box[1]}
                        width={Math.max(4, item.box[2] - item.box[0])}
                        height={Math.max(4, item.box[3] - item.box[1])}
                        fill={color}
                        fillOpacity={isSelected ? 0.25 : 0.12}
                        stroke={color}
                        strokeWidth={(isSelected ? 2.5 : 1.5) * invScale}
                        strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      />
                    )}
                    {(isCol || isFoot) ? (
                      <g>
                        <rect
                          x={pin.x - secWPx / 2}
                          y={pin.y - secLPx / 2}
                          width={secWPx}
                          height={secLPx}
                          fill={color}
                          fillOpacity={isFoot ? (isSelected ? 0.32 : 0.18) : isSelected ? 0.85 : 0.68}
                          stroke={isSelected ? '#0F172A' : color}
                          strokeWidth={(isSelected ? 2.5 : 1.5) * invScale}
                          strokeDasharray={isFoot ? `${5 * invScale} ${3 * invScale}` : undefined}
                        />
                        {isFoot && (
                          <>
                            <line
                              x1={pin.x - secWPx / 2}
                              y1={pin.y - secLPx / 2}
                              x2={pin.x + secWPx / 2}
                              y2={pin.y + secLPx / 2}
                              stroke={color}
                              strokeWidth={1 * invScale}
                              strokeOpacity={0.65}
                            />
                            <line
                              x1={pin.x + secWPx / 2}
                              y1={pin.y - secLPx / 2}
                              x2={pin.x - secWPx / 2}
                              y2={pin.y + secLPx / 2}
                              stroke={color}
                              strokeWidth={1 * invScale}
                              strokeOpacity={0.65}
                            />
                          </>
                        )}
                        <g transform={`translate(${pin.x}, ${pin.y - secLPx / 2 - 11 * invScale}) scale(${invScale})`}>
                          <rect x={-22} y={-9} width={44} height={16} rx={3} fill={isSelected ? '#0F172A' : color} />
                          <text
                            x={0}
                            y={2.5}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize={9}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {stampBadge}
                          </text>
                        </g>
                      </g>
                    ) : isDoorStamp || isWindowStamp ? (
                      <g>
                        {isDoorStamp ? (
                          <g>
                            <line
                              x1={pin.x - openSpanPx / 2}
                              y1={pin.y}
                              x2={pin.x - openSpanPx / 2}
                              y2={pin.y - openSpanPx}
                              stroke={color}
                              strokeWidth={(isSelected ? 2.6 : 1.8) * invScale}
                            />
                            <path
                              d={`M ${pin.x - openSpanPx / 2} ${pin.y - openSpanPx} A ${openSpanPx} ${openSpanPx} 0 0 1 ${pin.x + openSpanPx / 2} ${pin.y}`}
                              fill={color}
                              fillOpacity={isSelected ? 0.16 : 0.08}
                              stroke={color}
                              strokeWidth={1.3 * invScale}
                              strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                            />
                            <line
                              x1={pin.x - openSpanPx / 2}
                              y1={pin.y}
                              x2={pin.x + openSpanPx / 2}
                              y2={pin.y}
                              stroke={color}
                              strokeWidth={1.2 * invScale}
                              strokeOpacity={0.5}
                            />
                          </g>
                        ) : (
                          <g>
                            <rect
                              x={pin.x - openSpanPx / 2}
                              y={pin.y - 4 * invScale}
                              width={openSpanPx}
                              height={8 * invScale}
                              fill="#E0F2FE"
                              fillOpacity={0.85}
                              stroke={color}
                              strokeWidth={(isSelected ? 2.4 : 1.6) * invScale}
                            />
                            <line
                              x1={pin.x - openSpanPx / 2}
                              y1={pin.y}
                              x2={pin.x + openSpanPx / 2}
                              y2={pin.y}
                              stroke={color}
                              strokeWidth={1.1 * invScale}
                            />
                          </g>
                        )}
                        <g transform={`translate(${pin.x}, ${pin.y}) scale(${invScale})`}>
                          <rect
                            x={-16}
                            y={-9}
                            width={32}
                            height={18}
                            rx={3}
                            fill={isSelected ? '#0F172A' : color}
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                          <text
                            x={0}
                            y={3}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize={9}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {stampBadge}
                          </text>
                        </g>
                      </g>
                    ) : (
                      <g transform={`translate(${pin.x}, ${pin.y}) scale(${invScale})`}>
                        <circle
                          cx={0}
                          cy={0}
                          r={isSelected ? 12 : 10}
                          fill={color}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                        <text
                          x={0}
                          y={3.5}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={stampBadge.length > 2 ? 8 : 9.5}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {stampBadge}
                        </text>
                        {isSelected && (
                          <g transform="translate(0, -20)">
                            <rect x={-60} y={-11} width={120} height={18} rx={3} fill="#0F172A" />
                            <text
                              x={0}
                              y={1}
                              textAnchor="middle"
                              fill="#FFFFFF"
                              fontSize={10}
                              fontWeight={500}
                            >
                              {item.label.length > 20 ? `${item.label.slice(0, 19)}…` : item.label}
                            </text>
                          </g>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Persistent CAD Tape Dimension Lines */}
              {activeMeasureLines.map((m) => {
                const distPx = distanceBetween(m.p1, m.p2);
                const label = sheet.pixelsPerMeter
                  ? `${(distPx / sheet.pixelsPerMeter).toFixed(2)} m`
                  : `${Math.round(distPx)} px`;
                const mid = { x: (m.p1.x + m.p2.x) / 2, y: (m.p1.y + m.p2.y) / 2 };
                const invScale = 1 / transform.scale;
                return (
                  <g key={m.id}>
                    <line
                      x1={m.p1.x}
                      y1={m.p1.y}
                      x2={m.p2.x}
                      y2={m.p2.y}
                      stroke="#0EA5E9"
                      strokeWidth={2 * invScale}
                      strokeDasharray={`${5 * invScale} ${3 * invScale}`}
                    />
                    <circle cx={m.p1.x} cy={m.p1.y} r={3.5 * invScale} fill="#0EA5E9" />
                    <circle cx={m.p2.x} cy={m.p2.y} r={3.5 * invScale} fill="#0EA5E9" />
                    <g transform={`translate(${mid.x}, ${mid.y - 11 * invScale}) scale(${invScale})`}>
                      <rect x={-30} y={-9} width={60} height={17} rx={3} fill="#0369A1" />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {label}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Active CAD Tape Preview */}
              {tool === 'measure' && measureStart && cursorSheetPt && (
                <line
                  x1={measureStart.x}
                  y1={measureStart.y}
                  x2={cursorSheetPt.x}
                  y2={cursorSheetPt.y}
                  stroke="#0EA5E9"
                  strokeWidth={2 / transform.scale}
                  strokeDasharray={`${5 / transform.scale} ${3 / transform.scale}`}
                />
              )}

              {/* Calibration Line Preview */}
              {calPts.length > 0 && (
                <g>
                  <line
                    x1={calPts[0].x}
                    y1={calPts[0].y}
                    x2={calPts[1] ? calPts[1].x : cursorSheetPt?.x ?? calPts[0].x}
                    y2={calPts[1] ? calPts[1].y : cursorSheetPt?.y ?? calPts[0].y}
                    stroke="#DC2626"
                    strokeWidth={2.5 / transform.scale}
                    strokeDasharray={`${6 / transform.scale} ${4 / transform.scale}`}
                  />
                  {calPts.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={6 / transform.scale}
                      fill="#DC2626"
                      stroke="#FFFFFF"
                      strokeWidth={2 / transform.scale}
                    />
                  ))}
                </g>
              )}

              {/* Active Rectangle Preview */}
              {tool === 'rectangle' && rectStart && cursorSheetPt && (
                <polygon
                  points={createRectanglePolygonPoints(rectStart, cursorSheetPt)
                    .map((p) => `${p.x},${p.y}`)
                    .join(' ')}
                  fill={activeCls?.color || '#2563EB'}
                  fillOpacity={0.18}
                  stroke={activeCls?.color || '#2563EB'}
                  strokeWidth={2.5 / transform.scale}
                  strokeDasharray={`${5 / transform.scale} ${4 / transform.scale}`}
                />
              )}

              {/* Active Circle Preview */}
              {tool === 'circle' && circleCenter && cursorSheetPt && (
                <g>
                  <circle
                    cx={circleCenter.x}
                    cy={circleCenter.y}
                    r={distanceBetween(circleCenter, cursorSheetPt)}
                    fill={activeCls?.color || '#2563EB'}
                    fillOpacity={0.18}
                    stroke={activeCls?.color || '#2563EB'}
                    strokeWidth={2.5 / transform.scale}
                    strokeDasharray={`${5 / transform.scale} ${4 / transform.scale}`}
                  />
                  <line
                    x1={circleCenter.x}
                    y1={circleCenter.y}
                    x2={cursorSheetPt.x}
                    y2={cursorSheetPt.y}
                    stroke={activeCls?.color || '#2563EB'}
                    strokeWidth={1.5 / transform.scale}
                    strokeDasharray={`${4 / transform.scale} ${3 / transform.scale}`}
                  />
                </g>
              )}

              {/* Active Draft Polygon / Linear Preview */}
              {draftPoints.length > 0 && (
                <g>
                  <polyline
                    points={[
                      ...draftPoints,
                      ...(cursorSheetPt ? [cursorSheetPt] : []),
                    ]
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ')}
                    fill={tool === 'polygon' ? activeCls?.color || '#2563EB' : 'none'}
                    fillOpacity={tool === 'polygon' ? 0.16 : 0}
                    stroke={activeCls?.color || '#2563EB'}
                    strokeWidth={2.5 / transform.scale}
                    strokeDasharray={`${5 / transform.scale} ${4 / transform.scale}`}
                  />
                  {draftPoints.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.x}
                      cy={p.y}
                      r={(idx === 0 && tool === 'polygon' ? 6.5 : 4.5) / transform.scale}
                      fill={idx === 0 ? '#FFFFFF' : activeCls?.color || '#2563EB'}
                      stroke={activeCls?.color || '#2563EB'}
                      strokeWidth={2 / transform.scale}
                    />
                  ))}
                </g>
              )}

              {/* Authentic AutoCAD Full-Viewport Crosshair Cursor with Central Pickbox */}
              {showCrosshair && cursorSheetPt && tool !== 'pan' && !spacePressed && !hoveredGridAxis && (
                <g>
                  <line
                    x1={cursorSheetPt.x}
                    y1={-5000}
                    x2={cursorSheetPt.x}
                    y2={sheet.height + 5000}
                    stroke={
                      sheetViewMode === 'blueprint' || cachedCadDrawing
                        ? 'rgba(226, 232, 240, 0.58)'
                        : 'rgba(15, 23, 42, 0.42)'
                    }
                    strokeWidth={0.9 / transform.scale}
                  />
                  <line
                    x1={-5000}
                    y1={cursorSheetPt.y}
                    x2={sheet.width + 5000}
                    y2={cursorSheetPt.y}
                    stroke={
                      sheetViewMode === 'blueprint' || cachedCadDrawing
                        ? 'rgba(226, 232, 240, 0.58)'
                        : 'rgba(15, 23, 42, 0.42)'
                    }
                    strokeWidth={0.9 / transform.scale}
                  />
                  <rect
                    x={cursorSheetPt.x - 4.5 / transform.scale}
                    y={cursorSheetPt.y - 4.5 / transform.scale}
                    width={9 / transform.scale}
                    height={9 / transform.scale}
                    fill="none"
                    stroke={
                      sheetViewMode === 'blueprint' || cachedCadDrawing
                        ? 'rgba(248, 250, 252, 0.85)'
                        : '#0F172A'
                    }
                    strokeWidth={1.15 / transform.scale}
                  />
                </g>
              )}

              {/* Live Cursor CAD Dimension & Angle Tag while drawing segment */}
              {liveSegmentHud && cursorSheetPt && (
                <g
                  transform={`translate(${cursorSheetPt.x + 14 / transform.scale}, ${
                    cursorSheetPt.y - 16 / transform.scale
                  }) scale(${1 / transform.scale})`}
                >
                  <rect x={0} y={-14} width={116} height={20} rx={3} fill="rgba(15, 23, 42, 0.9)" />
                  <text
                    x={6}
                    y={0}
                    fill="#F8FAFC"
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {liveSegmentHud.distM !== null
                      ? `${liveSegmentHud.distM.toFixed(2)}m`
                      : `${Math.round(liveSegmentHud.distPx)}px`}{' '}
                    ∠{liveSegmentHud.angle.toFixed(0)}°
                  </text>
                </g>
              )}

              {/* ETABS Quick-Draw Grid Span Hover Preview */}
              {tool === 'quick-beam' && hoveredGridSpan && (
                <g>
                  <line
                    x1={hoveredGridSpan.p1.x}
                    y1={hoveredGridSpan.p1.y}
                    x2={hoveredGridSpan.p2.x}
                    y2={hoveredGridSpan.p2.y}
                    stroke="#E11D48"
                    strokeWidth={8 / transform.scale}
                    strokeOpacity={0.45}
                  />
                  <line
                    x1={hoveredGridSpan.p1.x}
                    y1={hoveredGridSpan.p1.y}
                    x2={hoveredGridSpan.p2.x}
                    y2={hoveredGridSpan.p2.y}
                    stroke="#E11D48"
                    strokeWidth={2.5 / transform.scale}
                  />
                  <g
                    transform={`translate(${(hoveredGridSpan.p1.x + hoveredGridSpan.p2.x) / 2}, ${
                      (hoveredGridSpan.p1.y + hoveredGridSpan.p2.y) / 2 - 18 / transform.scale
                    }) scale(${1 / transform.scale})`}
                  >
                    <rect x={-58} y={-11} width={116} height={20} rx={3} fill="#BE123C" />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {hoveredGridSpan.fromLabel}–{hoveredGridSpan.toLabel} · {hoveredGridSpan.lengthM.toFixed(2)}m
                    </text>
                  </g>
                </g>
              )}

              {/* ETABS Quick-Draw Grid Bay Hover Preview */}
              {tool === 'quick-area' && hoveredGridBay && (
                <g>
                  <polygon
                    points={hoveredGridBay.corners.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="#2563EB"
                    fillOpacity={0.22}
                    stroke="#2563EB"
                    strokeWidth={2.5 / transform.scale}
                    strokeDasharray={`${6 / transform.scale} ${3 / transform.scale}`}
                  />
                  <g
                    transform={`translate(${polygonCentroid(hoveredGridBay.corners).x}, ${
                      polygonCentroid(hoveredGridBay.corners).y
                    }) scale(${1 / transform.scale})`}
                  >
                    <rect x={-64} y={-14} width={128} height={28} rx={4} fill="#1E3A8A" />
                    <text
                      x={0}
                      y={-1}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={600}
                    >
                      {hoveredGridBay.label}
                    </text>
                    <text
                      x={0}
                      y={10}
                      textAnchor="middle"
                      fill="#93C5FD"
                      fontSize={9.5}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {hoveredGridBay.widthM.toFixed(2)}×{hoveredGridBay.heightM.toFixed(2)}m · {hoveredGridBay.areaM2.toFixed(1)}m²
                    </text>
                  </g>
                </g>
              )}

              {/* ETABS Batch Column / Footing Selection Marquee */}
              {tool === 'count' && countMarqueeStart && cursorSheetPt && (
                <g>
                  <polygon
                    points={createRectanglePolygonPoints(countMarqueeStart, cursorSheetPt)
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ')}
                    fill="rgba(220, 38, 38, 0.12)"
                    stroke="#DC2626"
                    strokeWidth={2 / transform.scale}
                    strokeDasharray={`${5 / transform.scale} ${3 / transform.scale}`}
                  />
                  {computedGrid &&
                    findGridIntersectionsInBox(countMarqueeStart, cursorSheetPt, computedGrid).map((inter) => (
                      <circle
                        key={inter.key}
                        cx={inter.point.x}
                        cy={inter.point.y}
                        r={8 / transform.scale}
                        fill="#DC2626"
                        fillOpacity={0.35}
                        stroke="#DC2626"
                        strokeWidth={2 / transform.scale}
                      />
                    ))}
                </g>
              )}

              {/* ETABS Interactive First-Grid (XY) & Draw Grid Previews */}
              {gridDrawState && cursorSheetPt && sheet && (() => {
                const invScale = 1 / transform.scale;
                const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 72;

                if (gridDrawState.step === 'pick-origin') {
                  return (
                    <g transform={`translate(${cursorSheetPt.x}, ${cursorSheetPt.y}) scale(${invScale})`}>
                      <circle cx={0} cy={0} r={11} fill="rgba(2, 132, 199, 0.22)" stroke="#0284C7" strokeWidth={2} />
                      <line x1={-16} y1={0} x2={16} y2={0} stroke="#0284C7" strokeWidth={1.5} />
                      <line x1={0} y1={-16} x2={0} y2={16} stroke="#0284C7" strokeWidth={1.5} />
                      <rect x={14} y={-24} width={76} height={18} rx={3} fill="#0F172A" />
                      <text x={52} y={-11.5} textAnchor="middle" fill="#38BDF8" fontSize={10} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                        A-1 Origin
                      </text>
                    </g>
                  );
                }

                if (gridDrawState.step === 'pick-x') {
                  const frame = resolveFirstGridXYFrame(
                    gridDrawState.origin,
                    cursorSheetPt,
                    null,
                    sheet.pixelsPerMeter
                  );
                  const rayLen = Math.max(240, distanceBetween(gridDrawState.origin, cursorSheetPt) + 90 * invScale);
                  const dir = frame?.xDir || { x: 1, y: 0 };
                  const rayEnd = {
                    x: gridDrawState.origin.x + dir.x * rayLen,
                    y: gridDrawState.origin.y + dir.y * rayLen,
                  };
                  const xDistM = distanceBetween(gridDrawState.origin, cursorSheetPt) / ppm;
                  const angle = frame ? frame.rotationDeg : 0;

                  return (
                    <g>
                      <line
                        x1={gridDrawState.origin.x}
                        y1={gridDrawState.origin.y}
                        x2={rayEnd.x}
                        y2={rayEnd.y}
                        stroke="#0284C7"
                        strokeWidth={1.5 * invScale}
                        strokeDasharray={`${10 * invScale} ${4 * invScale} ${3 * invScale} ${4 * invScale}`}
                      />
                      <line
                        x1={gridDrawState.origin.x}
                        y1={gridDrawState.origin.y}
                        x2={cursorSheetPt.x}
                        y2={cursorSheetPt.y}
                        stroke="#2563EB"
                        strokeWidth={2.5 * invScale}
                      />
                      <g transform={`translate(${gridDrawState.origin.x}, ${gridDrawState.origin.y}) scale(${invScale})`}>
                        <circle cx={0} cy={0} r={11} fill="#0F172A" stroke="#38BDF8" strokeWidth={2} />
                        <text x={0} y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                          A-1
                        </text>
                      </g>
                      <g transform={`translate(${cursorSheetPt.x}, ${cursorSheetPt.y}) scale(${invScale})`}>
                        <circle cx={0} cy={0} r={10} fill="#2563EB" stroke="#FFFFFF" strokeWidth={1.75} />
                        <text x={0} y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                          B-1
                        </text>
                        <rect x={14} y={-24} width={132} height={19} rx={3} fill="#0F172A" />
                        <text x={80} y={-11} textAnchor="middle" fill="#F8FAFC" fontSize={10} fontWeight={600} fontFamily="JetBrains Mono, monospace">
                          +X: {xDistM.toFixed(2)}m ∠{angle.toFixed(1)}°
                        </text>
                      </g>
                    </g>
                  );
                }

                if (gridDrawState.step === 'pick-y') {
                  const frame = resolveFirstGridXYFrame(
                    gridDrawState.origin,
                    gridDrawState.xTarget,
                    cursorSheetPt,
                    sheet.pixelsPerMeter
                  );
                  if (!frame) return null;
                  const polyPts = [
                    frame.origin,
                    frame.xPoint,
                    frame.oppositeCorner,
                    frame.yOrthoPoint,
                  ]
                    .map((p) => `${p.x},${p.y}`)
                    .join(' ');
                  const yMid = {
                    x: (frame.origin.x + frame.yOrthoPoint.x) / 2,
                    y: (frame.origin.y + frame.yOrthoPoint.y) / 2,
                  };

                  return (
                    <g>
                      <polygon
                        points={polyPts}
                        fill="rgba(14, 165, 233, 0.14)"
                        stroke="#0284C7"
                        strokeWidth={2 * invScale}
                        strokeDasharray={`${8 * invScale} ${4 * invScale}`}
                      />
                      <line
                        x1={frame.origin.x}
                        y1={frame.origin.y}
                        x2={frame.xPoint.x}
                        y2={frame.xPoint.y}
                        stroke="#2563EB"
                        strokeWidth={2.5 * invScale}
                      />
                      <line
                        x1={frame.origin.x}
                        y1={frame.origin.y}
                        x2={frame.yOrthoPoint.x}
                        y2={frame.yOrthoPoint.y}
                        stroke="#0D9488"
                        strokeWidth={2.5 * invScale}
                      />
                      {[
                        { pt: frame.origin, lbl: 'A-1', bg: '#0F172A' },
                        { pt: frame.xPoint, lbl: 'B-1', bg: '#2563EB' },
                        { pt: frame.yOrthoPoint, lbl: 'A-2', bg: '#0D9488' },
                        { pt: frame.oppositeCorner, lbl: 'B-2', bg: '#0284C7' },
                      ].map((n) => (
                        <g key={n.lbl} transform={`translate(${n.pt.x}, ${n.pt.y}) scale(${invScale})`}>
                          <circle cx={0} cy={0} r={10} fill={n.bg} stroke="#FFFFFF" strokeWidth={1.75} />
                          <text x={0} y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize={9} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                            {n.lbl}
                          </text>
                        </g>
                      ))}
                      <g transform={`translate(${yMid.x}, ${yMid.y}) scale(${invScale})`}>
                        <rect x={-64} y={-10} width={128} height={20} rx={3} fill="#0F172A" />
                        <text x={0} y={3.5} textAnchor="middle" fill="#5EEAD4" fontSize={10} fontWeight={600} fontFamily="JetBrains Mono, monospace">
                          Y: {frame.ySpacingM.toFixed(2)}m {frame.yInvert ? '(Up)' : '(Down)'}
                        </text>
                      </g>
                    </g>
                  );
                }

                if (gridDrawState.step === 'extend-grid' && gridExtendPreview) {
                  const midDim = {
                    x: (gridExtendPreview.prevAnchor.x + gridExtendPreview.newAnchor.x) / 2,
                    y: (gridExtendPreview.prevAnchor.y + gridExtendPreview.newAnchor.y) / 2,
                  };
                  return (
                    <g>
                      <line
                        x1={gridExtendPreview.p1.x}
                        y1={gridExtendPreview.p1.y}
                        x2={gridExtendPreview.p2.x}
                        y2={gridExtendPreview.p2.y}
                        stroke="#0EA5E9"
                        strokeWidth={2 * invScale}
                        strokeDasharray={`${8 * invScale} ${4 * invScale}`}
                      />
                      <line
                        x1={gridExtendPreview.prevAnchor.x}
                        y1={gridExtendPreview.prevAnchor.y}
                        x2={gridExtendPreview.newAnchor.x}
                        y2={gridExtendPreview.newAnchor.y}
                        stroke="#F59E0B"
                        strokeWidth={1.75 * invScale}
                      />
                      <g transform={`translate(${gridExtendPreview.bubblePoint.x}, ${gridExtendPreview.bubblePoint.y}) scale(${invScale})`}>
                        <circle cx={0} cy={0} r={13} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={2} />
                        <text x={0} y={4} textAnchor="middle" fill="#FFFFFF" fontSize={11} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                          +{gridExtendPreview.nextLabel}
                        </text>
                      </g>
                      <g transform={`translate(${midDim.x}, ${midDim.y}) scale(${invScale})`}>
                        <rect x={-36} y={-10} width={72} height={19} rx={3} fill="#0F172A" stroke="#F59E0B" strokeWidth={0.9} />
                        <text x={0} y={3.5} textAnchor="middle" fill="#FDE68A" fontSize={10} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                          {gridExtendPreview.spacingM.toFixed(2)}m
                        </text>
                      </g>
                    </g>
                  );
                }

                return null;
              })()}

              {/* Active CAD OSNAP & ETABS Grid Snap Reticle */}
              {snapTarget && (
                <g
                  transform={`translate(${snapTarget.point.x}, ${snapTarget.point.y}) scale(${
                    1 / transform.scale
                  })`}
                >
                  {snapTarget.kind === 'grid-intersection' ? (
                    <>
                      <circle
                        cx={0}
                        cy={0}
                        r={9}
                        fill="rgba(225, 29, 72, 0.16)"
                        stroke="#E11D48"
                        strokeWidth={2}
                      />
                      <line x1={-12} y1={0} x2={12} y2={0} stroke="#E11D48" strokeWidth={1.5} />
                      <line x1={0} y1={-12} x2={0} y2={12} stroke="#E11D48" strokeWidth={1.5} />
                    </>
                  ) : snapTarget.kind === 'grid-line' ? (
                    <rect
                      x={-5.5}
                      y={-5.5}
                      width={11}
                      height={11}
                      transform="rotate(45)"
                      fill="rgba(2, 132, 199, 0.25)"
                      stroke="#0284C7"
                      strokeWidth={2}
                    />
                  ) : snapTarget.kind === 'midpoint' ? (
                    <polygon
                      points="0,-7 6,5 -6,5"
                      fill="rgba(14, 165, 233, 0.28)"
                      stroke="#0284C7"
                      strokeWidth={2}
                    />
                  ) : snapTarget.kind === 'edge' ? (
                    <rect
                      x={-5}
                      y={-5}
                      width={10}
                      height={10}
                      transform="rotate(45)"
                      fill="rgba(16, 185, 129, 0.25)"
                      stroke="#059669"
                      strokeWidth={2}
                    />
                  ) : snapTarget.kind === 'vertex' ? (
                    <rect
                      x={-5.5}
                      y={-5.5}
                      width={11}
                      height={11}
                      fill="rgba(37, 99, 235, 0.2)"
                      stroke="#2563EB"
                      strokeWidth={2}
                    />
                  ) : (
                    <circle
                      cx={0}
                      cy={0}
                      r={7}
                      fill="rgba(16, 185, 129, 0.25)"
                      stroke="#059669"
                      strokeWidth={2}
                    />
                  )}
                </g>
              )}
              {/* Live CAD Line & Arc Draft Preview */}
              {tool === 'cad-line' && cadLineStart && cursorSheetPt && (
                <line
                  x1={cadLineStart.x}
                  y1={cadLineStart.y}
                  x2={cursorSheetPt.x}
                  y2={cursorSheetPt.y}
                  stroke="#38BDF8"
                  strokeWidth={2 / transform.scale}
                  strokeDasharray={`${6 / transform.scale} ${3 / transform.scale}`}
                />
              )}
              {tool === 'cad-arc' && cadArcPts.length > 0 && cursorSheetPt && (
                <g>
                  {cadArcPts.length === 1 ? (
                    <line
                      x1={cadArcPts[0].x}
                      y1={cadArcPts[0].y}
                      x2={cursorSheetPt.x}
                      y2={cursorSheetPt.y}
                      stroke="#38BDF8"
                      strokeWidth={2 / transform.scale}
                      strokeDasharray={`${6 / transform.scale} ${3 / transform.scale}`}
                    />
                  ) : (
                    <polyline
                      points={sampleThreePointArc(cadArcPts[0], cadArcPts[1], cursorSheetPt, 24)
                        .map((p) => `${p.x},${p.y}`)
                        .join(' ')}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth={2 / transform.scale}
                      strokeDasharray={`${6 / transform.scale} ${3 / transform.scale}`}
                    />
                  )}
                </g>
              )}
            </svg>
            </div>
          </>
        )}

        {/* CAD Layer Properties Manager Drawer */}
        {sheet && showCadLayerPanel && (
          <CadLayerPanel
            layers={cadLayerList}
            activeLayer={activeCadLayer}
            onSelectActiveLayer={(name) =>
              setActiveCadLayerBySheet((prev) => ({ ...prev, [sheet.id]: name }))
            }
            onToggleHidden={(name) =>
              setHiddenLayersBySheet((prev) => {
                const cur = new Set(prev[sheet.id] || []);
                if (cur.has(name)) cur.delete(name);
                else cur.add(name);
                return { ...prev, [sheet.id]: Array.from(cur) };
              })
            }
            onToggleLocked={(name) =>
              setLockedLayersBySheet((prev) => {
                const cur = new Set(prev[sheet.id] || []);
                if (cur.has(name)) cur.delete(name);
                else cur.add(name);
                return { ...prev, [sheet.id]: Array.from(cur) };
              })
            }
            onIsolateLayer={(name) => {
              const allOthers = cadLayerList.filter((l) => l.name !== name).map((l) => l.name);
              setHiddenLayersBySheet((prev) => ({ ...prev, [sheet.id]: allOthers }));
              setActiveCadLayerBySheet((prev) => ({ ...prev, [sheet.id]: name }));
            }}
            onShowAllLayers={() =>
              setHiddenLayersBySheet((prev) => ({ ...prev, [sheet.id]: [] }))
            }
            onChangeLayerColor={(name, color) => {
              setLayerColorOverridesBySheet((prev) => ({
                ...prev,
                [sheet.id]: { ...(prev[sheet.id] || {}), [name]: color },
              }));
              mutateSheetCadEntities(
                (cad) => ({
                  entities: cad.entities,
                  layerColors: { ...cad.layerColors, [name]: color },
                }),
                false
              );
            }}
            onAddLayer={(name, color) => {
              mutateSheetCadEntities(
                (cad) => ({
                  entities: cad.entities,
                  layerColors: { ...cad.layerColors, [name]: color },
                }),
                false
              );
              setActiveCadLayerBySheet((prev) => ({ ...prev, [sheet.id]: name }));
            }}
            onDeleteLayer={(name) => {
              mutateSheetCadEntities((cad) => {
                const nextColors = { ...cad.layerColors };
                delete nextColors[name];
                return {
                  entities: cad.entities.filter((e) => e.layer !== name),
                  layerColors: nextColors,
                };
              });
              setSelectedCadEntityIndex(null);
            }}
            onClose={() => setShowCadLayerPanel(false)}
          />
        )}

        {/* Selected CAD Entity Inspector (View + Edit + Modify) */}
        {sheet && selectedCadEntity && selectedCadEntityIndex !== null && (
          <CadEntityInspector
            entity={selectedCadEntity}
            metrics={selectedCadEntityMetrics}
            availableLayers={Array.from(new Set(['0', ...cadLayerList.map((l) => l.name)]))}
            onChangeLayer={(layer) =>
              mutateSheetCadEntities((cad) => ({
                entities: cad.entities.map((e, i) =>
                  i === selectedCadEntityIndex ? { ...e, layer } : e
                ),
              }))
            }
            onChangeColor={(color) =>
              mutateSheetCadEntities((cad) => ({
                entities: cad.entities.map((e, i) =>
                  i === selectedCadEntityIndex ? { ...e, color } : e
                ),
              }))
            }
            onChangeText={(text) =>
              mutateSheetCadEntities((cad) => ({
                entities: cad.entities.map((e, i) =>
                  i === selectedCadEntityIndex && e.kind === 'text' ? { ...e, text } : e
                ),
              }), false)
            }
            onMove={(dxM, dyM) => handleExecuteCadCommand('MOVE', `${dxM},${dyM}`)}
            onRotate={(deg) => handleExecuteCadCommand('ROTATE', String(deg))}
            onScale={(factor) => handleExecuteCadCommand('SCALE', String(factor))}
            onMirror={(axis) => handleExecuteCadCommand('MIRROR', axis)}
            onOffset={(distM) => handleExecuteCadCommand('OFFSET', String(distM))}
            onCopy={() => handleExecuteCadCommand('COPY')}
            onExplode={() => handleExecuteCadCommand('EXPLODE')}
            onDelete={() => handleExecuteCadCommand('ERASE')}
            onClose={() => setSelectedCadEntityIndex(null)}
          />
        )}

        {/* CAD Text Insertion Prompt */}
        {cadTextPrompt && sheet && (
          <div
            className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setCadTextPrompt(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const text = cadTextPrompt.text.trim();
                const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 60;
                const heightPx = Math.max(8, (parseFloat(cadTextPrompt.heightM) || 0.35) * ppm);
                if (text) {
                  const col =
                    layerColorOverrides[activeCadLayer] ||
                    cachedCadDrawing?.layerColors[activeCadLayer] ||
                    '#0F172A';
                  mutateSheetCadEntities((cad) => ({
                    entities: [
                      ...cad.entities,
                      {
                        kind: 'text',
                        layer: activeCadLayer,
                        color: col,
                        text,
                        pos: cadTextPrompt.pt,
                        heightPx,
                        rotationDeg: 0,
                      },
                    ],
                    layerColors: { ...cad.layerColors, [activeCadLayer]: col },
                  }));
                  setCmdMessage(`TEXT "${text}" added on layer ${activeCadLayer}`);
                }
                setCadTextPrompt(null);
                onChangeTool('select');
              }}
              className="w-80 bg-[#1C2026] border border-[#38414F] rounded-lg shadow-2xl p-4 space-y-3 text-xs text-slate-200"
            >
              <div className="font-semibold text-white">Place CAD Text Note</div>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">Text</span>
                <input
                  type="text"
                  autoFocus
                  value={cadTextPrompt.text}
                  onChange={(e) => setCadTextPrompt({ ...cadTextPrompt, text: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-[#12151A] border border-[#343C48] rounded text-white outline-none focus:border-sky-500"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">Text Height (meters)</span>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={cadTextPrompt.heightM}
                  onChange={(e) => setCadTextPrompt({ ...cadTextPrompt, heightM: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-[#12151A] border border-[#343C48] rounded text-white font-mono-tabular outline-none focus:border-sky-500"
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCadTextPrompt(null)}
                  className="px-3 py-1.5 text-slate-300 hover:bg-[#2A3038] rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium rounded"
                >
                  Place Text
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ETABS Floating "Properties of Object" Card while Drawing */}
        {sheet &&
          (tool === 'count' ||
            tool === 'linear' ||
            tool === 'quick-beam' ||
            tool === 'polygon' ||
            tool === 'quick-area' ||
            tool === 'rectangle' ||
            tool === 'circle') && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-3 z-20 bg-[#1C2026]/95 border border-[#323842] rounded-lg shadow-2xl w-[264px] text-[11px] text-slate-200 overflow-hidden"
            >
              <div className="px-3 py-1.5 bg-[#15181C] border-b border-[#2D333C] text-white font-semibold flex items-center justify-between">
                <span>Properties of Object</span>
                <span className="font-mono-tabular text-sky-400 text-[10px]">
                  {activeSection?.markPrefix || activePreset.defaultMarkPrefix}*
                </span>
              </div>
              <div className="p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Type</span>
                  <select
                    value={activeComponentType}
                    onChange={(e) => onSelectComponentType(e.target.value as StructuralComponentType)}
                    className="w-36 px-1.5 py-1 border border-[#3B4350] rounded bg-[#14171C] text-slate-100 font-medium outline-none focus:border-[#3B82F6]"
                  >
                    {COMPONENT_PRESETS.map((p) => (
                      <option key={p.type} value={p.type}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {matchingSections.length > 0 && onSelectSectionId && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Member</span>
                    <select
                      value={activeSection?.id || ''}
                      onChange={(e) => {
                        const secId = e.target.value;
                        onSelectSectionId(secId);
                        setDraftDimsByType((prev) => {
                          const next = { ...prev };
                          delete next[activeComponentType];
                          return next;
                        });
                      }}
                      className="w-36 px-1.5 py-1 border border-[#3B4350] rounded bg-[#14171C] text-sky-300 font-medium outline-none focus:border-[#3B82F6]"
                    >
                      {matchingSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeSectionMaterial && (
                  <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-[#2A3038]">
                    <span className="text-slate-400">Material</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular text-[10px] text-slate-200">
                        {activeSectionMaterial.name} · {activeSectionMaterial.strengthMpa} MPa
                      </span>
                      {onOpenEtabsDefine && (
                        <button
                          type="button"
                          onClick={() => onOpenEtabsDefine('sections', activeSection?.id)}
                          className="text-[10px] text-sky-400 hover:text-sky-300 underline"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(activeComponentType === 'column' ||
                  activeComponentType === 'footing' ||
                  isBeamComponentType(activeComponentType) ||
                  activeComponentType === 'truss') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="block text-[10px] text-slate-400">Width b (mm)</span>
                      <input
                        type="number"
                        step={50}
                        min={50}
                        value={effectiveDraftDims.widthMm ?? 300}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isFinite(val)) return;
                          const safeVal = Math.max(10, val);
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              widthMm: safeVal,
                              overrideWidthM: safeVal / 1000,
                            },
                          }));
                        }}
                        className="w-full px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="block text-[10px] text-slate-400">
                        {activeComponentType === 'column'
                          ? 'Side t (mm)'
                          : activeComponentType === 'truss'
                          ? 'Rise h (mm)'
                          : 'Depth h (mm)'}
                      </span>
                      <input
                        type="number"
                        step={50}
                        min={100}
                        value={
                          activeComponentType === 'column'
                            ? effectiveDraftDims.thicknessMm ?? 300
                            : effectiveDraftDims.depthMm ?? 450
                        }
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isFinite(val)) return;
                          const safeVal = Math.max(10, val);
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              ...(activeComponentType === 'column'
                                ? { thicknessMm: safeVal, overrideLengthM: safeVal / 1000 }
                                : activeComponentType === 'truss'
                                ? { depthMm: safeVal, memberDepthM: safeVal / 1000, trussRiseM: safeVal / 1000 }
                                : { depthMm: safeVal, memberDepthM: safeVal / 1000 }),
                            },
                          }));
                        }}
                        className="w-full px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>
                )}

                {(activeComponentType === 'door' || activeComponentType === 'window') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="block text-[10px] text-slate-400">Open W (mm)</span>
                      <input
                        type="number"
                        step={50}
                        min={100}
                        value={
                          effectiveDraftDims.openingWidthM
                            ? Math.round(effectiveDraftDims.openingWidthM * 1000)
                            : effectiveDraftDims.widthMm ?? (activeComponentType === 'door' ? 900 : 1500)
                        }
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isFinite(val)) return;
                          const safeVal = Math.max(50, val);
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              widthMm: safeVal,
                              openingWidthM: safeVal / 1000,
                            },
                          }));
                        }}
                        className="w-full px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="block text-[10px] text-slate-400">Open H (mm)</span>
                      <input
                        type="number"
                        step={50}
                        min={100}
                        value={
                          effectiveDraftDims.openingHeightM
                            ? Math.round(effectiveDraftDims.openingHeightM * 1000)
                            : effectiveDraftDims.depthMm ?? (activeComponentType === 'door' ? 2100 : 1200)
                        }
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isFinite(val)) return;
                          const safeVal = Math.max(50, val);
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              depthMm: safeVal,
                              openingHeightM: safeVal / 1000,
                            },
                          }));
                        }}
                        className="w-full px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    {activeComponentType === 'window' && (
                      <label className="col-span-2 flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-400">Sill Elev (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={10}
                          value={effectiveDraftDims.sillHeightM ?? 0.9}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!Number.isFinite(val)) return;
                            setDraftDimsByType((prev) => ({
                              ...prev,
                              window: {
                                ...(prev.window || {}),
                                sillHeightM: Math.max(0, val),
                              },
                            }));
                          }}
                          className="w-20 px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                        />
                      </label>
                    )}
                    {activeComponentType === 'door' && (
                      <label className="col-span-2 flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-400">Swing Side</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftDimsByType((prev) => ({
                              ...prev,
                              door: {
                                ...(prev.door || {}),
                                doorFlip: !prev.door?.doorFlip,
                              },
                            }))
                          }
                          className="px-2 py-0.5 text-[10px] font-semibold border border-[#3B4350] rounded bg-[#14171C] hover:bg-[#1E242D] text-slate-100"
                        >
                          {effectiveDraftDims.doorFlip ? 'Flipped' : 'Normal'}
                        </button>
                      </label>
                    )}
                    <div className="col-span-2 text-[9px] text-amber-300/90 leading-tight">
                      Draw 2-point line on plan (jamb 1 → jamb 2). Placed at exact 3D coordinates.
                    </div>
                  </div>
                )}

                {(activeComponentType === 'truss' || activeComponentType === 'roofing') && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Roof Pitch (°)</span>
                    <input
                      type="number"
                      step={1}
                      min={0}
                      max={75}
                      value={effectiveDraftDims.roofPitchDeg ?? 18}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isFinite(val)) return;
                        setDraftDimsByType((prev) => ({
                          ...prev,
                          [activeComponentType]: {
                            ...(prev[activeComponentType] || {}),
                            roofPitchDeg: Math.max(0, Math.min(75, val)),
                          },
                        }));
                      }}
                      className="w-24 px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                )}

                {(activeComponentType === 'slab' || activeComponentType === 'footing') && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Thickness t (mm)</span>
                    <input
                      type="number"
                      step={25}
                      min={50}
                      value={effectiveDraftDims.thicknessMm ?? 150}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isFinite(val)) return;
                        const safeVal = Math.max(25, val);
                        setDraftDimsByType((prev) => ({
                          ...prev,
                          [activeComponentType]: {
                            ...(prev[activeComponentType] || {}),
                            thicknessMm: safeVal,
                            memberDepthM: safeVal / 1000,
                          },
                        }));
                      }}
                      className="w-24 px-1.5 py-0.5 font-mono-tabular border border-[#3B4350] rounded bg-[#14171C] text-slate-100 text-right outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                )}

                {activeComponentType === 'hcb-wall' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">HCB &amp; Height</span>
                    <div className="flex items-center gap-1">
                      <select
                        value={effectiveDraftDims.hcbThicknessCm ?? 20}
                        onChange={(e) =>
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              hcbThicknessCm: Number(e.target.value) as HcbThicknessCm,
                            },
                          }))
                        }
                        className="px-1.5 py-0.5 border border-[#3B4350] rounded bg-[#14171C] text-slate-100 font-mono-tabular outline-none focus:border-[#3B82F6]"
                      >
                        <option value={20}>20cm</option>
                        <option value={15}>15cm</option>
                        <option value={10}>10cm</option>
                      </select>
                      <input
                        type="number"
                        step={0.1}
                        min={0.5}
                        value={effectiveDraftDims.memberDepthM ?? 2.8}
                        onChange={(e) => {
                          const m = parseFloat(e.target.value);
                          if (!Number.isFinite(m)) return;
                          const safeM = Math.max(0.1, m);
                          setDraftDimsByType((prev) => ({
                            ...prev,
                            [activeComponentType]: {
                              ...(prev[activeComponentType] || {}),
                              memberDepthM: safeM,
                              depthMm: Math.round(safeM * 1000),
                            },
                          }));
                        }}
                        className="w-14 px-1.5 py-0.5 border border-[#3B4350] rounded bg-[#14171C] text-slate-100 font-mono-tabular text-right outline-none focus:border-[#3B82F6]"
                      />
                    </div>
                  </div>
                )}

                {!activeSectionMaterial && effectiveDraftDims.concreteGrade && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-[#2A3038]">
                    <span>Material Spec</span>
                    <span className="font-mono-tabular font-semibold text-slate-200">
                      {effectiveDraftDims.concreteGrade}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* Floating Draw-Grid HUD after First XY Grid is Assigned */}
        {sheet && gridDrawState?.step === 'extend-grid' && sheet.structuralGrid && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-white/95 border border-slate-300 rounded-xl shadow-xl px-3.5 py-2.5 flex items-center gap-3 flex-wrap text-xs max-w-[94%]"
          >
            <div className="flex items-center gap-2 pr-2 border-r border-slate-200">
              <Grid className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <div className="font-semibold text-slate-900 leading-tight">
                  XY Grid Assigned · Draw Grid Lines
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-500">
                  Origin A-1 · ∠{sheet.structuralGrid.rotationDeg.toFixed(1)}° · First Bay{' '}
                  {gridDrawState.firstXSpacingM.toFixed(2)}m × {gridDrawState.firstYSpacingM.toFixed(2)}m
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const cfg = sheet.structuralGrid;
                  if (!cfg) return;
                  const lastX = cfg.xAxes[cfg.xAxes.length - 1];
                  onUpdateSheetGrid(sheet.id, {
                    ...cfg,
                    xAxes: [
                      ...cfg.xAxes,
                      {
                        id: `gx-${Date.now()}`,
                        label: nextGridAxisLabel(cfg.xAxes, 'alpha'),
                        spacingFromPrevM: lastX?.spacingFromPrevM || gridDrawState.firstXSpacingM,
                      },
                    ],
                  });
                }}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium whitespace-nowrap"
              >
                +X Axis ({nextGridAxisLabel(sheet.structuralGrid.xAxes, 'alpha')})
              </button>
              <button
                type="button"
                onClick={() => {
                  const cfg = sheet.structuralGrid;
                  if (!cfg) return;
                  const lastY = cfg.yAxes[cfg.yAxes.length - 1];
                  onUpdateSheetGrid(sheet.id, {
                    ...cfg,
                    yAxes: [
                      ...cfg.yAxes,
                      {
                        id: `gy-${Date.now()}`,
                        label: nextGridAxisLabel(cfg.yAxes, 'numeric'),
                        spacingFromPrevM: lastY?.spacingFromPrevM || gridDrawState.firstYSpacingM,
                      },
                    ],
                  });
                }}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium whitespace-nowrap"
              >
                +Y Axis ({nextGridAxisLabel(sheet.structuralGrid.yAxes, 'numeric')})
              </button>
            </div>

            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
              <label className="flex items-center gap-1 text-[11px] text-slate-600">
                <span>X</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={gridFillXCount}
                  onChange={(e) => setGridFillXCount(Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-11 px-1 py-0.5 font-mono-tabular border border-slate-300 rounded text-center bg-white"
                />
              </label>
              <span className="text-slate-400">×</span>
              <label className="flex items-center gap-1 text-[11px] text-slate-600">
                <span>Y</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={gridFillYCount}
                  onChange={(e) => setGridFillYCount(Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-11 px-1 py-0.5 font-mono-tabular border border-slate-300 rounded text-center bg-white"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const cfg = sheet.structuralGrid;
                  if (!cfg) return;
                  const xAxes = Array.from({ length: gridFillXCount }, (_, idx) => {
                    if (cfg.xAxes[idx]) return cfg.xAxes[idx];
                    return {
                      id: `gx-${idx}-${Date.now()}`,
                      label: makeAlphabetLabel(idx),
                      spacingFromPrevM: idx === 0 ? 0 : gridDrawState.firstXSpacingM,
                    };
                  });
                  const yAxes = Array.from({ length: gridFillYCount }, (_, idx) => {
                    if (cfg.yAxes[idx]) return cfg.yAxes[idx];
                    return {
                      id: `gy-${idx}-${Date.now()}`,
                      label: String(idx + 1),
                      spacingFromPrevM: idx === 0 ? 0 : gridDrawState.firstYSpacingM,
                    };
                  });
                  onUpdateSheetGrid(sheet.id, { ...cfg, xAxes, yAxes });
                }}
                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold whitespace-nowrap"
              >
                Auto-Draw Grid
              </button>
            </div>

            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setGridDrawState(null);
                  setShowGridSetupModal(true);
                }}
                className="px-2 py-1 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded font-medium whitespace-nowrap"
              >
                Grid Table
              </button>
              <button
                type="button"
                onClick={() => {
                  setGridDrawState(null);
                  setGridExtendPreview(null);
                }}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded font-semibold whitespace-nowrap"
              >
                Finish Grid
              </button>
            </div>
          </div>
        )}

        {/* Inline C/C Bay Spacing Quick Edit Popover */}
        {editingCcTarget && sheet?.structuralGrid && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-14 left-1/2 -translate-x-1/2 z-30 bg-white border border-slate-300 rounded-lg shadow-xl p-3 w-64 text-xs"
          >
            <div className="font-semibold text-slate-900 mb-1">
              Edit Center-to-Center (C/C) Spacing
            </div>
            <p className="text-[11px] text-slate-500 mb-2">
              Bay {sheet.structuralGrid[editingCcTarget.axis][editingCcTarget.index - 1]?.label} –{' '}
              {sheet.structuralGrid[editingCcTarget.axis][editingCcTarget.index]?.label}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = parseFloat(editingCcTarget.value);
                if (!Number.isFinite(val) || val < 0.2 || !sheet.structuralGrid) return;
                const nextAxes = [...sheet.structuralGrid[editingCcTarget.axis]];
                nextAxes[editingCcTarget.index] = {
                  ...nextAxes[editingCcTarget.index],
                  spacingFromPrevM: val,
                };
                onUpdateSheetGrid(sheet.id, {
                  ...sheet.structuralGrid,
                  [editingCcTarget.axis]: nextAxes,
                });
                setEditingCcTarget(null);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                step="0.05"
                min="0.2"
                autoFocus
                value={editingCcTarget.value}
                onChange={(e) =>
                  setEditingCcTarget((prev) => (prev ? { ...prev, value: e.target.value } : prev))
                }
                className="flex-1 px-2 py-1 font-mono-tabular border border-slate-300 rounded bg-white text-right outline-none focus:border-blue-500"
              />
              <span className="text-slate-500 font-mono-tabular">m</span>
              <button
                type="submit"
                className="px-2.5 py-1 bg-blue-600 text-white rounded font-semibold"
              >
                Set
              </button>
              <button
                type="button"
                onClick={() => setEditingCcTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        {/* Calibration Distance Input Modal Overlay */}
        {calPromptDistPx !== null && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-white border border-slate-200 shadow-lg rounded-xl p-4 w-[320px]"
          >
            <h3 className="text-sm font-semibold text-slate-900">Set Real-World Distance</h3>
            <p className="text-xs text-slate-500 mt-1">
              Measured span:{' '}
              <span className="font-mono-tabular font-medium text-slate-700">
                {calPromptDistPx.toFixed(1)} px
              </span>
            </p>
            <form onSubmit={handleConfirmCalibration} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Known Length (meters)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoFocus
                  value={calInputMeters}
                  onChange={(e) => setCalInputMeters(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-md focus:border-blue-500 outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                {sheet?.structuralGrid &&
                (sheet.structuralGrid.xAxes.length >= 2 ||
                  sheet.structuralGrid.yAxes.length >= 2) ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCalPromptDistPx(null);
                      setCalPts([]);
                      onChangeTool('select');
                      setShowAxisCalModal(true);
                    }}
                    className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 underline whitespace-nowrap"
                  >
                    Axis-to-Axis Instead
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCalPromptDistPx(null);
                      setCalPts([]);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Apply Scale</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
        {/* Authentic AutoCAD ViewCube (Top-Right Compass + Clickable TOP Cube) */}
        <div
          className="absolute top-3 right-3 z-20 flex flex-col items-center gap-1 select-none pointer-events-auto"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="relative w-[78px] h-[78px] flex items-center justify-center">
            {/* Circular Compass Ring */}
            <svg viewBox="0 0 80 80" className="absolute inset-0 w-full h-full pointer-events-none">
              <circle cx="40" cy="40" r="32" fill="rgba(26, 33, 42, 0.55)" stroke="#64748B" strokeWidth="1.2" />
              <circle cx="40" cy="40" r="27" fill="none" stroke="rgba(148, 163, 184, 0.25)" strokeWidth="0.7" />
              <text x="40" y="13" textAnchor="middle" fill="#CBD5E1" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">N</text>
              <text x="40" y="72" textAnchor="middle" fill="#94A3B8" fontSize="7.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">S</text>
              <text x="11" y="42.5" textAnchor="middle" fill="#94A3B8" fontSize="7.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">W</text>
              <text x="69" y="42.5" textAnchor="middle" fill="#94A3B8" fontSize="7.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">E</text>
            </svg>
            {/* Clickable Chamfered TOP Cube Face */}
            <button
              type="button"
              onClick={fitToScreen}
              title="TOP View — Click to reset & fit drawing extents (Z)"
              className="relative w-[34px] h-[34px] bg-gradient-to-b from-[#E2E8F0] to-[#94A3B8] hover:from-white hover:to-[#CBD5E1] border border-[#475569] shadow-md rounded-[2px] flex items-center justify-center text-[9px] font-bold tracking-wider text-[#0F172A] transition-colors"
            >
              TOP
            </button>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#1F2731]/85 border border-[#475569] text-[9px] font-mono-tabular text-[#CBD5E1]">
              WCS
            </span>
            {onSetWorkspaceMode && (
              <button
                type="button"
                onClick={() => onSetWorkspaceMode('3d')}
                title="Switch to 3D Structural View"
                className="px-1.5 py-0.5 rounded-[2px] bg-[#2563EB]/85 hover:bg-[#2563EB] border border-[#60A5FA]/50 text-[9px] font-semibold text-white transition-colors"
              >
                3D
              </button>
            )}
          </div>
        </div>

        {/* Authentic AutoCAD Navigation Bar (Right Vertical Translucent Dock) */}
        <div
          className="absolute right-2.5 top-[122px] z-20 flex flex-col items-center gap-0.5 p-0.5 bg-[#202731]/85 border border-[#3E4958] rounded-[3px] shadow-xl backdrop-blur-xs select-none"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onChangeTool('select')}
            title="Select (V / Esc)"
            className={`w-7 h-7 flex items-center justify-center rounded-[2px] transition-colors ${
              tool === 'select' ? 'bg-[#2563EB] text-white' : 'text-[#CBD5E1] hover:text-white hover:bg-[#334155]'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeTool('pan')}
            title="Pan (H / Space)"
            className={`w-7 h-7 flex items-center justify-center rounded-[2px] transition-colors ${
              tool === 'pan' ? 'bg-[#2563EB] text-white' : 'text-[#CBD5E1] hover:text-white hover:bg-[#334155]'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-px bg-[#3E4958] my-0.5" />
          <button
            type="button"
            onClick={() => zoomBy(1.35)}
            title="Zoom In (+)"
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[#CBD5E1] hover:text-white hover:bg-[#334155] transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1 / 1.35)}
            title="Zoom Out (-)"
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[#CBD5E1] hover:text-white hover:bg-[#334155] transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            title="Zoom Extents (Z)"
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[#CBD5E1] hover:text-white hover:bg-[#334155] transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          {selectedItem && (
            <button
              type="button"
              onClick={() => zoomToItem(selectedItem)}
              title="Zoom to Selected Member"
              className="w-7 h-7 flex items-center justify-center rounded-[2px] text-sky-400 hover:text-white hover:bg-[#334155] transition-colors"
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          )}
          {onSetWorkspaceMode && (
            <>
              <div className="w-5 h-px bg-[#3E4958] my-0.5" />
              <button
                type="button"
                onClick={() => onSetWorkspaceMode('3d')}
                title="3D Orbit View"
                className="w-7 h-7 flex items-center justify-center rounded-[2px] text-sky-300 hover:text-white hover:bg-[#2563EB] transition-colors"
              >
                <Box className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Authentic AutoCAD UCS Icon (Bottom-Left X/Y Orthogonal Axes) */}
        <div className="absolute left-3 bottom-12 z-20 pointer-events-none select-none opacity-90">
          <svg viewBox="0 0 64 64" className="w-12 h-12">
            {/* Y Axis */}
            <line x1="12" y1="52" x2="12" y2="12" stroke="#E2E8F0" strokeWidth="1.6" />
            <polygon points="12,8 8.5,15 15.5,15" fill="#4ADE80" />
            <text x="12" y="7" textAnchor="middle" fill="#4ADE80" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">Y</text>
            {/* X Axis */}
            <line x1="12" y1="52" x2="52" y2="52" stroke="#E2E8F0" strokeWidth="1.6" />
            <polygon points="56,52 49,48.5 49,55.5" fill="#F87171" />
            <text x="60" y="55" textAnchor="middle" fill="#F87171" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">X</text>
            {/* Origin Pickbox Square */}
            <rect x="8.5" y="48.5" width="7" height="7" fill="none" stroke="#E2E8F0" strokeWidth="1.4" />
          </svg>
        </div>

        {/* Authentic AutoCAD Floating Centered Command Line */}
        <div className="absolute bottom-2.5 left-4 right-4 z-20 pointer-events-none flex justify-center">
          <CadCommandBar
            lastMessage={cmdMessage}
            onExecuteCommand={handleExecuteCadCommand}
          />
        </div>
        </div>
      </div>

      {/* Selected Member Inline Quick Inspector Bar */}
      {sheet && selectedItem && (() => {
        const selCls = clsMap.get(selectedItem.classificationId);
        const selMetrics = computeItemMetrics(
          selectedItem,
          sheet.pixelsPerMeter,
          selCls?.wallHeightMeters ?? 2.8,
          selCls?.defaultMemberDepthM ?? 0.15
        );
        const selType: StructuralComponentType =
          selectedItem.componentType ||
          (selectedItem.classificationId === 'cls-beams'
            ? 'beam'
            : selectedItem.classificationId === 'cls-grade-beams'
            ? 'grade-beam'
            : selectedItem.classificationId === 'cls-footings'
            ? 'footing'
            : selectedItem.classificationId === 'cls-shear-walls'
            ? 'shear-wall'
            : selectedItem.classificationId === 'cls-lift-cores'
            ? 'lift-core'
            : selectedItem.classificationId === 'cls-stairs'
            ? 'stair'
            : selectedItem.classificationId === 'cls-slabs'
            ? selectedItem.geometryType === 'linear'
              ? 'beam'
              : 'slab'
            : selectedItem.classificationId === 'cls-roof-truss'
            ? selectedItem.geometryType === 'linear'
              ? 'truss'
              : 'roofing'
            : selectedItem.classificationId === 'cls-columns'
            ? 'column'
            : selectedItem.classificationId === 'cls-partition-walls'
            ? 'hcb-wall'
            : selectedItem.classificationId === 'cls-doors'
            ? 'door'
            : selectedItem.classificationId === 'cls-windows'
            ? 'window'
            : selectedItem.classificationId === 'cls-plumbing'
            ? 'plumbing'
            : selectedItem.classificationId === 'cls-electrical'
            ? 'electrical'
            : 'room-finish');

        const isOpening = selType === 'door' || selType === 'window';
        const isWall = selType === 'hcb-wall';
        const isBeam = isBeamComponentType(selType);
        const isTrussOrRoof = selType === 'truss' || selType === 'roofing';
        const openingWidthVal =
          selectedItem.dimensions?.openingWidthM && selectedItem.dimensions.openingWidthM > 0
            ? selectedItem.dimensions.openingWidthM
            : selectedItem.dimensions?.widthMm && selectedItem.dimensions.widthMm > 0
            ? selectedItem.dimensions.widthMm / 1000
            : selMetrics.rawLengthM;
        const openingHeightVal =
          selectedItem.dimensions?.openingHeightM && selectedItem.dimensions.openingHeightM > 0
            ? selectedItem.dimensions.openingHeightM
            : selectedItem.dimensions?.depthMm && selectedItem.dimensions.depthMm > 0
            ? selectedItem.dimensions.depthMm / 1000
            : selMetrics.rawWidthM;

        return (
          <div className="bg-white border-t border-slate-200 px-3 py-1.5 flex items-center justify-between gap-3 flex-wrap shrink-0 z-10 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: selCls?.color || '#2563EB' }}
              />
              <input
                type="text"
                value={selectedItem.label}
                onChange={(e) => onUpdateItemLabel(selectedItem.id, e.target.value)}
                aria-label="Selected item label"
                className="w-36 px-2 py-1 text-xs font-medium border border-slate-300 rounded bg-slate-50 focus:bg-white focus:border-blue-500 outline-none"
              />
              <select
                value={selType}
                onChange={(e) =>
                  onUpdateItemComponent(selectedItem.id, e.target.value as StructuralComponentType)
                }
                aria-label="Structural Component Type"
                className="px-2 py-1 text-xs font-medium border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
              >
                {COMPONENT_PRESETS.map((p) => (
                  <option key={p.type} value={p.type}>
                    {p.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500">No.:</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={selectedItem.dimensions?.timesing ?? 1}
                  onChange={(e) =>
                    onUpdateItemDimensions(selectedItem.id, {
                      timesing: Math.max(1, parseInt(e.target.value, 10) || 1),
                    })
                  }
                  className="w-11 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                />
              </div>

              {isOpening ? (
                <>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-500">W(m):</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      value={Number(openingWidthVal.toFixed(2))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const v = raw === '' ? undefined : parseFloat(raw);
                        if (raw !== '' && (v === undefined || !Number.isFinite(v) || v < 0)) return;
                        onUpdateItemDimensions(selectedItem.id, {
                          openingWidthM: v,
                          widthMm: v !== undefined && v > 0 ? Math.round(v * 1000) : undefined,
                        });
                      }}
                      className="w-14 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-500">H(m):</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      value={Number(openingHeightVal.toFixed(2))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const v = raw === '' ? undefined : parseFloat(raw);
                        if (raw !== '' && (v === undefined || !Number.isFinite(v) || v < 0)) return;
                        onUpdateItemDimensions(selectedItem.id, {
                          openingHeightM: v,
                          depthMm: v !== undefined && v > 0 ? Math.round(v * 1000) : undefined,
                        });
                      }}
                      className="w-14 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                    />
                  </div>
                  {selType === 'window' && (
                    <div className="flex items-center gap-1" title="Window sill elevation above floor level (meters)">
                      <span className="text-[11px] text-slate-500">Sill(m):</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max="10"
                        value={selectedItem.dimensions?.sillHeightM ?? 0.9}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const v = raw === '' ? 0 : parseFloat(raw);
                          if (!Number.isFinite(v) || v < 0) return;
                          onUpdateItemDimensions(selectedItem.id, { sillHeightM: Math.max(0, v) });
                        }}
                        className="w-14 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}
                  {selType === 'door' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateItemDimensions(selectedItem.id, {
                          doorFlip: !selectedItem.dimensions?.doorFlip,
                        })
                      }
                      title="Flip door swing direction"
                      className="px-2 py-1 text-[11px] font-semibold border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center gap-1"
                    >
                      <FlipHorizontal className="w-3 h-3" />
                      <span>Flip Swing</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div
                    className="flex items-center gap-1"
                    title="Leave blank to measure from geometry, or enter callout Length in meters"
                  >
                    <span className="text-[11px] text-slate-500">L(m):</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      placeholder={
                        selMetrics.rawLengthM > 0 ? selMetrics.rawLengthM.toFixed(2) : 'Auto'
                      }
                      value={selectedItem.dimensions?.overrideLengthM ?? ''}
                      onChange={(e) => {
                        if (e.target.value === '') {
                          onUpdateItemDimensions(selectedItem.id, { overrideLengthM: undefined });
                          return;
                        }
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          onUpdateItemDimensions(selectedItem.id, { overrideLengthM: Math.max(0, v) });
                        }
                      }}
                      className="w-15 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                    />
                  </div>

                  {(selectedItem.geometryType === 'count' || isBeam || selType === 'truss') && (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-500">W(m):</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        placeholder={
                          selMetrics.rawWidthM > 0 ? selMetrics.rawWidthM.toFixed(2) : '0.30'
                        }
                        value={
                          selectedItem.dimensions?.overrideWidthM ??
                          (selectedItem.dimensions?.widthMm
                            ? selectedItem.dimensions.widthMm / 1000
                            : '')
                        }
                        onChange={(e) => {
                          if (e.target.value === '') {
                            onUpdateItemDimensions(selectedItem.id, {
                              overrideWidthM: undefined,
                              widthMm: undefined,
                            });
                            return;
                          }
                          const parsed = parseFloat(e.target.value);
                          if (!Number.isFinite(parsed)) return;
                          const v = Math.max(0, parsed);
                          onUpdateItemDimensions(selectedItem.id, {
                            overrideWidthM: v,
                            widthMm: v > 0 ? Math.round(v * 1000) : undefined,
                          });
                        }}
                        className="w-14 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {selectedItem.geometryType === 'polygon' && (
                    <div
                      className="flex items-center gap-1"
                      title="Leave blank to measure polygon area from drawing, or enter manual m²"
                    >
                      <span className="text-[11px] text-slate-500">Area(m²):</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder={
                          selMetrics.areaM2 > 0
                            ? (selMetrics.areaM2 / selMetrics.timesing).toFixed(2)
                            : 'Auto'
                        }
                        value={selectedItem.dimensions?.overrideAreaM2 ?? ''}
                        onChange={(e) => {
                          if (e.target.value === '') {
                            onUpdateItemDimensions(selectedItem.id, { overrideAreaM2: undefined });
                            return;
                          }
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            onUpdateItemDimensions(selectedItem.id, { overrideAreaM2: Math.max(0, v) });
                          }
                        }}
                        className="w-16 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {selType !== 'roofing' && (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-500">
                        {selType === 'slab'
                          ? 'Thick(m):'
                          : isBeam || selType === 'footing'
                          ? 'Depth(m):'
                          : selType === 'truss'
                          ? 'Rise(m):'
                          : 'H(m):'}
                      </span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={
                          selectedItem.dimensions?.memberDepthM ??
                          (selectedItem.dimensions?.depthMm
                            ? selectedItem.dimensions.depthMm / 1000
                            : selCls?.defaultMemberDepthM ?? 0.15)
                        }
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (!Number.isFinite(parsed)) return;
                          const v = Math.max(0, parsed);
                          onUpdateItemDimensions(selectedItem.id, {
                            memberDepthM: v,
                            ...(isBeam || selType === 'footing' || selType === 'truss' || selType === 'hcb-wall'
                              ? { depthMm: Math.round(v * 1000) }
                              : {}),
                            ...(selType === 'truss' ? { trussRiseM: v } : {}),
                          });
                        }}
                        className="w-14 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {isTrussOrRoof && (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-500">Pitch(°):</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="75"
                        value={selectedItem.dimensions?.roofPitchDeg ?? 18}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onUpdateItemDimensions(selectedItem.id, {
                            roofPitchDeg: Math.max(0, Math.min(75, v)),
                          });
                        }}
                        className="w-12 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}
                </>
              )}

              {isWall && (
                <select
                  value={selectedItem.dimensions?.hcbThicknessCm ?? selCls?.hcbThicknessCm ?? 20}
                  onChange={(e) =>
                    onUpdateItemDimensions(selectedItem.id, {
                      hcbThicknessCm: Number(e.target.value) as HcbThicknessCm,
                    })
                  }
                  className="px-1.5 py-1 text-xs font-mono-tabular border border-slate-300 rounded bg-white text-slate-700"
                >
                  <option value={20}>20cm HCB</option>
                  <option value={15}>15cm HCB</option>
                  <option value={10}>10cm HCB</option>
                </select>
              )}

              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500">Waste%:</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={selectedItem.dimensions?.wastePercent ?? 5}
                  onChange={(e) => {
                    if (e.target.value === '') {
                      onUpdateItemDimensions(selectedItem.id, { wastePercent: 0 });
                      return;
                    }
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      onUpdateItemDimensions(selectedItem.id, {
                        wastePercent: Math.max(0, Math.min(100, v)),
                      });
                    }
                  }}
                  className="w-11 px-1.5 py-1 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Live Computed Quantity Readout */}
            <div className="flex items-center gap-3 font-mono-tabular text-[11px] text-slate-700 bg-slate-100 px-2.5 py-1 rounded">
              {selType === 'truss' && selMetrics.perimeterM > 0 && (
                <span className="font-semibold text-amber-700">
                  Truss Span: {selMetrics.perimeterM.toFixed(2)} m
                </span>
              )}
              {selType === 'roofing' && selMetrics.areaM2 > 0 && (
                <span className="font-semibold text-red-700">
                  Sloped Roof: {selMetrics.areaM2.toFixed(2)} m² ({selectedItem.dimensions?.roofPitchDeg ?? 18}°)
                </span>
              )}
              {selType !== 'roofing' && selMetrics.areaM2 > 0 && (
                <span>Area: {selMetrics.areaM2.toFixed(2)} m²</span>
              )}
              {selMetrics.wallAreaM2 > 0 && <span>Wall: {selMetrics.wallAreaM2.toFixed(2)} m²</span>}
              {selMetrics.volumeM3 > 0 && (
                <span className="font-semibold text-blue-700">
                  Vol: {selMetrics.volumeM3.toFixed(2)} m³ · FW: {selMetrics.formworkM2.toFixed(2)} m²
                </span>
              )}
              {selMetrics.openingAreaM2 > 0 && (
                <span className="font-semibold text-amber-700">
                  Opening: -{selMetrics.openingAreaM2.toFixed(2)} m²
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* Selected Grid Line Quick Control Bar */}
      {sheet?.structuralGrid && !selectedItem && selectedGridAxis && (() => {
        const axes = sheet.structuralGrid[selectedGridAxis.axisType];
        const ax = axes[selectedGridAxis.index];
        if (!ax) return null;
        const canDelete = axes.length > 1;
        return (
          <div className="bg-amber-50/90 border-t border-amber-200 px-3 py-1.5 flex items-center justify-between gap-3 shrink-0 z-10 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
              <span className="font-semibold text-slate-900">Axis:</span>
              <input
                type="text"
                value={ax.label}
                aria-label="Edit grid axis label"
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val.trim()) return;
                  const next = renameGridAxis(
                    sheet.structuralGrid!,
                    selectedGridAxis.axisType,
                    selectedGridAxis.index,
                    val
                  );
                  onUpdateSheetGrid(sheet.id, next, false);
                }}
                onBlur={(e) => {
                  if (!e.target.value.trim()) return;
                  const next = renameGridAxis(
                    sheet.structuralGrid!,
                    selectedGridAxis.axisType,
                    selectedGridAxis.index,
                    e.target.value
                  );
                  onUpdateSheetGrid(sheet.id, next, true);
                }}
                className="w-14 px-1.5 py-0.5 text-center font-mono-tabular font-bold bg-white border border-amber-400 rounded text-slate-900 outline-none focus:ring-2 focus:ring-amber-300"
                title="Edit axis number/label directly"
              />
              <span className="text-[11px] text-slate-600">
                ({selectedGridAxis.axisType === 'xAxes' ? 'Vertical X-Axis' : 'Horizontal Y-Axis'})
              </span>
              {selectedGridAxis.index > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-700 bg-white border border-amber-200 rounded px-2 py-0.5">
                  C/C from {axes[selectedGridAxis.index - 1]?.label}: {ax.spacingFromPrevM.toFixed(2)} m
                </span>
              )}
              <span className="hidden md:inline text-[11px] text-slate-500">
                Double-click bubble or edit above · Drag to move · Del to delete
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = insertGridAxisAfter(
                    sheet.structuralGrid!,
                    selectedGridAxis.axisType,
                    selectedGridAxis.index
                  );
                  onUpdateSheetGrid(sheet.id, next, true);
                }}
                className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3 h-3 text-blue-600" />
                <span>Insert Axis After</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGridSetupModal(true)}
                className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded whitespace-nowrap"
              >
                Grid &amp; C/C Setup
              </button>
              <button
                type="button"
                disabled={!canDelete}
                onClick={() => {
                  if (!canDelete) return;
                  const next = removeGridAxis(
                    sheet.structuralGrid!,
                    selectedGridAxis.axisType,
                    selectedGridAxis.index,
                    sheet.pixelsPerMeter
                  );
                  onUpdateSheetGrid(sheet.id, next, true);
                  setSelectedGridAxis(null);
                  setGridContextMenu(null);
                }}
                title={
                  canDelete
                    ? `Delete grid axis ${ax.label} (Del)`
                    : 'At least one grid axis must remain on this direction'
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-500 text-white rounded flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete Grid Line</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedGridAxis(null)}
                title="Clear grid selection"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Authentic AutoCAD Bottom Bar: Model & Layout Panel (Left) + Status Bar & Toggle Buttons (Right) */}
      <div className="h-7 bg-[#1D232B] text-[#9AA6B6] border-t border-[#0E1216] flex items-center justify-between gap-2 text-[11px] shrink-0 select-none">
        {/* Left: Model & Layout Tabs */}
        <div className="flex items-center h-full shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('drafting')}
            className={`h-full px-3 text-[11px] font-medium border-r border-[#2E3744] transition-colors whitespace-nowrap ${
              workspaceMode === 'drafting'
                ? 'bg-[#2B3442] text-white border-t-2 border-t-[#38BDF8]'
                : 'text-[#9AA6B6] hover:text-white hover:bg-[#252C36]'
            }`}
          >
            Model
          </button>
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('takeoff')}
            className={`h-full px-3 text-[11px] font-medium border-r border-[#2E3744] transition-colors whitespace-nowrap ${
              workspaceMode === 'takeoff'
                ? 'bg-[#2B3442] text-white border-t-2 border-t-[#38BDF8]'
                : 'text-[#9AA6B6] hover:text-white hover:bg-[#252C36]'
            }`}
          >
            Takeoff
          </button>
          <button
            type="button"
            onClick={() => onOpenPaymentWorkbook?.('boq')}
            className="h-full px-3 text-[11px] font-medium border-r border-[#2E3744] text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap"
          >
            BOQ
          </button>
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('bar-schedule')}
            className="h-full px-3 text-[11px] font-medium border-r border-[#2E3744] text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap"
          >
            BBS
          </button>
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('estimate')}
            className="h-full px-3 text-[11px] font-medium border-r border-[#2E3744] text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap hidden sm:inline-flex items-center"
          >
            Estimate
          </button>
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('bim')}
            className="h-full px-3 text-[11px] font-medium border-r border-[#2E3744] text-sky-300 hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap"
          >
            BIM
          </button>
          <button
            type="button"
            onClick={() => onSetWorkspaceMode?.('3d')}
            className="h-full px-3 text-[11px] font-medium border-r border-[#2E3744] text-[#9AA6B6] hover:text-white hover:bg-[#252C36] transition-colors whitespace-nowrap"
          >
            3D
          </button>
          {onNewBlankCad && (
            <button
              type="button"
              onClick={onNewBlankCad}
              title="New Blank CAD Drawing"
              className="h-full px-2.5 text-[#9AA6B6] hover:text-white hover:bg-[#252C36] border-r border-[#2E3744] transition-colors"
            >
              +
            </button>
          )}
        </div>

        {/* Center/Right: Live Coordinates + MODEL + AutoCAD Status Toggle Buttons */}
        <div className="flex items-center gap-1 pr-2 min-w-0">
          <div className="hidden md:flex items-center gap-2 font-mono-tabular text-[10px] mr-1.5 truncate">
            {sheet && cursorSheetPt ? (
              <span className="text-[#CBD5E1]">
                {sheet.pixelsPerMeter
                  ? `${(cursorSheetPt.x / sheet.pixelsPerMeter).toFixed(3)}, ${(
                      cursorSheetPt.y / sheet.pixelsPerMeter
                    ).toFixed(3)}, 0.000`
                  : `${Math.round(cursorSheetPt.x)}, ${Math.round(cursorSheetPt.y)}, 0`}
              </span>
            ) : (
              <span className="text-[#8F9BAE]">0.000, 0.000, 0.000</span>
            )}
            {liveSegmentHud && (
              <span className="text-sky-400">
                {liveSegmentHud.distM !== null
                  ? `${liveSegmentHud.distM.toFixed(2)}m`
                  : `${Math.round(liveSegmentHud.distPx)}px`}{' '}
                ∠{liveSegmentHud.angle.toFixed(1)}°
              </span>
            )}
            {snapTarget && (
              <span className="text-emerald-400 font-medium hidden xl:inline">
                {snapTarget.label || snapTarget.kind}
              </span>
            )}
          </div>

          <span className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-[#D8DEE9] border-l border-[#343E4D] pl-2 mr-0.5">
            MODEL
          </span>

          {activeMeasureLines.length > 0 && sheet && (
            <button
              type="button"
              onClick={() =>
                setMeasureLines((prev) => ({
                  ...prev,
                  [sheet.id]: [],
                }))
              }
              className="px-1.5 py-0.5 rounded-[2px] hover:bg-[#2E3846] text-amber-300 text-[10px] font-medium transition-colors"
              title="Clear tape measurements"
            >
              CLR({activeMeasureLines.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Display Drawing Grid (F7)"
            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold flex items-center gap-1 transition-colors ${
              showGrid
                ? 'bg-[#2563EB] text-white'
                : 'text-[#8C98A9] hover:bg-[#2E3846] hover:text-white'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            <span className="hidden lg:inline">GRID</span>
          </button>

          <button
            type="button"
            onClick={() => setOrthoMode((v) => !v)}
            title="Restrict Cursor Orthogonally (F8)"
            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold transition-colors ${
              effectiveOrthoDisplay
                ? 'bg-[#2563EB] text-white'
                : 'text-[#8C98A9] hover:bg-[#2E3846] hover:text-white'
            }`}
          >
            ORTHO
          </button>

          <button
            type="button"
            onClick={() => setOsnapEnabled((v) => !v)}
            title="Object Snap (F3)"
            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold flex items-center gap-1 transition-colors ${
              osnapEnabled
                ? 'bg-[#2563EB] text-white'
                : 'text-[#8C98A9] hover:bg-[#2E3846] hover:text-white'
            }`}
          >
            <Magnet className="w-3 h-3" />
            <span className="hidden lg:inline">OSNAP</span>
          </button>

          {sheet && (
            <button
              type="button"
              onClick={() => {
                const current = sheet.structuralGrid || createDefaultStructuralGrid(sheet);
                onUpdateSheetGrid(sheet.id, { ...current, enabled: !current.enabled });
              }}
              title="Toggle Structural Axis Grid (Shift+G)"
              className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold transition-colors ${
                sheet.structuralGrid?.enabled
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#8C98A9] hover:bg-[#2E3846] hover:text-white'
              }`}
            >
              AXES
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCrosshair((v) => !v)}
            title="Toggle AutoCAD Crosshair Cursor"
            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold flex items-center gap-1 transition-colors ${
              showCrosshair
                ? 'bg-[#2D3D54] text-sky-300'
                : 'text-[#8C98A9] hover:bg-[#2E3846] hover:text-white'
            }`}
          >
            <Crosshair className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() =>
              setSheetViewMode((m) =>
                m === 'normal' ? 'dim' : m === 'dim' ? 'blueprint' : 'normal'
              )
            }
            title="Cycle Sheet Display: Light → Dim → Dark"
            className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular font-semibold text-[#CBD5E1] hover:bg-[#2E3846] hover:text-white flex items-center gap-1 transition-colors"
          >
            <Eye className="w-3 h-3" />
            <span>
              {sheetViewMode === 'normal'
                ? 'LIGHT'
                : sheetViewMode === 'dim'
                ? 'DIM'
                : 'DARK'}
            </span>
          </button>
        </div>
      </div>

      <GridSetupModal
        isOpen={showGridSetupModal}
        sheet={sheet}
        onClose={() => setShowGridSetupModal(false)}
        onApplyGrid={(grid) => {
          if (sheet) onUpdateSheetGrid(sheet.id, grid);
        }}
        onStartPickOrigin={(draftGrid) => startXYGridDrawFlow(draftGrid)}
        onStartInteractiveXYGrid={() => startXYGridDrawFlow(null)}
        onOpenPdfAxisModal={() => {
          setShowGridSetupModal(false);
          setShowPdfAxisModal(true);
        }}
        onOpenAxisCalibration={() => {
          setShowGridSetupModal(false);
          setShowAxisCalModal(true);
        }}
      />

      <PdfAxisGeneratorModal
        isOpen={showPdfAxisModal}
        sheet={sheet}
        onClose={() => setShowPdfAxisModal(false)}
        onApplyGrid={(sheetId, grid) => onUpdateSheetGrid(sheetId, grid)}
        onCalibrateScale={onCalibrateScale}
        onFallbackManualXY={() => startXYGridDrawFlow(null)}
      />

      <AxisCalibrationModal
        isOpen={showAxisCalModal}
        sheet={sheet}
        onClose={() => setShowAxisCalModal(false)}
        onCalibrateScale={onCalibrateScale}
        onSwitchToTwoPointPick={() => onChangeTool('calibrate')}
        onOpenPdfAxisModal={() => setShowPdfAxisModal(true)}
        onStartDrawXYGrid={() => startXYGridDrawFlow(null)}
      />

      <CadEstimatorModal
        isOpen={showCadEstimatorModal}
        sheet={sheet}
        classifications={classifications}
        existingItems={items}
        onClose={() => setShowCadEstimatorModal(false)}
        onAddMultipleItems={(batch) => {
          if (onAddMultipleItems) {
            onAddMultipleItems(batch);
          } else {
            batch.forEach((b) => onAddItem(b));
          }
        }}
        onOpenPdfAxisModal={() => setShowPdfAxisModal(true)}
      />

      {/* Right-Click Structural Member Context Menu */}
      {memberContextMenu && (() => {
        const targetItem = items.find((i) => i.id === memberContextMenu.itemId);
        if (!targetItem) return null;
        const targetCls = classifications.find((c) => c.id === targetItem.classificationId);
        const targetType = targetItem.componentType || 'custom';
        return (
          <div
            className="member-context-menu fixed z-50 w-56 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-xs"
            style={{ left: memberContextMenu.clientX, top: memberContextMenu.clientY }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: targetCls?.color || '#3B82F6' }}
                />
                <div className="min-w-0">
                  <div className="font-semibold truncate">{targetItem.label}</div>
                  <div className="text-[10px] text-slate-300 font-mono-tabular">
                    {targetItem.memberMark || targetType}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberContextMenu(null)}
                className="p-0.5 text-slate-400 hover:text-white rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="py-1">
              <button
                type="button"
                onClick={() => {
                  onSelectItem(targetItem.id);
                  if (!showRightPanel) onToggleRightPanel();
                  setMemberContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Edit Properties</span>
              </button>
              {targetType === 'door' && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateItemDimensions(targetItem.id, {
                      doorFlip: !targetItem.dimensions?.doorFlip,
                    });
                    setMemberContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2"
                >
                  <FlipHorizontal className="w-3.5 h-3.5 text-slate-500" />
                  <span>Flip Door Swing</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onDuplicateItem(targetItem.id);
                  setMemberContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Duplicate Member</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  onDeleteItem(targetItem.id);
                  setMemberContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Member</span>
                <span className="ml-auto text-[10px] font-mono-tabular text-rose-400">Del</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Right-Click Grid Line Context Menu */}
      {gridContextMenu && sheet?.structuralGrid && (() => {
        const cfg = sheet.structuralGrid;
        const axes = cfg[gridContextMenu.axisType];
        const ax = axes[gridContextMenu.index];
        if (!ax) return null;
        const canDelete = axes.length > 1;
        const axisDirLabel =
          gridContextMenu.axisType === 'xAxes' ? 'Vertical X-Axis' : 'Horizontal Y-Axis';

        return (
          <div
            className="grid-context-menu fixed z-50 w-64 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-xs"
            style={{ left: gridContextMenu.clientX, top: gridContextMenu.clientY }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 font-mono-tabular font-bold text-[11px] flex items-center justify-center shrink-0">
                  {ax.label}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold truncate">Grid Line {ax.label}</div>
                  <div className="text-[10px] text-slate-300">{axisDirLabel}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGridContextMenu(null)}
                className="p-0.5 text-slate-400 hover:text-white rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {gridMenuPanel === 'rename' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = renameGridAxis(
                    cfg,
                    gridContextMenu.axisType,
                    gridContextMenu.index,
                    gridMenuRenameVal
                  );
                  onUpdateSheetGrid(sheet.id, next, true);
                  setGridContextMenu(null);
                }}
                className="p-3 space-y-2.5"
              >
                <label className="block text-[11px] font-semibold text-slate-700">
                  Rename Axis Label
                </label>
                <input
                  type="text"
                  autoFocus
                  value={gridMenuRenameVal}
                  onChange={(e) => setGridMenuRenameVal(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded focus:border-blue-500 outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGridMenuPanel('actions')}
                    className="px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded"
                  >
                    Apply
                  </button>
                </div>
              </form>
            ) : gridMenuPanel === 'spacing' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = parseFloat(gridMenuSpacingVal);
                  if (Number.isFinite(val) && val > 0) {
                    const next = updateGridAxisSpacing(
                      cfg,
                      gridContextMenu.axisType,
                      gridContextMenu.index,
                      val
                    );
                    onUpdateSheetGrid(sheet.id, next, true);
                  }
                  setGridContextMenu(null);
                }}
                className="p-3 space-y-2.5"
              >
                <label className="block text-[11px] font-semibold text-slate-700">
                  C/C Spacing from {axes[gridContextMenu.index - 1]?.label} (meters)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  autoFocus
                  value={gridMenuSpacingVal}
                  onChange={(e) => setGridMenuSpacingVal(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded focus:border-blue-500 outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGridMenuPanel('actions')}
                    className="px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded"
                  >
                    Apply
                  </button>
                </div>
              </form>
            ) : (
              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    setGridMenuRenameVal(ax.label);
                    setGridMenuPanel('rename');
                  }}
                  className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Rename Axis Label ({ax.label})</span>
                </button>

                {gridContextMenu.index > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setGridMenuSpacingVal(String(ax.spacingFromPrevM));
                      setGridMenuPanel('spacing');
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <Ruler className="w-3.5 h-3.5 text-slate-500" />
                      <span>Edit C/C Spacing</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500">
                      {ax.spacingFromPrevM.toFixed(2)}m
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const next = insertGridAxisAfter(
                      cfg,
                      gridContextMenu.axisType,
                      gridContextMenu.index
                    );
                    onUpdateSheetGrid(sheet.id, next, true);
                    setGridContextMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {gridContextMenu.index < axes.length - 1
                      ? `Split Bay After ${ax.label}`
                      : `Insert Axis After ${ax.label}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGridContextMenu(null);
                    setShowGridSetupModal(true);
                  }}
                  className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Grid className="w-3.5 h-3.5 text-slate-500" />
                  <span>Open Grid &amp; C/C Setup...</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  disabled={!canDelete}
                  onClick={() => {
                    if (!canDelete) return;
                    const next = removeGridAxis(
                      cfg,
                      gridContextMenu.axisType,
                      gridContextMenu.index,
                      sheet.pixelsPerMeter
                    );
                    onUpdateSheetGrid(sheet.id, next, true);
                    setSelectedGridAxis(null);
                    setGridContextMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left text-red-600 hover:bg-red-50 disabled:text-slate-400 disabled:hover:bg-transparent flex items-center justify-between gap-2 font-medium"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Grid Line ({ax.label})</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono-tabular">
                    {canDelete ? 'Del' : 'Last line'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedGridAxis(null);
                    setGridContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[11px] text-slate-500 hover:bg-slate-50 flex items-center gap-2"
                >
                  <X className="w-3 h-3" />
                  <span>Deselect Grid Line</span>
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </section>
  );
};

const RibbonToolButton: React.FC<{
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  label: string;
  icon: React.ReactNode;
}> = ({ active, disabled, onClick, title, label, icon }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    title={title}
    className={`min-w-[44px] h-[44px] px-1.5 py-1 rounded-[3px] flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
      active
        ? 'bg-[#2563EB] text-white shadow-xs ring-1 ring-sky-300/40'
        : 'text-[#CBD5E1] hover:text-white hover:bg-[#3B4655]'
    }`}
  >
    {icon}
    <span className={`text-[10px] leading-tight font-medium whitespace-nowrap ${active ? 'text-white' : 'text-[#BCC6D4]'}`}>
      {label}
    </span>
  </button>
);
