import {
  HcbThicknessCm,
  isBeamComponentType,
  ItemDimensions,
  StructuralComponentType,
} from './takeoff';

export type MaterialCategory = 'concrete' | 'rebar' | 'masonry' | 'steel';

export interface StructuralMaterial {
  id: string;
  name: string;
  category: MaterialCategory;
  /** Unit weight gamma in kN/m^3 */
  unitWeightKnM3: number;
  /** Modulus of elasticity E in GPa */
  elasticModulusGpa: number;
  /** Characteristic strength fck (concrete/masonry) or fy (rebar/steel) in MPa */
  strengthMpa: number;
  /** Poisson's ratio nu */
  poissonRatio: number;
  /** Display color hex */
  color: string;
  /** Optional notes / standard code reference */
  notes?: string;
}

export type MemberElementKind =
  | 'column'
  | 'beam'
  | 'grade-beam'
  | 'intermediate-beam'
  | 'top-tie-beam'
  | 'slab'
  | 'shear-wall'
  | 'lift-core'
  | 'stair'
  | 'wall'
  | 'footing';

export type MemberShape = 'rectangular' | 'circular' | 'slab' | 'wall' | 'pad-footing';

export interface MemberSection {
  id: string;
  name: string;
  markPrefix: string;
  elementKind: MemberElementKind;
  materialId: string;
  shape: MemberShape;
  /** Width b (or diameter for circular column) in mm */
  widthMm: number;
  /** Depth h (beams/footing length) or height H (columns/walls) in mm */
  depthMm: number;
  /** Thickness t (slab/wall/pad footing depth) or column side t in mm */
  thicknessMm: number;
  /** HCB block thickness for masonry walls */
  hcbThicknessCm?: HcbThicknessCm;
  /** Concrete cover c in mm */
  coverMm: number;
  /** Reinforcement detailing note */
  rebarSummary: string;
  /** Display color hex */
  color: string;
}

export interface EtabsLibraryState {
  materials: StructuralMaterial[];
  sections: MemberSection[];
}

export interface SectionProperties {
  areaCm2: number;
  ixxCm4: number;
  iyyCm4: number;
  selfWeightLabel: string;
  selfWeightValue: number;
  selfWeightUnit: 'kN/m' | 'kN/m²' | 'kN';
}

export const DEFAULT_ETABS_MATERIALS: StructuralMaterial[] = [
  {
    id: 'mat-c25',
    name: 'C25/30',
    category: 'concrete',
    unitWeightKnM3: 25,
    elasticModulusGpa: 31,
    strengthMpa: 25,
    poissonRatio: 0.2,
    color: '#64748B',
    notes: 'EC2 structural concrete for beams, slabs, footings & standard columns',
  },
  {
    id: 'mat-c30',
    name: 'C30/37',
    category: 'concrete',
    unitWeightKnM3: 25,
    elasticModulusGpa: 33,
    strengthMpa: 30,
    poissonRatio: 0.2,
    color: '#475569',
    notes: 'High-strength concrete for heavy columns, transfer beams & mats',
  },
  {
    id: 'mat-c20',
    name: 'C20/25',
    category: 'concrete',
    unitWeightKnM3: 24.5,
    elasticModulusGpa: 30,
    strengthMpa: 20,
    poissonRatio: 0.2,
    color: '#94A3B8',
    notes: 'Lean / blinding concrete & light ground slabs',
  },
  {
    id: 'mat-s460',
    name: 'S-460',
    category: 'rebar',
    unitWeightKnM3: 78.5,
    elasticModulusGpa: 200,
    strengthMpa: 460,
    poissonRatio: 0.3,
    color: '#DC2626',
    notes: 'Deformed ribbed reinforcing bar (BS 4449 / EC2)',
  },
  {
    id: 'mat-hcb20',
    name: 'HCB-20',
    category: 'masonry',
    unitWeightKnM3: 12.5,
    elasticModulusGpa: 4.5,
    strengthMpa: 4.0,
    poissonRatio: 0.2,
    color: '#EA580C',
    notes: '20 cm hollow concrete blockwork with 1:4 cement mortar',
  },
  {
    id: 'mat-s275',
    name: 'S275 Steel',
    category: 'steel',
    unitWeightKnM3: 78.5,
    elasticModulusGpa: 210,
    strengthMpa: 275,
    poissonRatio: 0.3,
    color: '#0284C7',
    notes: 'Structural RHS/CHS steel for roof trusses & purlins',
  },
];

export const DEFAULT_MEMBER_SECTIONS: MemberSection[] = [
  {
    id: 'sec-c1',
    name: 'C1 300×300',
    markPrefix: 'C',
    elementKind: 'column',
    materialId: 'mat-c25',
    shape: 'rectangular',
    widthMm: 300,
    depthMm: 3000,
    thicknessMm: 300,
    coverMm: 30,
    rebarSummary: '8Ø16, Ø8@150 links',
    color: '#DC2626',
  },
  {
    id: 'sec-c2',
    name: 'C2 400×400',
    markPrefix: 'C',
    elementKind: 'column',
    materialId: 'mat-c30',
    shape: 'rectangular',
    widthMm: 400,
    depthMm: 3200,
    thicknessMm: 400,
    coverMm: 35,
    rebarSummary: '8Ø20, Ø8@120 links',
    color: '#B91C1C',
  },
  {
    id: 'sec-c3',
    name: 'C3 Ø400',
    markPrefix: 'C',
    elementKind: 'column',
    materialId: 'mat-c30',
    shape: 'circular',
    widthMm: 400,
    depthMm: 3000,
    thicknessMm: 400,
    coverMm: 35,
    rebarSummary: '8Ø16, Ø8@150 spiral',
    color: '#E11D48',
  },
  {
    id: 'sec-gb1',
    name: 'GB1 250×400',
    markPrefix: 'GB',
    elementKind: 'grade-beam',
    materialId: 'mat-c25',
    shape: 'rectangular',
    widthMm: 250,
    depthMm: 400,
    thicknessMm: 250,
    coverMm: 40,
    rebarSummary: '3Ø16 Top, 3Ø16 Bot, Ø8@150',
    color: '#4F46E5',
  },
  {
    id: 'sec-b1',
    name: 'B1 250×450',
    markPrefix: 'B',
    elementKind: 'beam',
    materialId: 'mat-c25',
    shape: 'rectangular',
    widthMm: 250,
    depthMm: 450,
    thicknessMm: 250,
    coverMm: 30,
    rebarSummary: '3Ø16 Top, 4Ø16 Bot, Ø8@150',
    color: '#2563EB',
  },
  {
    id: 'sec-ib1',
    name: 'IB1 200×400',
    markPrefix: 'IB',
    elementKind: 'intermediate-beam',
    materialId: 'mat-c25',
    shape: 'rectangular',
    widthMm: 200,
    depthMm: 400,
    thicknessMm: 200,
    coverMm: 30,
    rebarSummary: '2Ø14 Top, 3Ø14 Bot, Ø8@180',
    color: '#0EA5E9',
  },
  {
    id: 'sec-ttb1',
    name: 'TTB1 200×300',
    markPrefix: 'TTB',
    elementKind: 'top-tie-beam',
    materialId: 'mat-c25',
    shape: 'rectangular',
    widthMm: 200,
    depthMm: 300,
    thicknessMm: 200,
    coverMm: 30,
    rebarSummary: '2Ø12 Top, 2Ø12 Bot, Ø8@200',
    color: '#6366F1',
  },
  {
    id: 'sec-s150',
    name: 'S150 Slab',
    markPrefix: 'S',
    elementKind: 'slab',
    materialId: 'mat-c25',
    shape: 'slab',
    widthMm: 1000,
    depthMm: 150,
    thicknessMm: 150,
    coverMm: 25,
    rebarSummary: 'Ø10@200 B/W, Top Ø8@200',
    color: '#3B82F6',
  },
  {
    id: 'sec-s200',
    name: 'S200 Flat Slab',
    markPrefix: 'S',
    elementKind: 'slab',
    materialId: 'mat-c30',
    shape: 'slab',
    widthMm: 1000,
    depthMm: 200,
    thicknessMm: 200,
    coverMm: 25,
    rebarSummary: 'Ø12@150 B/W, Top Ø10@200',
    color: '#1D4ED8',
  },
  {
    id: 'sec-w200',
    name: 'W200 HCB Wall',
    markPrefix: 'W',
    elementKind: 'wall',
    materialId: 'mat-hcb20',
    shape: 'wall',
    widthMm: 200,
    depthMm: 2800,
    thicknessMm: 200,
    hcbThicknessCm: 20,
    coverMm: 0,
    rebarSummary: 'Plaster 2 sides, lintel @2.1m',
    color: '#EA580C',
  },
  {
    id: 'sec-w150',
    name: 'W150 Partition',
    markPrefix: 'W',
    elementKind: 'wall',
    materialId: 'mat-hcb20',
    shape: 'wall',
    widthMm: 150,
    depthMm: 2800,
    thicknessMm: 150,
    hcbThicknessCm: 15,
    coverMm: 0,
    rebarSummary: 'Internal 15cm HCB partition',
    color: '#F97316',
  },
  {
    id: 'sec-f1',
    name: 'F1 1500×1500×450',
    markPrefix: 'F',
    elementKind: 'footing',
    materialId: 'mat-c25',
    shape: 'pad-footing',
    widthMm: 1500,
    depthMm: 1500,
    thicknessMm: 450,
    coverMm: 50,
    rebarSummary: 'Ø12@150 B/W bottom mesh',
    color: '#0F766E',
  },
  {
    id: 'sec-f2',
    name: 'F2 2000×2000×550',
    markPrefix: 'F',
    elementKind: 'footing',
    materialId: 'mat-c30',
    shape: 'pad-footing',
    widthMm: 2000,
    depthMm: 2000,
    thicknessMm: 550,
    coverMm: 50,
    rebarSummary: 'Ø16@150 B/W bottom mesh',
    color: '#0D9488',
  },
  {
    id: 'sec-sw1',
    name: 'SW1 200mm RC Wall',
    markPrefix: 'SW',
    elementKind: 'shear-wall',
    materialId: 'mat-c30',
    shape: 'wall',
    widthMm: 200,
    depthMm: 3000,
    thicknessMm: 200,
    coverMm: 30,
    rebarSummary: '2×Ø12@150 V, Ø10@200 H, boundary 4Ø16',
    color: '#BE123C',
  },
  {
    id: 'sec-lc1',
    name: 'LC1 250mm Lift Core',
    markPrefix: 'LC',
    elementKind: 'lift-core',
    materialId: 'mat-c30',
    shape: 'wall',
    widthMm: 250,
    depthMm: 3200,
    thicknessMm: 250,
    coverMm: 35,
    rebarSummary: '2×Ø12@150 V/H, corners 6Ø16',
    color: '#7E22CE',
  },
  {
    id: 'sec-st1',
    name: 'ST1 150mm RC Stair',
    markPrefix: 'ST',
    elementKind: 'stair',
    materialId: 'mat-c25',
    shape: 'slab',
    widthMm: 1200,
    depthMm: 3000,
    thicknessMm: 150,
    coverMm: 25,
    rebarSummary: 'Main Ø12@150, Dist Ø8@200',
    color: '#047857',
  },
];

export const DEFAULT_ETABS_LIBRARY: EtabsLibraryState = {
  materials: DEFAULT_ETABS_MATERIALS,
  sections: DEFAULT_MEMBER_SECTIONS,
};

export const ETABS_STORAGE_KEY = 'feysel_cad_etabs_library_v1';

export function loadEtabsLibrary(): EtabsLibraryState {
  try {
    const raw = window.localStorage.getItem(ETABS_STORAGE_KEY);
    if (!raw) return DEFAULT_ETABS_LIBRARY;
    const parsed = JSON.parse(raw) as Partial<EtabsLibraryState>;
    const materials =
      Array.isArray(parsed.materials) && parsed.materials.length > 0
        ? parsed.materials
        : DEFAULT_ETABS_MATERIALS;
    const rawSections =
      Array.isArray(parsed.sections) && parsed.sections.length > 0
        ? parsed.sections
        : DEFAULT_MEMBER_SECTIONS;
    const existingKinds = new Set(rawSections.map((s) => s.elementKind));
    const missingDefaultSections = DEFAULT_MEMBER_SECTIONS.filter(
      (s) => !existingKinds.has(s.elementKind)
    );
    return { materials, sections: [...rawSections, ...missingDefaultSections] };
  } catch {
    return DEFAULT_ETABS_LIBRARY;
  }
}

export function saveEtabsLibrary(library: EtabsLibraryState): void {
  try {
    window.localStorage.setItem(ETABS_STORAGE_KEY, JSON.stringify(library));
  } catch {
    // Ignore storage quota errors
  }
}

export function memberKindToComponentType(kind: MemberElementKind): StructuralComponentType {
  if (kind === 'wall') return 'hcb-wall';
  return kind;
}

export function componentTypeToMemberKinds(type: StructuralComponentType): MemberElementKind[] {
  if (type === 'hcb-wall') return ['wall'];
  if (type === 'column') return ['column'];
  if (type === 'footing') return ['footing'];
  if (type === 'slab') return ['slab'];
  if (type === 'shear-wall') return ['shear-wall'];
  if (type === 'lift-core') return ['lift-core'];
  if (type === 'stair') return ['stair'];
  if (type === 'grade-beam') return ['grade-beam', 'beam'];
  if (type === 'intermediate-beam') return ['intermediate-beam', 'beam'];
  if (type === 'top-tie-beam') return ['top-tie-beam', 'beam'];
  if (isBeamComponentType(type)) return ['beam', 'grade-beam', 'intermediate-beam', 'top-tie-beam'];
  return [];
}

export function memberKindLabel(kind: MemberElementKind): string {
  switch (kind) {
    case 'column':
      return 'Column';
    case 'grade-beam':
      return 'Grade Beam';
    case 'intermediate-beam':
      return 'Intermediate Beam';
    case 'top-tie-beam':
      return 'Top Tie Beam';
    case 'beam':
      return 'Floor Beam';
    case 'slab':
      return 'Slab';
    case 'shear-wall':
      return 'Shear Wall';
    case 'lift-core':
      return 'Lift Core';
    case 'stair':
      return 'Stair';
    case 'wall':
      return 'Wall';
    case 'footing':
      return 'Pad Footing';
  }
}

export function computeSectionProperties(
  section: MemberSection,
  material: StructuralMaterial | undefined
): SectionProperties {
  const gamma = material?.unitWeightKnM3 ?? 25;
  const bCm = Math.max(1, section.widthMm) / 10;
  const tCm = Math.max(1, section.thicknessMm) / 10;
  const hCm = Math.max(1, section.depthMm) / 10;

  if (section.elementKind === 'column') {
    if (section.shape === 'circular') {
      const r = bCm / 2;
      const areaCm2 = Math.PI * r * r;
      const iCm4 = (Math.PI * Math.pow(bCm, 4)) / 64;
      const selfWeightValue = (areaCm2 / 10000) * gamma;
      return {
        areaCm2,
        ixxCm4: iCm4,
        iyyCm4: iCm4,
        selfWeightValue,
        selfWeightUnit: 'kN/m',
        selfWeightLabel: `${selfWeightValue.toFixed(2)} kN/m`,
      };
    }
    const areaCm2 = bCm * tCm;
    const ixxCm4 = (bCm * Math.pow(tCm, 3)) / 12;
    const iyyCm4 = (tCm * Math.pow(bCm, 3)) / 12;
    const selfWeightValue = (areaCm2 / 10000) * gamma;
    return {
      areaCm2,
      ixxCm4,
      iyyCm4,
      selfWeightValue,
      selfWeightUnit: 'kN/m',
      selfWeightLabel: `${selfWeightValue.toFixed(2)} kN/m`,
    };
  }

  if (section.elementKind === 'slab' || section.elementKind === 'stair') {
    const tM = Math.max(0.02, section.thicknessMm / 1000);
    const areaCm2 = 100 * tCm; // per 1 m strip
    const ixxCm4 = (100 * Math.pow(tCm, 3)) / 12;
    const iyyCm4 = (tCm * Math.pow(100, 3)) / 12;
    const selfWeightValue = tM * gamma;
    return {
      areaCm2,
      ixxCm4,
      iyyCm4,
      selfWeightValue,
      selfWeightUnit: 'kN/m²',
      selfWeightLabel: `${selfWeightValue.toFixed(2)} kN/m²`,
    };
  }

  if (
    section.elementKind === 'wall' ||
    section.elementKind === 'shear-wall' ||
    section.elementKind === 'lift-core'
  ) {
    const tM = Math.max(0.05, section.thicknessMm / 1000);
    const areaCm2 = 100 * tCm;
    const ixxCm4 = (100 * Math.pow(tCm, 3)) / 12;
    const iyyCm4 = (tCm * Math.pow(100, 3)) / 12;
    const selfWeightValue = tM * gamma;
    return {
      areaCm2,
      ixxCm4,
      iyyCm4,
      selfWeightValue,
      selfWeightUnit: 'kN/m²',
      selfWeightLabel: `${selfWeightValue.toFixed(2)} kN/m²`,
    };
  }

  if (section.elementKind === 'footing') {
    const areaCm2 = bCm * hCm;
    const ixxCm4 = (bCm * Math.pow(hCm, 3)) / 12;
    const iyyCm4 = (hCm * Math.pow(bCm, 3)) / 12;
    const volumeM3 = (section.widthMm / 1000) * (section.depthMm / 1000) * (section.thicknessMm / 1000);
    const selfWeightValue = volumeM3 * gamma;
    return {
      areaCm2,
      ixxCm4,
      iyyCm4,
      selfWeightValue,
      selfWeightUnit: 'kN',
      selfWeightLabel: `${selfWeightValue.toFixed(2)} kN`,
    };
  }

  // Beam family
  const areaCm2 = bCm * hCm;
  const ixxCm4 = (bCm * Math.pow(hCm, 3)) / 12;
  const iyyCm4 = (hCm * Math.pow(bCm, 3)) / 12;
  const selfWeightValue = (areaCm2 / 10000) * gamma;
  return {
    areaCm2,
    ixxCm4,
    iyyCm4,
    selfWeightValue,
    selfWeightUnit: 'kN/m',
    selfWeightLabel: `${selfWeightValue.toFixed(2)} kN/m`,
  };
}

export function buildItemDimensionsFromSection(
  section: MemberSection,
  material: StructuralMaterial | undefined
): ItemDimensions {
  const matName = material?.name || 'C25/30';
  if (section.elementKind === 'column') {
    const sideT = section.shape === 'circular' ? section.widthMm : section.thicknessMm;
    return {
      timesing: 1,
      widthMm: section.widthMm,
      thicknessMm: sideT,
      depthMm: section.depthMm,
      overrideWidthM: section.widthMm / 1000,
      overrideLengthM: sideT / 1000,
      memberDepthM: section.depthMm / 1000,
      concreteGrade: matName,
      wastePercent: 5,
    };
  }
  if (section.elementKind === 'footing') {
    return {
      timesing: 1,
      widthMm: section.widthMm,
      depthMm: section.depthMm,
      thicknessMm: section.thicknessMm,
      overrideWidthM: section.widthMm / 1000,
      overrideLengthM: section.depthMm / 1000,
      memberDepthM: section.thicknessMm / 1000,
      concreteGrade: matName,
      wastePercent: 5,
    };
  }
  if (section.elementKind === 'slab' || section.elementKind === 'stair') {
    return {
      timesing: 1,
      widthMm: section.elementKind === 'stair' ? section.widthMm : undefined,
      depthMm: section.elementKind === 'stair' ? section.depthMm : undefined,
      thicknessMm: section.thicknessMm,
      memberDepthM: section.thicknessMm / 1000,
      concreteGrade: matName,
      wastePercent: 5,
    };
  }
  if (section.elementKind === 'shear-wall' || section.elementKind === 'lift-core') {
    return {
      timesing: 1,
      widthMm: section.thicknessMm,
      thicknessMm: section.thicknessMm,
      depthMm: section.depthMm,
      overrideWidthM: section.thicknessMm / 1000,
      memberDepthM: section.depthMm / 1000,
      concreteGrade: matName,
      wastePercent: 5,
    };
  }
  if (section.elementKind === 'wall') {
    const hcb: HcbThicknessCm = section.hcbThicknessCm ?? (section.thicknessMm <= 120 ? 10 : section.thicknessMm <= 170 ? 15 : 20);
    return {
      timesing: 1,
      thicknessMm: section.thicknessMm,
      depthMm: section.depthMm,
      memberDepthM: section.depthMm / 1000,
      hcbThicknessCm: hcb,
      concreteGrade: matName,
      wastePercent: 5,
    };
  }
  // Beams
  return {
    timesing: 1,
    widthMm: section.widthMm,
    depthMm: section.depthMm,
    overrideWidthM: section.widthMm / 1000,
    memberDepthM: section.depthMm / 1000,
    concreteGrade: matName,
    wastePercent: 5,
  };
}
