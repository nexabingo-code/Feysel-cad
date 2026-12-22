import { StructuralComponentType } from './takeoff';

export type BimDiscipline = 'STR' | 'ARC' | 'MEP' | 'FIN';

export type BimLod = '100' | '200' | '300' | '350' | '400';

export type BimPhase =
  | 'Existing'
  | 'Substructure'
  | 'Superstructure'
  | 'Envelope'
  | 'MEP'
  | 'Finishes'
  | 'Demolish';

export type IfcEntityClass =
  | 'IfcFooting'
  | 'IfcColumn'
  | 'IfcBeam'
  | 'IfcSlab'
  | 'IfcWall'
  | 'IfcWallStandardCase'
  | 'IfcStair'
  | 'IfcRoof'
  | 'IfcDoor'
  | 'IfcWindow'
  | 'IfcSpace'
  | 'IfcFlowTerminal'
  | 'IfcDistributionControlElement'
  | 'IfcBuildingElementProxy';

export interface BimElementMetadata {
  ifcClass?: IfcEntityClass;
  ifcGlobalId?: string;
  discipline?: BimDiscipline;
  lod?: BimLod;
  phase?: BimPhase;
  levelId?: string;
  fireRating?: string;
  omniClass?: string;
  zone?: string;
  status?: 'Design' | 'Approved' | 'Issued' | 'As-Built';
  notes?: string;
}

export interface BuildingLevel {
  id: string;
  name: string;
  code: string;
  /** Finished floor elevation above project datum (0.000m) */
  elevationM: number;
  /** Floor-to-floor storey height in meters */
  storeyHeightM: number;
  /** Visibility toggle in federated 3D BIM view */
  visible: boolean;
  /** Optional assigned sheetId that defines plan geometry on this level */
  sheetId?: string;
  /** Whether this level is a substructure/foundation level */
  isFoundation?: boolean;
  /** Color accent for level datum & schedule display */
  color?: string;
}

export type ClashSeverity = 'hard' | 'warning' | 'info';

export interface BimClashIssue {
  id: string;
  code: string;
  severity: ClashSeverity;
  category:
    | 'STR × STR'
    | 'STR × ARC'
    | 'STR × MEP'
    | 'ARC × MEP'
    | 'Opening Host'
    | 'Model QA';
  title: string;
  description: string;
  recommendation: string;
  levelId?: string;
  sheetId: string;
  itemIds: string[];
  location?: { xM: number; yM: number; zM: number };
  overlapVolumeM3?: number;
  resolved?: boolean;
}

export type BimColorMode = 'material' | 'discipline' | 'phase' | 'clash';

export interface BimProjectSettings {
  siteName: string;
  buildingName: string;
  projectNumber: string;
  author: string;
  organization: string;
  coordinateSystem: string;
  northAngleDeg: number;
  defaultLod: BimLod;
}

export const DEFAULT_BIM_SETTINGS: BimProjectSettings = {
  siteName: 'Main Project Site',
  buildingName: 'Primary Building',
  projectNumber: 'BIM-2026-001',
  author: 'Structural / BIM Team',
  organization: 'FEYSEL BIM',
  coordinateSystem: 'Local Datum (m)',
  northAngleDeg: 0,
  defaultLod: '300',
};

export const BIM_DISCIPLINE_META: Record<
  BimDiscipline,
  { label: string; color: string; short: string }
> = {
  STR: { label: 'Structural', color: '#3B82F6', short: 'STR' },
  ARC: { label: 'Architectural', color: '#F59E0B', short: 'ARC' },
  MEP: { label: 'MEP Systems', color: '#10B981', short: 'MEP' },
  FIN: { label: 'Finishes & Spaces', color: '#A855F7', short: 'FIN' },
};

export const BIM_PHASE_META: Record<
  BimPhase,
  { label: string; order: number; color: string; description: string }
> = {
  Existing: {
    label: 'Existing',
    order: 0,
    color: '#64748B',
    description: 'Pre-existing structure retained on site',
  },
  Substructure: {
    label: 'Substructure',
    order: 1,
    color: '#B45309',
    description: 'Footings, foundation pedestals, grade beams & ground slab',
  },
  Superstructure: {
    label: 'Superstructure',
    order: 2,
    color: '#2563EB',
    description: 'Columns, shear walls, lift cores, floor beams, slabs & stairs',
  },
  Envelope: {
    label: 'Envelope & Openings',
    order: 3,
    color: '#EA580C',
    description: 'Masonry walls, roof trusses, roofing cover, doors & windows',
  },
  MEP: {
    label: 'MEP Rough-In',
    order: 4,
    color: '#059669',
    description: 'Plumbing risers, sanitary fixtures & electrical panels',
  },
  Finishes: {
    label: 'Finishes & Spaces',
    order: 5,
    color: '#7C3AED',
    description: 'Floor tiling, skirting, plastering & room zones',
  },
  Demolish: {
    label: 'Demolish',
    order: 6,
    color: '#DC2626',
    description: 'Elements marked for removal / demolition',
  },
};

export function componentTypeToIfcClass(type: StructuralComponentType): IfcEntityClass {
  switch (type) {
    case 'footing':
      return 'IfcFooting';
    case 'column':
      return 'IfcColumn';
    case 'beam':
    case 'grade-beam':
    case 'intermediate-beam':
    case 'top-tie-beam':
    case 'truss':
      return 'IfcBeam';
    case 'slab':
      return 'IfcSlab';
    case 'shear-wall':
    case 'lift-core':
      return 'IfcWall';
    case 'hcb-wall':
      return 'IfcWallStandardCase';
    case 'stair':
      return 'IfcStair';
    case 'roofing':
      return 'IfcRoof';
    case 'door':
      return 'IfcDoor';
    case 'window':
      return 'IfcWindow';
    case 'room-finish':
      return 'IfcSpace';
    case 'plumbing':
      return 'IfcFlowTerminal';
    case 'electrical':
      return 'IfcDistributionControlElement';
    default:
      return 'IfcBuildingElementProxy';
  }
}

export function componentTypeToDiscipline(type: StructuralComponentType): BimDiscipline {
  switch (type) {
    case 'footing':
    case 'column':
    case 'beam':
    case 'grade-beam':
    case 'intermediate-beam':
    case 'top-tie-beam':
    case 'slab':
    case 'shear-wall':
    case 'lift-core':
    case 'stair':
    case 'truss':
      return 'STR';
    case 'hcb-wall':
    case 'door':
    case 'window':
    case 'roofing':
      return 'ARC';
    case 'plumbing':
    case 'electrical':
      return 'MEP';
    case 'room-finish':
      return 'FIN';
    default:
      return 'STR';
  }
}

export function componentTypeToDefaultPhase(
  type: StructuralComponentType,
  label = ''
): BimPhase {
  const low = label.toLowerCase();
  if (type === 'footing' || type === 'grade-beam') return 'Substructure';
  if (
    type === 'slab' &&
    (low.includes('ground') || low.includes('sog') || low.includes('raft') || low.includes('sub'))
  ) {
    return 'Substructure';
  }
  if (
    type === 'column' ||
    type === 'beam' ||
    type === 'intermediate-beam' ||
    type === 'top-tie-beam' ||
    type === 'slab' ||
    type === 'shear-wall' ||
    type === 'lift-core' ||
    type === 'stair'
  ) {
    return 'Superstructure';
  }
  if (type === 'hcb-wall' || type === 'door' || type === 'window' || type === 'truss' || type === 'roofing') {
    return 'Envelope';
  }
  if (type === 'plumbing' || type === 'electrical') return 'MEP';
  if (type === 'room-finish') return 'Finishes';
  return 'Superstructure';
}

export function componentTypeToOmniClass(type: StructuralComponentType): string {
  switch (type) {
    case 'footing':
      return '23-13 13 00';
    case 'column':
      return '23-13 21 00';
    case 'beam':
    case 'grade-beam':
    case 'intermediate-beam':
    case 'top-tie-beam':
      return '23-13 23 00';
    case 'slab':
      return '23-13 25 00';
    case 'shear-wall':
    case 'lift-core':
      return '23-13 27 00';
    case 'stair':
      return '23-17 19 00';
    case 'hcb-wall':
      return '23-15 11 00';
    case 'door':
      return '23-17 11 00';
    case 'window':
      return '23-17 13 00';
    case 'truss':
    case 'roofing':
      return '23-15 17 00';
    case 'room-finish':
      return '23-15 21 00';
    case 'plumbing':
      return '23-27 29 00';
    case 'electrical':
      return '23-35 23 00';
    default:
      return '23-13 00 00';
  }
}

export const BIM_LEVEL_COLORS = [
  '#B45309',
  '#2563EB',
  '#0891B2',
  '#059669',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
];

export const DEFAULT_BUILDING_LEVELS_KEY = 'feysel_cad_bim_levels_v1';
export const DEFAULT_BIM_SETTINGS_KEY = 'feysel_cad_bim_settings_v1';
