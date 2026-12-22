import type { BimElementMetadata } from './bim';

export type ToolMode =
  | 'select'
  | 'pan'
  | 'calibrate'
  | 'polygon'
  | 'rectangle'
  | 'linear'
  | 'circle'
  | 'count'
  | 'measure'
  | 'quick-beam'
  | 'quick-area'
  | 'cad-line'
  | 'cad-arc'
  | 'cad-text';

export interface CadMeasureLine {
  id: string;
  p1: Point;
  p2: Point;
}

export type BoqDivision =
  | 'Substructure / Superstructure Concrete'
  | 'Formwork'
  | 'Reinforcement Steel'
  | 'Masonry & Blockwork'
  | 'Truss & Roofing'
  | 'Finishing'
  | 'MEP & Openings';

export type StructuralComponentType =
  | 'room-finish'
  | 'slab'
  | 'beam'
  | 'grade-beam'
  | 'intermediate-beam'
  | 'top-tie-beam'
  | 'column'
  | 'footing'
  | 'shear-wall'
  | 'lift-core'
  | 'stair'
  | 'hcb-wall'
  | 'truss'
  | 'roofing'
  | 'door'
  | 'window'
  | 'plumbing'
  | 'electrical'
  | 'custom';

export function isBeamComponentType(type?: StructuralComponentType | null): boolean {
  return (
    type === 'beam' ||
    type === 'grade-beam' ||
    type === 'intermediate-beam' ||
    type === 'top-tie-beam'
  );
}

export function isRcDetailComponentType(type?: StructuralComponentType | null): boolean {
  return (
    isBeamComponentType(type) ||
    type === 'column' ||
    type === 'footing' ||
    type === 'slab' ||
    type === 'shear-wall' ||
    type === 'lift-core' ||
    type === 'stair'
  );
}

export type HcbThicknessCm = 20 | 15 | 10;

export interface Point {
  x: number;
  y: number;
}

export interface ItemDimensions {
  /** Multiplier for identical repeated members (e.g. 6 identical columns or 4 footings) */
  timesing?: number;
  /** Cross-section width b in mm (e.g. 300 for 300mm column/beam, 1500 for footing) */
  widthMm?: number;
  /** Cross-section depth or member height h in mm (e.g. 450 for beam depth, 3000 for column height, 2800 for wall height) */
  depthMm?: number;
  /** Member thickness or secondary cross-section side t in mm (e.g. 150 for slab, 450 for pad footing, 300 for column side) */
  thicknessMm?: number;
  /** Concrete grade or material spec (e.g. C25/30, C30/37) */
  concreteGrade?: string;
  /** User-defined length override in meters (leaves PDF measurement automatic if undefined) */
  overrideLengthM?: number;
  /** User-defined width override in meters (used for beams, columns, footings, or manual override) */
  overrideWidthM?: number;
  /** User-defined direct area override in m2 */
  overrideAreaM2?: number;
  /** Member thickness / depth / height in meters (e.g., 0.15m slab, 3.0m column height, 2.8m wall height) */
  memberDepthM?: number;
  /** Opening width in meters (for Doors/Windows deduction from HCB masonry) */
  openingWidthM?: number;
  /** Opening height in meters (for Doors/Windows deduction from HCB masonry) */
  openingHeightM?: number;
  /** Window sill elevation above finished floor level in meters (default 0.9m) */
  sillHeightM?: number;
  /** Flip door leaf swing direction to the opposite side of the wall line */
  doorFlip?: boolean;
  /** HCB block thickness in cm for masonry walls */
  hcbThicknessCm?: HcbThicknessCm;
  /** Roof slope pitch angle in degrees for Roof Trusses and Roofing Cover */
  roofPitchDeg?: number;
  /** Optional explicit apex rise height in meters for gable trusses */
  trussRiseM?: number;
  /** Optional explicit slope factor multiplier override (defaults to 1 / cos(roofPitchDeg)) */
  roofSlopeFactor?: number;
  /** Waste percentage (e.g. 5 for 5%) */
  wastePercent?: number;
  /** Include in finishing derivations (plastering, tiling, skirting, painting) */
  includeFinishing?: boolean;
  /** Structured Eurocode 2 rebar detailing parameters for this member */
  rebarDetail?: RebarDetailConfig;
}

export interface ManualRebarLine {
  id: string;
  barMark: string;
  roleLabel: string;
  shapeCode: string;
  diameterMm: number;
  spacingMm?: number;
  barsPerMember: number;
  memberCount: number;
  shapeLengthM: number;
  shapeDiagramText?: string;
  legsMm?: {
    a?: number;
    b?: number;
    c?: number;
    d?: number;
  };
  notes?: string;
}

export interface RebarDetailConfig {
  /** Concrete cover c in mm (e.g. 50 footing, 40 grade-beam, 30 column/beam, 25 slab) */
  coverMm: number;
  /** Top longitudinal bar count (beams / stairs) */
  topBarCount: number;
  /** Top longitudinal bar diameter in mm (beams / stairs) */
  topBarDiaMm: number;
  /** Bottom longitudinal bar count (beams) or total perimeter bars (columns / shear walls) */
  bottomBarCount: number;
  /** Bottom / main bar diameter in mm */
  bottomBarDiaMm: number;
  /** Stirrup / link diameter in mm */
  stirrupDiaMm: number;
  /** Stirrup / link center-to-center spacing in mm */
  stirrupSpacingMm: number;
  /** Number of stirrup legs (2 or 4) */
  stirrupLegs: number;
  /** Bottom mesh bar diameter in mm (footings / slabs / walls / cores / stairs) */
  meshBarDiaMm: number;
  /** Bottom mesh spacing c/c in mm (footings / slabs / walls / cores / stairs) */
  meshSpacingMm: number;
  /** Optional top support mesh / secondary layer diameter in mm (slabs / walls / cores / stairs) */
  topMeshBarDiaMm?: number;
  /** Optional top support mesh / secondary layer spacing c/c in mm (slabs / walls / cores / stairs) */
  topMeshSpacingMm?: number;
  /** Hook allowance multiplier (e.g. 10 for 10d seismic hook) */
  hookMultiplier: number;
  /** Lap / anchorage multiplier (e.g. 40 for 40d column starter lap) */
  lapMultiplier: number;
  /** When true, manualLines replaces auto-generated bar rows in detailing & BBS */
  manualMode?: boolean;
  /** Fully editable manual bar rows persisted with the member */
  manualLines?: ManualRebarLine[];
}

export interface ParsedElementSpec {
  id: string;
  sheetId?: string;
  mark: string;
  memberType: StructuralComponentType;
  widthMm?: number;
  depthMm?: number;
  thicknessMm?: number;
  reinforcement: {
    mainBars?: string;
    stirrups?: string;
    mesh?: string;
    summary: string;
  };
  materialSpec: string;
  concreteGrade?: string;
  sourceNotes?: string;
}

export interface ComponentPreset {
  type: StructuralComponentType;
  label: string;
  defaultMarkPrefix: string;
  classificationId: string;
  boqDivision: BoqDivision;
  recommendedTool: 'polygon' | 'linear' | 'count';
  defaultDims: ItemDimensions;
}

export const COMPONENT_PRESETS: ComponentPreset[] = [
  {
    type: 'room-finish',
    label: 'Plaster / Paint & Floor',
    defaultMarkPrefix: 'RM',
    classificationId: 'cls-floor-area',
    boqDivision: 'Finishing',
    recommendedTool: 'polygon',
    defaultDims: { timesing: 1, depthMm: 2800, memberDepthM: 2.8, wastePercent: 5 },
  },
  {
    type: 'slab',
    label: 'Suspended Slab',
    defaultMarkPrefix: 'S',
    classificationId: 'cls-slabs',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'polygon',
    defaultDims: {
      timesing: 1,
      thicknessMm: 150,
      memberDepthM: 0.15,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'grade-beam',
    label: 'Grade Beam',
    defaultMarkPrefix: 'GB',
    classificationId: 'cls-grade-beams',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 250,
      depthMm: 400,
      overrideWidthM: 0.25,
      memberDepthM: 0.4,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'intermediate-beam',
    label: 'Intermediate Beam',
    defaultMarkPrefix: 'IB',
    classificationId: 'cls-beams',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 250,
      depthMm: 450,
      overrideWidthM: 0.25,
      memberDepthM: 0.45,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'top-tie-beam',
    label: 'Top Tie Beam',
    defaultMarkPrefix: 'TTB',
    classificationId: 'cls-beams',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 200,
      depthMm: 300,
      overrideWidthM: 0.2,
      memberDepthM: 0.3,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'beam',
    label: 'Floor Beam',
    defaultMarkPrefix: 'FB',
    classificationId: 'cls-beams',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 250,
      depthMm: 450,
      overrideWidthM: 0.25,
      memberDepthM: 0.45,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'column',
    label: 'Column',
    defaultMarkPrefix: 'C',
    classificationId: 'cls-columns',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'count',
    defaultDims: {
      timesing: 1,
      widthMm: 300,
      thicknessMm: 300,
      depthMm: 3000,
      overrideWidthM: 0.3,
      overrideLengthM: 0.3,
      memberDepthM: 3.0,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'footing',
    label: 'Pad Footing',
    defaultMarkPrefix: 'F',
    classificationId: 'cls-footings',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'count',
    defaultDims: {
      timesing: 1,
      widthMm: 1500,
      depthMm: 1500,
      thicknessMm: 450,
      overrideWidthM: 1.5,
      overrideLengthM: 1.5,
      memberDepthM: 0.45,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'shear-wall',
    label: 'Shear Wall',
    defaultMarkPrefix: 'SW',
    classificationId: 'cls-shear-walls',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 200,
      thicknessMm: 200,
      depthMm: 3000,
      overrideWidthM: 0.2,
      memberDepthM: 3.0,
      concreteGrade: 'C30/37',
      wastePercent: 5,
    },
  },
  {
    type: 'lift-core',
    label: 'Lift Core',
    defaultMarkPrefix: 'LC',
    classificationId: 'cls-lift-cores',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'polygon',
    defaultDims: {
      timesing: 1,
      widthMm: 250,
      thicknessMm: 250,
      depthMm: 3200,
      memberDepthM: 3.2,
      concreteGrade: 'C30/37',
      wastePercent: 5,
    },
  },
  {
    type: 'stair',
    label: 'Staircase',
    defaultMarkPrefix: 'ST',
    classificationId: 'cls-stairs',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'polygon',
    defaultDims: {
      timesing: 1,
      widthMm: 1200,
      thicknessMm: 150,
      depthMm: 3000,
      memberDepthM: 0.15,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
  {
    type: 'hcb-wall',
    label: 'HCB Wall',
    defaultMarkPrefix: 'W',
    classificationId: 'cls-partition-walls',
    boqDivision: 'Masonry & Blockwork',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      depthMm: 2800,
      thicknessMm: 200,
      memberDepthM: 2.8,
      hcbThicknessCm: 20,
      wastePercent: 5,
    },
  },
  {
    type: 'truss',
    label: 'Roof Truss',
    defaultMarkPrefix: 'TR',
    classificationId: 'cls-roof-truss',
    boqDivision: 'Truss & Roofing',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 100,
      depthMm: 1200,
      overrideWidthM: 0.1,
      memberDepthM: 1.2,
      roofPitchDeg: 18,
      concreteGrade: 'RHS Steel / Timber',
      wastePercent: 5,
    },
  },
  {
    type: 'roofing',
    label: 'Roofing Cover',
    defaultMarkPrefix: 'RF',
    classificationId: 'cls-roof-truss',
    boqDivision: 'Truss & Roofing',
    recommendedTool: 'polygon',
    defaultDims: {
      timesing: 1,
      thicknessMm: 5,
      memberDepthM: 0.05,
      roofPitchDeg: 18,
      concreteGrade: 'EGA-400 (0.5mm)',
      wastePercent: 8,
    },
  },
  {
    type: 'door',
    label: 'Door Opening',
    defaultMarkPrefix: 'D',
    classificationId: 'cls-doors',
    boqDivision: 'MEP & Openings',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 900,
      depthMm: 2100,
      openingWidthM: 0.9,
      openingHeightM: 2.1,
    },
  },
  {
    type: 'window',
    label: 'Window Opening',
    defaultMarkPrefix: 'WN',
    classificationId: 'cls-windows',
    boqDivision: 'MEP & Openings',
    recommendedTool: 'linear',
    defaultDims: {
      timesing: 1,
      widthMm: 1500,
      depthMm: 1200,
      openingWidthM: 1.5,
      openingHeightM: 1.2,
      sillHeightM: 0.9,
    },
  },
  {
    type: 'plumbing',
    label: 'Plumbing Fixture',
    defaultMarkPrefix: 'PF',
    classificationId: 'cls-plumbing',
    boqDivision: 'MEP & Openings',
    recommendedTool: 'count',
    defaultDims: { timesing: 1 },
  },
  {
    type: 'electrical',
    label: 'Electrical Fixture',
    defaultMarkPrefix: 'EF',
    classificationId: 'cls-electrical',
    boqDivision: 'MEP & Openings',
    recommendedTool: 'count',
    defaultDims: { timesing: 1 },
  },
  {
    type: 'custom',
    label: 'Custom Member',
    defaultMarkPrefix: 'M',
    classificationId: 'cls-slabs',
    boqDivision: 'Substructure / Superstructure Concrete',
    recommendedTool: 'polygon',
    defaultDims: {
      timesing: 1,
      widthMm: 300,
      depthMm: 300,
      thicknessMm: 200,
      memberDepthM: 0.2,
      concreteGrade: 'C25/30',
      wastePercent: 5,
    },
  },
];

export interface RebarEntry {
  id: string;
  sheetId?: string;
  /** Optional link back to the traced TakeoffItem that generated this bar entry */
  memberItemId?: string;
  member: string;
  barMark: string;
  diameterMm: number;
  shapeCode?: string;
  shapeLengthM: number;
  numBars: number;
  /** Optional manual Bar Schedule detailing breakdowns */
  memberCount?: number;
  barsPerMember?: number;
  legsMm?: {
    a?: number;
    b?: number;
    c?: number;
    d?: number;
  };
  spacingMm?: number;
  steelGrade?: string;
  notes?: string;
}

export interface TakeoffClassification {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  wallHeightMeters: number;
  defaultMeasureType: 'area' | 'linear' | 'count';
  boqDivision: BoqDivision;
  defaultMemberDepthM: number;
  hcbThicknessCm?: HcbThicknessCm;
}

export interface TakeoffItem {
  id: string;
  sheetId: string;
  classificationId: string;
  label: string;
  memberMark?: string;
  category?: string;
  componentType?: StructuralComponentType;
  boqDivision?: BoqDivision;
  reinforcementSummary?: string;
  linkedElementId?: string;
  geometryType: 'polygon' | 'linear' | 'count';
  points: Point[];
  /** Optional bounding box in sheet pixels [xMin, yMin, xMax, yMax] */
  box?: [number, number, number, number];
  dimensions?: ItemDimensions;
  bim?: BimElementMetadata;
  source: 'manual' | 'traced' | 'imported';
}

export interface GridAxisItem {
  id: string;
  label: string;
  /** Center-to-center spacing in meters from the preceding axis (0 for first axis) */
  spacingFromPrevM: number;
}

export interface StructuralGridConfig {
  enabled: boolean;
  showCcDimensions: boolean;
  snapToGrid: boolean;
  /** Origin of Grid A-1 in sheet pixel coordinates */
  originX: number;
  originY: number;
  /** Optional grid rotation angle in degrees */
  rotationDeg: number;
  /** When true, Y-axis grid lines progress in the -90° half-plane (upward on screen at 0°) */
  yInvert?: boolean;
  /** Vertical grids running North-South (X-axis spacing, labeled A, B, C...) */
  xAxes: GridAxisItem[];
  /** Horizontal grids running East-West (Y-axis spacing, labeled 1, 2, 3...) */
  yAxes: GridAxisItem[];
}

export interface PlanSheet {
  id: string;
  fileName: string;
  pageNumber: number;
  sheetCode: string;
  title: string;
  discipline: string;
  labelStatus: 'pending' | 'labeling' | 'done' | 'error';
  imageDataUrl: string;
  thumbnailUrl: string;
  storagePath?: string;
  storageUrl?: string;
  width: number;
  height: number;
  pixelsPerMeter: number | null;
  calibrationPoints?: [Point, Point];
  calibrationDistanceMeters?: number;
  structuralGrid?: StructuralGridConfig;
}

export interface BoqRateConfig {
  concreteRateEtb: number;
  formworkRateEtb: number;
  rebarRateEtb: number;
  hcb20RateEtb: number;
  hcb15RateEtb: number;
  hcb10RateEtb: number;
  trussRateEtb: number;
  roofingRateEtb: number;
  plasteringRateEtb: number;
  tilingRateEtb: number;
  skirtingRateEtb: number;
  paintingRateEtb: number;
}

export const DEFAULT_BOQ_RATES: BoqRateConfig = {
  concreteRateEtb: 14500,
  formworkRateEtb: 1250,
  rebarRateEtb: 165,
  hcb20RateEtb: 1850,
  hcb15RateEtb: 1550,
  hcb10RateEtb: 1250,
  trussRateEtb: 2850,
  roofingRateEtb: 1450,
  plasteringRateEtb: 650,
  tilingRateEtb: 2800,
  skirtingRateEtb: 480,
  paintingRateEtb: 420,
};

export interface ProjectRecord {
  id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export const DEFAULT_CLASSIFICATIONS: TakeoffClassification[] = [
  {
    id: 'cls-floor-area',
    name: 'Floor Area',
    color: '#2563EB',
    visible: true,
    wallHeightMeters: 2.8,
    defaultMeasureType: 'area',
    boqDivision: 'Finishing',
    defaultMemberDepthM: 0.15,
  },
  {
    id: 'cls-slabs',
    name: 'Slabs',
    color: '#4F46E5',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'area',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 0.15,
  },
  {
    id: 'cls-beams',
    name: 'Beams',
    color: '#0284C7',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'linear',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 0.45,
  },
  {
    id: 'cls-grade-beams',
    name: 'Grade Beams',
    color: '#0891B2',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'linear',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 0.4,
  },
  {
    id: 'cls-columns',
    name: 'Columns',
    color: '#DC2626',
    visible: true,
    wallHeightMeters: 3.0,
    defaultMeasureType: 'count',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 3.0,
  },
  {
    id: 'cls-footings',
    name: 'Footings',
    color: '#B45309',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'count',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 0.45,
  },
  {
    id: 'cls-shear-walls',
    name: 'Shear Walls',
    color: '#BE123C',
    visible: true,
    wallHeightMeters: 3.0,
    defaultMeasureType: 'linear',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 3.0,
  },
  {
    id: 'cls-lift-cores',
    name: 'Lift Cores',
    color: '#7E22CE',
    visible: true,
    wallHeightMeters: 3.2,
    defaultMeasureType: 'area',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 3.2,
  },
  {
    id: 'cls-stairs',
    name: 'Stairs',
    color: '#047857',
    visible: true,
    wallHeightMeters: 3.0,
    defaultMeasureType: 'area',
    boqDivision: 'Substructure / Superstructure Concrete',
    defaultMemberDepthM: 0.15,
  },
  {
    id: 'cls-partition-walls',
    name: 'HCB Masonry Walls',
    color: '#EA580C',
    visible: true,
    wallHeightMeters: 2.8,
    defaultMeasureType: 'linear',
    boqDivision: 'Masonry & Blockwork',
    defaultMemberDepthM: 2.8,
    hcbThicknessCm: 20,
  },
  {
    id: 'cls-roof-truss',
    name: 'Roof Truss & Covering',
    color: '#0F766E',
    visible: true,
    wallHeightMeters: 3.2,
    defaultMeasureType: 'area',
    boqDivision: 'Truss & Roofing',
    defaultMemberDepthM: 1.2,
  },
  {
    id: 'cls-doors',
    name: 'Doors',
    color: '#0D9488',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'count',
    boqDivision: 'MEP & Openings',
    defaultMemberDepthM: 2.1,
  },
  {
    id: 'cls-windows',
    name: 'Windows',
    color: '#7C3AED',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'count',
    boqDivision: 'MEP & Openings',
    defaultMemberDepthM: 1.2,
  },
  {
    id: 'cls-plumbing',
    name: 'Plumbing Fixtures',
    color: '#0369A1',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'count',
    boqDivision: 'MEP & Openings',
    defaultMemberDepthM: 0,
  },
  {
    id: 'cls-electrical',
    name: 'Electrical Fixtures',
    color: '#D97706',
    visible: true,
    wallHeightMeters: 0,
    defaultMeasureType: 'count',
    boqDivision: 'MEP & Openings',
    defaultMemberDepthM: 0,
  },
];

export function resolveClassificationIdForComponent(
  type?: StructuralComponentType | null
): string {
  switch (type) {
    case 'slab':
      return 'cls-slabs';
    case 'grade-beam':
      return 'cls-grade-beams';
    case 'beam':
    case 'intermediate-beam':
    case 'top-tie-beam':
      return 'cls-beams';
    case 'column':
      return 'cls-columns';
    case 'footing':
      return 'cls-footings';
    case 'shear-wall':
      return 'cls-shear-walls';
    case 'lift-core':
      return 'cls-lift-cores';
    case 'stair':
      return 'cls-stairs';
    case 'hcb-wall':
      return 'cls-partition-walls';
    case 'truss':
    case 'roofing':
      return 'cls-roof-truss';
    case 'door':
      return 'cls-doors';
    case 'window':
      return 'cls-windows';
    case 'plumbing':
      return 'cls-plumbing';
    case 'electrical':
      return 'cls-electrical';
    case 'room-finish':
      return 'cls-floor-area';
    default:
      return 'cls-slabs';
  }
}

export function migrateLegacyClassificationsAndItems(
  classifications: TakeoffClassification[],
  items: TakeoffItem[]
): { classifications: TakeoffClassification[]; items: TakeoffItem[] } {
  const renamedCls = classifications.map((c) => {
    if (c.id === 'cls-slabs' && /slab.*beam|beam.*slab/i.test(c.name)) {
      return { ...c, name: 'Slabs' };
    }
    if (c.id === 'cls-columns' && /column.*footing|footing.*column/i.test(c.name)) {
      return { ...c, name: 'Columns' };
    }
    return c;
  });

  const existingIds = new Set(renamedCls.map((c) => c.id));
  const missingDefaults = DEFAULT_CLASSIFICATIONS.filter((c) => !existingIds.has(c.id));
  const nextClassifications = [...renamedCls, ...missingDefaults];

  const nextItems = items.map((it) => {
    // Reassign items out of legacy lumped layers into their dedicated member layer
    if (it.classificationId === 'cls-slabs') {
      if (it.componentType === 'grade-beam') {
        return { ...it, classificationId: 'cls-grade-beams' };
      }
      if (
        it.componentType === 'beam' ||
        it.componentType === 'intermediate-beam' ||
        it.componentType === 'top-tie-beam'
      ) {
        return { ...it, classificationId: 'cls-beams' };
      }
      if (!it.componentType && it.geometryType === 'linear') {
        return { ...it, classificationId: 'cls-beams', componentType: 'beam' as const };
      }
      if (it.componentType === 'shear-wall') {
        return { ...it, classificationId: 'cls-shear-walls' };
      }
      if (it.componentType === 'lift-core') {
        return { ...it, classificationId: 'cls-lift-cores' };
      }
      if (it.componentType === 'stair') {
        return { ...it, classificationId: 'cls-stairs' };
      }
    }
    if (it.classificationId === 'cls-columns' && it.componentType === 'footing') {
      return { ...it, classificationId: 'cls-footings' };
    }
    return it;
  });

  return { classifications: nextClassifications, items: nextItems };
}
