import * as THREE from 'three';
import {
  isBeamComponentType,
  PlanSheet,
  Point,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics } from './geometry';
import { computeGridGeometry } from './gridSystem';
import {
  BIM_DISCIPLINE_META,
  BIM_PHASE_META,
  BimColorMode,
  BimDiscipline,
  BimPhase,
  BuildingLevel,
  componentTypeToDefaultPhase,
  componentTypeToDiscipline,
} from '../types/bim';

export type StructuralFilterMode = 'all' | 'rc-frame' | 'envelope-mep' | 'STR' | 'ARC' | 'MEP' | 'FIN';

export interface BuiltSceneStats {
  totalMembers: number;
  visibleMembers: number;
  footingCount: number;
  columnCount: number;
  beamCount: number;
  slabCount: number;
  wallCount: number;
  openingCount: number;
  finishCount: number;
  mepCount: number;
  boundingBox: THREE.Box3;
  pixelsPerMeter: number;
  isCalibrated: boolean;
}

export interface SelectableMemberEntry {
  itemId: string;
  group: THREE.Group;
  meshes: THREE.Mesh[];
  edgeLines: THREE.LineSegments[];
  baseY: number;
  explodeLayer: number;
  accentColor: THREE.Color;
  discipline?: BimDiscipline;
  phase?: BimPhase;
  levelId?: string;
}

export interface BuiltStructuralModel {
  root: THREE.Group;
  floorPlane: THREE.Mesh | null;
  gridHelper: THREE.GridHelper;
  members: Map<string, SelectableMemberEntry>;
  stats: BuiltSceneStats;
}

function createConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d4d8df';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle formwork panel lines
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.stroke();

    // Deterministic aggregate grain
    for (let i = 0; i < 900; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137 + Math.floor(i / 256) * 29) % 256;
      const shade = i % 3 === 0 ? 'rgba(71,85,105,0.12)' : 'rgba(255,255,255,0.16)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createHcbWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c9ccd1';
    ctx.fillRect(0, 0, 256, 256);

    const rows = 8;
    const cols = 4;
    const rowH = 256 / rows;
    const colW = 256 / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW / 2);
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset;
        const y = r * rowH;
        const v = ((r * 7 + c * 13) & 3) * 4;
        ctx.fillStyle = `rgb(${194 + v}, ${198 + v}, ${204 + v})`;
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      }
    }

    ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
    ctx.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * rowH);
      ctx.lineTo(256, r * rowH);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createFloorTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 256, 256);
    const step = 64;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createRoofDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(x, 0, 5, 256);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(x + 5, 0, 4, 256);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  return tex;
}

function createGridBubbleTexture(label: string, kind: 'x' | 'y'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 96, 96);
    ctx.beginPath();
    ctx.arc(48, 48, 38, 0, Math.PI * 2);
    ctx.fillStyle = kind === 'x' ? '#0f172a' : '#0369a1';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 3), 48, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function resolveStructuralType(
  item: TakeoffItem,
  cls?: TakeoffClassification
): StructuralComponentType {
  if (item.componentType) return item.componentType;
  if (item.classificationId === 'cls-columns') return 'column';
  if (item.classificationId === 'cls-footings') return 'footing';
  if (item.classificationId === 'cls-beams') return 'beam';
  if (item.classificationId === 'cls-grade-beams') return 'grade-beam';
  if (item.classificationId === 'cls-shear-walls') return 'shear-wall';
  if (item.classificationId === 'cls-lift-cores') return 'lift-core';
  if (item.classificationId === 'cls-stairs') return 'stair';
  if (item.classificationId === 'cls-partition-walls') return 'hcb-wall';
  if (item.classificationId === 'cls-doors') return 'door';
  if (item.classificationId === 'cls-windows') return 'window';
  if (item.classificationId === 'cls-plumbing') return 'plumbing';
  if (item.classificationId === 'cls-electrical') return 'electrical';
  if (item.classificationId === 'cls-floor-area') return 'room-finish';
  if (item.classificationId === 'cls-roof-truss') {
    return item.geometryType === 'linear' ? 'truss' : 'roofing';
  }
  if (item.classificationId === 'cls-slabs') {
    return item.geometryType === 'linear' ? 'beam' : 'slab';
  }
  if (cls?.boqDivision === 'Truss & Roofing') {
    return item.geometryType === 'linear' ? 'truss' : 'roofing';
  }
  if (cls?.boqDivision === 'Masonry & Blockwork') return 'hcb-wall';
  if (cls?.boqDivision === 'Substructure / Superstructure Concrete') {
    return item.geometryType === 'linear'
      ? 'beam'
      : item.geometryType === 'count'
      ? 'column'
      : 'slab';
  }
  return item.geometryType === 'linear'
    ? 'hcb-wall'
    : item.geometryType === 'count'
    ? 'custom'
    : 'room-finish';
}

function matchesFilter(
  type: StructuralComponentType,
  filter: StructuralFilterMode,
  itemDiscipline?: BimDiscipline
): boolean {
  if (filter === 'all') return true;
  if (filter === 'STR' || filter === 'ARC' || filter === 'MEP' || filter === 'FIN') {
    const disc = itemDiscipline || componentTypeToDiscipline(type);
    return disc === filter;
  }
  if (filter === 'rc-frame') {
    return (
      type === 'footing' ||
      type === 'column' ||
      isBeamComponentType(type) ||
      type === 'slab' ||
      type === 'shear-wall' ||
      type === 'lift-core' ||
      type === 'stair' ||
      type === 'truss' ||
      type === 'custom'
    );
  }
  return (
    type === 'hcb-wall' ||
    type === 'door' ||
    type === 'window' ||
    type === 'room-finish' ||
    type === 'roofing' ||
    type === 'plumbing' ||
    type === 'electrical'
  );
}

function addEdges(
  geometry: THREE.BufferGeometry,
  colorHex: number,
  opacity: number,
  edgeLines: THREE.LineSegments[]
): THREE.LineSegments {
  const edgesGeo = new THREE.EdgesGeometry(geometry, 24);
  const lineMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
  });
  lineMat.userData.baseColor = colorHex;
  lineMat.userData.baseOpacity = opacity;
  const lines = new THREE.LineSegments(edgesGeo, lineMat);
  lines.raycast = () => {}; // Keep raycasting strictly on solid meshes
  edgeLines.push(lines);
  return lines;
}

function registerMesh(
  mesh: THREE.Mesh,
  itemId: string,
  meshes: THREE.Mesh[],
  castShadow = true,
  receiveShadow = true
) {
  mesh.userData.itemId = itemId;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  if (mat && 'emissive' in mat) {
    mat.userData.baseEmissive = mat.emissive.getHex();
    mat.userData.baseEmissiveIntensity = mat.emissiveIntensity;
    if ('color' in mat && mat.color) {
      mat.userData.baseColorHex = mat.color.getHex();
    }
  }
  meshes.push(mesh);
}

function buildExtrudedPolygonGeometry(
  worldPoints: Array<{ x: number; z: number }>,
  height: number,
  bevel = false
): THREE.BufferGeometry | null {
  if (worldPoints.length < 3 || height <= 0) return null;
  const shape = new THREE.Shape();
  // Because rotateX(-PI/2) maps shape (sx, sy, sz) -> (sx, sz, -sy),
  // passing (worldX, -worldZ) aligns extruded geometry identically with world (X, Y, Z).
  shape.moveTo(worldPoints[0].x, -worldPoints[0].z);
  for (let i = 1; i < worldPoints.length; i++) {
    shape.lineTo(worldPoints[i].x, -worldPoints[i].z);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.012 : 0,
    bevelSize: bevel ? 0.012 : 0,
    bevelSegments: bevel ? 2 : 1,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildStructuralSceneModel(options: {
  sheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  filterMode: StructuralFilterMode;
  showBlueprintFloor: boolean;
  showEdges: boolean;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  blueprintTexture?: THREE.Texture | null;
  /** Optional level elevation offset in meters for multi-storey federated BIM */
  elevationOffsetM?: number;
  /** Optional floor-to-floor storey height override in meters */
  storeyHeightOverrideM?: number;
  /** Optional level ID tag attached to every generated member */
  levelId?: string;
  /** Optional 4D construction phase filter (hides phases after this order) */
  maxPhaseOrder?: number | null;
  /** Skip building default ground plinth/grid when composed inside a federated multi-level model */
  omitGroundHelpers?: boolean;
}): BuiltStructuralModel {
  const {
    sheet,
    classifications,
    items,
    filterMode,
    showBlueprintFloor,
    showEdges,
    isSoftwareGl,
    maxAnisotropy,
    blueprintTexture,
    elevationOffsetM = 0,
    storeyHeightOverrideM,
    levelId,
    maxPhaseOrder = null,
    omitGroundHelpers = false,
  } = options;

  const root = new THREE.Group();
  root.name = 'StructuralRoot';

  const members = new Map<string, SelectableMemberEntry>();
  const clsMap = new Map(classifications.map((c) => [c.id, c]));

  const isCalibrated = Boolean(sheet?.pixelsPerMeter && sheet.pixelsPerMeter > 0);
  const ppm = isCalibrated && sheet?.pixelsPerMeter ? sheet.pixelsPerMeter : 50;

  const sheetItems = sheet
    ? items.filter((item) => item.sheetId === sheet.id)
    : [];

  // Compute world origin centered on sheet (or item centroid if sheet absent)
  const originPx: Point = sheet
    ? { x: sheet.width / 2, y: sheet.height / 2 }
    : { x: 0, y: 0 };

  const toWorldXZ = (pt: Point): { x: number; z: number } => ({
    x: (pt.x - originPx.x) / ppm,
    z: (pt.y - originPx.y) / ppm,
  });

  // Shared procedural textures for this build
  const concreteTex = createConcreteTexture();
  concreteTex.anisotropy = maxAnisotropy;
  const hcbTex = createHcbWallTexture();
  hcbTex.anisotropy = maxAnisotropy;
  const tileTex = createFloorTileTexture();
  tileTex.anisotropy = maxAnisotropy;
  const roofTex = createRoofDeckTexture();
  roofTex.anisotropy = maxAnisotropy;

  // Shared metallic trim materials
  const steelPlateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.82,
    roughness: 0.25,
  });
  const aluminumFrameMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.3,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.15,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.08,
    metalness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.72,
    ior: 1.5,
    thickness: 0.02,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.92,
  });

  // Calibrated floor plan image plane
  let floorPlane: THREE.Mesh | null = null;
  const sheetWidthM = sheet ? sheet.width / ppm : 24;
  const sheetHeightM = sheet ? sheet.height / ppm : 18;

  if (!omitGroundHelpers) {
    if (sheet && showBlueprintFloor && blueprintTexture) {
      blueprintTexture.colorSpace = THREE.SRGBColorSpace;
      blueprintTexture.anisotropy = maxAnisotropy;
      const planeGeo = new THREE.PlaneGeometry(sheetWidthM, sheetHeightM);
      const planeMat = new THREE.MeshStandardMaterial({
        map: blueprintTexture,
        roughness: 0.95,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      });
      floorPlane = new THREE.Mesh(planeGeo, planeMat);
      floorPlane.rotation.x = -Math.PI / 2;
      floorPlane.position.y = elevationOffsetM - 0.008;
      floorPlane.receiveShadow = true;
      floorPlane.name = 'BlueprintGroundPlane';
      root.add(floorPlane);
    } else {
      // Subtle architectural site plinth when blueprint floor is toggled off
      const padW = Math.max(20, sheetWidthM * 1.05);
      const padD = Math.max(16, sheetHeightM * 1.05);
      const padGeo = new THREE.BoxGeometry(padW, 0.06, padD);
      const padMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.94,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      });
      floorPlane = new THREE.Mesh(padGeo, padMat);
      floorPlane.position.y = elevationOffsetM - 0.04;
      floorPlane.receiveShadow = true;
      root.add(floorPlane);
    }
  }

  const gridSize = Math.max(30, Math.ceil(Math.max(sheetWidthM, sheetHeightM) * 1.4));
  const gridHelper = new THREE.GridHelper(gridSize, gridSize, 0x94a3b8, 0xcbd5e1);
  gridHelper.position.y = elevationOffsetM - 0.012;
  const gridMats = Array.isArray(gridHelper.material)
    ? gridHelper.material
    : [gridHelper.material];
  for (const gm of gridMats) {
    gm.transparent = true;
    gm.opacity = showBlueprintFloor && blueprintTexture ? 0.22 : 0.45;
  }
  if (!omitGroundHelpers) {
    root.add(gridHelper);
  }

  // Structural ETABS Axis Grid Overlay in 3D when enabled on the active sheet
  if (sheet?.structuralGrid?.enabled) {
    const structGrid = computeGridGeometry(sheet.structuralGrid, ppm);
    const axisGroup = new THREE.Group();
    axisGroup.name = 'StructuralAxisGrid3D';

    const addAxis3D = (
      p1: Point,
      p2: Point,
      bubbleStart: Point,
      bubbleEnd: Point,
      label: string,
      kind: 'x' | 'y'
    ) => {
      const w1 = toWorldXZ(p1);
      const w2 = toWorldXZ(p2);
      const pts = [new THREE.Vector3(w1.x, 0.015, w1.z), new THREE.Vector3(w2.x, 0.015, w2.z)];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineDashedMaterial({
        color: kind === 'x' ? 0x0284c7 : 0x0f766e,
        dashSize: 0.55,
        gapSize: 0.22,
        transparent: true,
        opacity: 0.78,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      line.raycast = () => {};
      axisGroup.add(line);

      const tex = createGridBubbleTexture(label, kind);
      const bStart = toWorldXZ(bubbleStart);
      const bEnd = toWorldXZ(bubbleEnd);
      for (const bp of [bStart, bEnd]) {
        const sMat = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.position.set(bp.x, 0.12, bp.z);
        sprite.scale.set(0.85, 0.85, 1);
        sprite.raycast = () => {};
        axisGroup.add(sprite);
      }
    };

    for (const ax of structGrid.xAxes) {
      addAxis3D(ax.p1, ax.p2, ax.bubbleStart, ax.bubbleEnd, ax.label, 'x');
    }
    for (const ay of structGrid.yAxes) {
      addAxis3D(ay.p1, ay.p2, ay.bubbleStart, ay.bubbleEnd, ay.label, 'y');
    }

    root.add(axisGroup);
  }

  const stats: BuiltSceneStats = {
    totalMembers: sheetItems.length,
    visibleMembers: 0,
    footingCount: 0,
    columnCount: 0,
    beamCount: 0,
    slabCount: 0,
    wallCount: 0,
    openingCount: 0,
    finishCount: 0,
    mepCount: 0,
    boundingBox: new THREE.Box3(),
    pixelsPerMeter: ppm,
    isCalibrated,
  };

  // Determine default storey height from override or visible columns so beams & slabs land cleanly on top
  let defaultStoreyH = storeyHeightOverrideM && storeyHeightOverrideM >= 1.5 ? storeyHeightOverrideM : 3.0;
  if (!storeyHeightOverrideM) {
    for (const it of sheetItems) {
      const cls = clsMap.get(it.classificationId);
      const type = resolveStructuralType(it, cls);
      if (type === 'column') {
        const dMm = it.dimensions?.depthMm;
        const h =
          dMm && dMm > 1200
            ? dMm / 1000
            : it.dimensions?.memberDepthM ?? (cls?.wallHeightMeters || 3.0);
        if (h >= 2.0 && h <= 6.5) {
          defaultStoreyH = h;
          break;
        }
      }
    }
  }

  // Pre-pass 1: Collect normalized world coordinates, wall segments, columns, and door/window openings
  // so walls automatically cut openings for connected doors/windows and trim flush against columns.
  type WallKind = 'hcb-wall' | 'shear-wall' | 'lift-core';
  interface WallSegInfo {
    itemId: string;
    segIdx: number;
    kind: WallKind;
    a: { x: number; z: number };
    b: { x: number; z: number };
    dx: number;
    dz: number;
    len: number;
    ux: number;
    uz: number;
    nx: number;
    nz: number;
    wallT: number;
    wallH: number;
  }
  interface ColumnFootprintInfo {
    itemId: string;
    x: number;
    z: number;
    halfW: number;
    halfL: number;
    colH: number;
  }
  interface OpeningCutout {
    itemId: string;
    kind: 'door' | 'window';
    s0: number;
    s1: number;
    bottomY: number;
    topY: number;
  }
  interface ResolvedOpeningPlacement {
    hostedWallId: string | null;
    hostedSegIdx: number | null;
    center: { x: number; z: number };
    yaw: number;
    openW: number;
    openH: number;
    sillY: number;
    frameD: number;
    doorFlip: boolean;
  }

  const wallSegs: WallSegInfo[] = [];
  const columnBoxes: ColumnFootprintInfo[] = [];
  const wallCutouts = new Map<string, OpeningCutout[]>();
  const resolvedOpenings = new Map<string, ResolvedOpeningPlacement>();
  const wallSegKey = (itemId: string, segIdx: number) => `${itemId}::${segIdx}`;

  // Collect columns & wall segments from visible items
  for (const item of sheetItems) {
    const cls = clsMap.get(item.classificationId);
    if (cls && !cls.visible) continue;
    if (!item.points || item.points.length === 0) continue;
    const compType = resolveStructuralType(item, cls);
    const dims = item.dimensions || {};
    const worldPts = item.points.map(toWorldXZ);

    if (compType === 'column') {
      const colH =
        dims.depthMm && dims.depthMm > 1200
          ? dims.depthMm / 1000
          : dims.memberDepthM && dims.memberDepthM > 0.5
          ? dims.memberDepthM
          : defaultStoreyH;
      if (item.geometryType === 'polygon' && worldPts.length >= 3) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const wp of worldPts) {
          if (wp.x < minX) minX = wp.x;
          if (wp.x > maxX) maxX = wp.x;
          if (wp.z < minZ) minZ = wp.z;
          if (wp.z > maxZ) maxZ = wp.z;
        }
        columnBoxes.push({
          itemId: item.id,
          x: (minX + maxX) / 2,
          z: (minZ + maxZ) / 2,
          halfW: Math.max(0.1, (maxX - minX) / 2),
          halfL: Math.max(0.1, (maxZ - minZ) / 2),
          colH,
        });
      } else {
        const pt = worldPts[0];
        const m = computeItemMetrics(item, ppm, cls?.wallHeightMeters ?? 2.8, cls?.defaultMemberDepthM ?? 0.15);
        let w = dims.widthMm ? dims.widthMm / 1000 : m.rawWidthM || 0.3;
        let l = dims.thicknessMm
          ? dims.thicknessMm / 1000
          : dims.depthMm && dims.depthMm <= 1200
          ? dims.depthMm / 1000
          : m.rawLengthM || w;
        if (item.box) {
          const bw = Math.abs(item.box[2] - item.box[0]) / ppm;
          const bl = Math.abs(item.box[3] - item.box[1]) / ppm;
          if (!dims.widthMm && bw > 0.15) w = bw;
          if (!dims.thicknessMm && bl > 0.15) l = bl;
        }
        columnBoxes.push({
          itemId: item.id,
          x: pt.x,
          z: pt.z,
          halfW: Math.max(0.1, w / 2),
          halfL: Math.max(0.1, l / 2),
          colH,
        });
      }
    } else if (
      (compType === 'hcb-wall' || compType === 'shear-wall' || compType === 'lift-core') &&
      worldPts.length >= 2
    ) {
      const wallT =
        compType === 'hcb-wall'
          ? (dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 100
          : Math.max(
              0.15,
              (dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm / 1000 : undefined) ??
                (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined) ??
                (compType === 'lift-core' ? 0.25 : 0.2)
            );
      const wallH = Math.max(
        0.6,
        compType === 'hcb-wall'
          ? (dims.depthMm && dims.depthMm > 400 ? dims.depthMm / 1000 : undefined) ??
              dims.memberDepthM ??
              (cls?.wallHeightMeters || 2.8)
          : (dims.depthMm && dims.depthMm > 800 ? dims.depthMm / 1000 : undefined) ??
              dims.memberDepthM ??
              defaultStoreyH
      );
      const segPts =
        item.geometryType === 'polygon' && worldPts.length >= 3
          ? [...worldPts, worldPts[0]]
          : worldPts;
      for (let si = 0; si < segPts.length - 1; si++) {
        const a = segPts[si];
        const b = segPts[si + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const ux = dx / len;
        const uz = dz / len;
        wallSegs.push({
          itemId: item.id,
          segIdx: si,
          kind: compType,
          a,
          b,
          dx,
          dz,
          len,
          ux,
          uz,
          nx: -uz,
          nz: ux,
          wallT,
          wallH,
        });
      }
    }
  }

  // Helper: intersect an axis-aligned column footprint box with a wall segment -> [s0, s1] along segment
  const getColumnOverlapOnWall = (
    seg: WallSegInfo,
    col: ColumnFootprintInfo
  ): [number, number] | null => {
    const pad = seg.wallT * 0.48;
    const minX = col.x - col.halfW;
    const maxX = col.x + col.halfW;
    const minZ = col.z - col.halfL;
    const maxZ = col.z + col.halfL;
    // Slab method for ray (seg.a + s * u, s in [0, seg.len]) against expanded box in perpendicular direction
    let sMin = 0;
    let sMax = seg.len;
    const expX = Math.abs(seg.nz) * pad;
    const expZ = Math.abs(seg.nx) * pad;
    const bxMin = minX - expX;
    const bxMax = maxX + expX;
    const bzMin = minZ - expZ;
    const bzMax = maxZ + expZ;

    if (Math.abs(seg.ux) < 1e-6) {
      if (seg.a.x < bxMin || seg.a.x > bxMax) return null;
    } else {
      let t1 = (bxMin - seg.a.x) / seg.ux;
      let t2 = (bxMax - seg.a.x) / seg.ux;
      if (t1 > t2) [t1, t2] = [t2, t1];
      sMin = Math.max(sMin, t1);
      sMax = Math.min(sMax, t2);
      if (sMin > sMax) return null;
    }
    if (Math.abs(seg.uz) < 1e-6) {
      if (seg.a.z < bzMin || seg.a.z > bzMax) return null;
    } else {
      let t1 = (bzMin - seg.a.z) / seg.uz;
      let t2 = (bzMax - seg.a.z) / seg.uz;
      if (t1 > t2) [t1, t2] = [t2, t1];
      sMin = Math.max(sMin, t1);
      sMax = Math.min(sMax, t2);
      if (sMin > sMax) return null;
    }
    if (sMax - sMin < 0.04) return null;
    return [Math.max(0, sMin), Math.min(seg.len, sMax)];
  };

  // Pre-pass 2: Match every door & window to its host wall segment & register exact opening cutouts
  const isPointNearOpeningCutout = (
    itemId: string,
    segIdx: number,
    sPos: number,
    tol = 0.05
  ): boolean => {
    const list = wallCutouts.get(wallSegKey(itemId, segIdx));
    if (!list) return false;
    return list.some((c) => sPos >= c.s0 - tol && sPos <= c.s1 + tol);
  };

  for (const item of sheetItems) {
    const cls = clsMap.get(item.classificationId);
    if (cls && !cls.visible) continue;
    if (!item.points || item.points.length === 0) continue;
    const compType = resolveStructuralType(item, cls);
    if (compType !== 'door' && compType !== 'window') continue;

    const dims = item.dimensions || {};
    const metrics = computeItemMetrics(item, ppm, cls?.wallHeightMeters ?? 2.8, cls?.defaultMemberDepthM ?? 0.15);
    const worldPts = item.points.map(toWorldXZ);
    const isDoor = compType === 'door';
    const hasLineSpan =
      (item.geometryType === 'linear' || item.geometryType === 'polygon') &&
      worldPts.length >= 2;
    const pA = worldPts[0];
    const pB = hasLineSpan ? worldPts[1] : worldPts[0];
    const rawCenter = hasLineSpan
      ? { x: (pA.x + pB.x) / 2, z: (pA.z + pB.z) / 2 }
      : pA;
    const rawYaw = hasLineSpan ? -Math.atan2(pB.z - pA.z, pB.x - pA.x) : 0;
    const drawnSpan = hasLineSpan ? Math.hypot(pB.x - pA.x, pB.z - pA.z) : 0;
    const openW = Math.max(
      isDoor ? 0.5 : 0.4,
      dims.overrideLengthM ??
        (drawnSpan > 0.2 ? drawnSpan : undefined) ??
        (dims.openingWidthM && dims.openingWidthM > 0 ? dims.openingWidthM : undefined) ??
        (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined) ??
        (metrics.rawLengthM > 0.2 ? metrics.rawLengthM : isDoor ? 0.9 : 1.5)
    );
    const openH = Math.max(
      isDoor ? 1.5 : 0.4,
      (dims.openingHeightM && dims.openingHeightM > 0 ? dims.openingHeightM : undefined) ??
        (dims.depthMm && dims.depthMm > 0 ? dims.depthMm / 1000 : undefined) ??
        (isDoor ? 2.1 : 1.2)
    );
    // Doors always sit flush at FFL (0.000m); windows use configured sill elevation (default 0.9m above FFL)
    const sillY = isDoor ? 0 : Math.max(0, dims.sillHeightM ?? 0.9);
    const doorFlip = Boolean(dims.doorFlip);

    // Find closest host wall segment within tolerance
    const oDx = hasLineSpan ? pB.x - pA.x : 1;
    const oDz = hasLineSpan ? pB.z - pA.z : 0;
    const oLen = Math.hypot(oDx, oDz) || 1;
    const oUx = oDx / oLen;
    const oUz = oDz / oLen;

    let bestSeg: WallSegInfo | null = null;
    let bestScore = Infinity;
    let bestS0 = 0;
    let bestS1 = 0;

    for (const seg of wallSegs) {
      // Perpendicular distance from opening center to infinite line of wall
      const relX = rawCenter.x - seg.a.x;
      const relZ = rawCenter.z - seg.a.z;
      const sCenter = relX * seg.ux + relZ * seg.uz;
      const perpDist = Math.abs(relX * seg.nx + relZ * seg.nz);
      const maxPerp = seg.wallT * 0.5 + 0.45;
      if (perpDist > maxPerp) continue;

      // Require rough parallel alignment for drawn 2-point openings
      if (hasLineSpan && drawnSpan > 0.15) {
        const alignDot = Math.abs(oUx * seg.ux + oUz * seg.uz);
        if (alignDot < 0.78) continue; // ~38 deg max angle tolerance
      }

      // Compute opening span projected onto host wall axis
      let s0: number;
      let s1: number;
      if (hasLineSpan && drawnSpan > 0.15 && !dims.overrideLengthM) {
        const sA = (pA.x - seg.a.x) * seg.ux + (pA.z - seg.a.z) * seg.uz;
        const sB = (pB.x - seg.a.x) * seg.ux + (pB.z - seg.a.z) * seg.uz;
        s0 = Math.min(sA, sB);
        s1 = Math.max(sA, sB);
      } else {
        s0 = sCenter - openW / 2;
        s1 = sCenter + openW / 2;
      }

      // Check longitudinal overlap with segment [0, seg.len]
      const overlap = Math.min(s1, seg.len) - Math.max(s0, 0);
      if (overlap < Math.min(0.25, openW * 0.35)) continue;

      const clampedS0 = Math.max(0, s0);
      const clampedS1 = Math.min(seg.len, s1);
      const score = perpDist + (sCenter < 0 || sCenter > seg.len ? 0.5 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestSeg = seg;
        bestS0 = clampedS0;
        bestS1 = clampedS1;
      }
    }

    if (bestSeg && bestS1 - bestS0 >= 0.25) {
      const sMid = (bestS0 + bestS1) / 2;
      const cutW = bestS1 - bestS0;
      const hostCenter = {
        x: bestSeg.a.x + bestSeg.ux * sMid,
        z: bestSeg.a.z + bestSeg.uz * sMid,
      };
      // Preserve opening's handedness along the wall so doorFlip matches 2D direction
      const sameDir = hasLineSpan ? oUx * bestSeg.ux + oUz * bestSeg.uz >= 0 : true;
      const effectiveYaw = -Math.atan2(bestSeg.dz, bestSeg.dx);
      const effectiveFlip = sameDir ? doorFlip : !doorFlip;

      resolvedOpenings.set(item.id, {
        hostedWallId: bestSeg.itemId,
        hostedSegIdx: bestSeg.segIdx,
        center: hostCenter,
        yaw: effectiveYaw,
        openW: cutW,
        openH,
        sillY,
        frameD: bestSeg.wallT + 0.03,
        doorFlip: effectiveFlip,
      });

      const key = wallSegKey(bestSeg.itemId, bestSeg.segIdx);
      const list = wallCutouts.get(key) || [];
      list.push({
        itemId: item.id,
        kind: compType,
        s0: bestS0,
        s1: bestS1,
        bottomY: sillY,
        topY: sillY + openH,
      });
      wallCutouts.set(key, list);
    } else {
      resolvedOpenings.set(item.id, {
        hostedWallId: null,
        hostedSegIdx: null,
        center: rawCenter,
        yaw: rawYaw,
        openW,
        openH,
        sillY,
        frameD: isDoor ? 0.18 : 0.16,
        doorFlip,
      });
    }
  }

  for (const item of sheetItems) {
    const cls = clsMap.get(item.classificationId);
    if (cls && !cls.visible) continue;

    const compType = resolveStructuralType(item, cls);
    const itemDiscipline = item.bim?.discipline || componentTypeToDiscipline(compType);
    const itemPhase = item.bim?.phase || componentTypeToDefaultPhase(compType, item.label);
    if (maxPhaseOrder !== null && BIM_PHASE_META[itemPhase].order > maxPhaseOrder) continue;
    if (!matchesFilter(compType, filterMode, itemDiscipline)) continue;
    if (!item.points || item.points.length === 0) continue;

    stats.visibleMembers++;
    const accentHex = cls?.color || '#2563EB';
    const accentColor = new THREE.Color(accentHex);

    const dims = item.dimensions || {};
    const metrics = computeItemMetrics(
      item,
      ppm,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );

    const itemGroup = new THREE.Group();
    itemGroup.name = `Member_${item.id}`;
    itemGroup.userData.itemId = item.id;

    const meshes: THREE.Mesh[] = [];
    const edgeLines: THREE.LineSegments[] = [];
    let baseY = 0;
    let explodeLayer = 0.45;

    const worldPts = item.points.map(toWorldXZ);

    if (compType === 'footing') {
      stats.footingCount++;
      baseY = 0;
      explodeLayer = -0.35;

      const t =
        (dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm / 1000 : undefined) ??
        dims.memberDepthM ??
        0.45;

      const footingMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x64748b).lerp(accentColor, 0.22),
        map: concreteTex,
        roughness: 0.9,
        metalness: 0.04,
      });
      const leanMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.95,
        metalness: 0.02,
      });

      if (item.geometryType === 'polygon' && worldPts.length >= 3) {
        const padGeo = buildExtrudedPolygonGeometry(worldPts, t, true);
        if (padGeo) {
          padGeo.translate(0, -t, 0);
          const padMesh = new THREE.Mesh(padGeo, footingMat);
          registerMesh(padMesh, item.id, meshes);
          itemGroup.add(padMesh);
          if (showEdges) padMesh.add(addEdges(padGeo, 0x1e293b, 0.45, edgeLines));
        }
      } else {
        const pt = worldPts[0];
        let w = dims.widthMm ? dims.widthMm / 1000 : metrics.rawWidthM || 1.5;
        let l = dims.depthMm ? dims.depthMm / 1000 : metrics.rawLengthM || 1.5;
        if (item.box) {
          const bw = Math.abs(item.box[2] - item.box[0]) / ppm;
          const bl = Math.abs(item.box[3] - item.box[1]) / ppm;
          if (!dims.widthMm && bw > 0.2) w = bw;
          if (!dims.depthMm && bl > 0.2) l = bl;
        }
        w = Math.max(0.4, w);
        l = Math.max(0.4, l);

        // 1. Lean concrete blinding below footing
        const leanGeo = new THREE.BoxGeometry(w + 0.14, 0.06, l + 0.14);
        const leanMesh = new THREE.Mesh(leanGeo, leanMat);
        leanMesh.position.set(pt.x, -t - 0.03, pt.z);
        registerMesh(leanMesh, item.id, meshes);
        itemGroup.add(leanMesh);

        // 2. Main RC pad footing
        const padGeo = new THREE.BoxGeometry(w, t, l);
        const padMesh = new THREE.Mesh(padGeo, footingMat);
        padMesh.position.set(pt.x, -t / 2, pt.z);
        registerMesh(padMesh, item.id, meshes);
        itemGroup.add(padMesh);
        if (showEdges) padMesh.add(addEdges(padGeo, 0x1e293b, 0.5, edgeLines));

        // 3. Flush starter pedestal + steel bearing plate at FFL datum (y = 0)
        const pedW = Math.min(w * 0.42, 0.45);
        const pedL = Math.min(l * 0.42, 0.45);
        const pedGeo = new THREE.BoxGeometry(pedW, 0.08, pedL);
        const pedMesh = new THREE.Mesh(pedGeo, footingMat);
        pedMesh.position.set(pt.x, -0.04, pt.z);
        registerMesh(pedMesh, item.id, meshes);
        itemGroup.add(pedMesh);

        const plateGeo = new THREE.BoxGeometry(pedW * 0.88, 0.016, pedL * 0.88);
        const plateMesh = new THREE.Mesh(plateGeo, steelPlateMat.clone());
        plateMesh.position.set(pt.x, -0.008, pt.z);
        registerMesh(plateMesh, item.id, meshes);
        itemGroup.add(plateMesh);
      }
    } else if (compType === 'column') {
      stats.columnCount++;
      baseY = 0;
      explodeLayer = 0.42;

      const colH =
        dims.depthMm && dims.depthMm > 1200
          ? dims.depthMm / 1000
          : dims.memberDepthM && dims.memberDepthM > 0.5
          ? dims.memberDepthM
          : defaultStoreyH;

      const colMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x94a3b8).lerp(accentColor, 0.28),
        map: concreteTex,
        roughness: 0.82,
        metalness: 0.06,
      });
      const collarMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x475569).lerp(accentColor, 0.25),
        roughness: 0.72,
        metalness: 0.15,
      });

      if (item.geometryType === 'polygon' && worldPts.length >= 3) {
        const colGeo = buildExtrudedPolygonGeometry(worldPts, colH, true);
        if (colGeo) {
          const colMesh = new THREE.Mesh(colGeo, colMat);
          registerMesh(colMesh, item.id, meshes);
          itemGroup.add(colMesh);
          if (showEdges) colMesh.add(addEdges(colGeo, 0x0f172a, 0.45, edgeLines));
        }
      } else {
        const pt = worldPts[0];
        let w = dims.widthMm ? dims.widthMm / 1000 : metrics.rawWidthM || 0.3;
        let l = dims.thicknessMm
          ? dims.thicknessMm / 1000
          : dims.depthMm && dims.depthMm <= 1200
          ? dims.depthMm / 1000
          : metrics.rawLengthM || w;
        if (item.box) {
          const bw = Math.abs(item.box[2] - item.box[0]) / ppm;
          const bl = Math.abs(item.box[3] - item.box[1]) / ppm;
          if (!dims.widthMm && bw > 0.15) w = bw;
          if (!dims.thicknessMm && bl > 0.15) l = bl;
        }
        w = Math.max(0.2, w);
        l = Math.max(0.2, l);

        // 1. Base plinth collar
        const baseGeo = new THREE.BoxGeometry(w + 0.06, 0.14, l + 0.06);
        const baseMesh = new THREE.Mesh(baseGeo, collarMat);
        baseMesh.position.set(pt.x, 0.07, pt.z);
        registerMesh(baseMesh, item.id, meshes);
        itemGroup.add(baseMesh);

        // 2. Main column shaft
        const shaftGeo = new THREE.BoxGeometry(w, colH, l);
        const shaftMesh = new THREE.Mesh(shaftGeo, colMat);
        shaftMesh.position.set(pt.x, colH / 2, pt.z);
        registerMesh(shaftMesh, item.id, meshes);
        itemGroup.add(shaftMesh);
        if (showEdges) shaftMesh.add(addEdges(shaftGeo, 0x0f172a, 0.5, edgeLines));

        // 3. Top capital & steel plate accent
        const capGeo = new THREE.BoxGeometry(w + 0.05, 0.1, l + 0.05);
        const capMesh = new THREE.Mesh(capGeo, collarMat);
        capMesh.position.set(pt.x, colH - 0.05, pt.z);
        registerMesh(capMesh, item.id, meshes);
        itemGroup.add(capMesh);

        const topPlateGeo = new THREE.BoxGeometry(w * 0.72, 0.02, l * 0.72);
        const topPlateMesh = new THREE.Mesh(topPlateGeo, steelPlateMat.clone());
        topPlateMesh.position.set(pt.x, colH - 0.01, pt.z);
        registerMesh(topPlateMesh, item.id, meshes);
        itemGroup.add(topPlateMesh);
      }
    } else if (isBeamComponentType(compType)) {
      stats.beamCount++;
      const lowerLabel = item.label.toLowerCase();
      const isGradeBeam =
        compType === 'grade-beam' ||
        (compType === 'beam' &&
          (lowerLabel.includes('grade') ||
            lowerLabel.includes('plinth') ||
            lowerLabel.includes('ground') ||
            lowerLabel.includes('gb')));
      const isIntermediateBeam =
        compType === 'intermediate-beam' ||
        (compType === 'beam' &&
          (lowerLabel.includes('intermediate') || lowerLabel.includes('inter') || lowerLabel.includes('ib')));

      const beamW = Math.max(
        0.15,
        (dims.widthMm ? dims.widthMm / 1000 : undefined) ?? dims.overrideWidthM ?? 0.25
      );
      const beamD = Math.max(
        0.2,
        (dims.depthMm ? dims.depthMm / 1000 : undefined) ?? dims.memberDepthM ?? 0.45
      );

      baseY = isGradeBeam
        ? -beamD
        : isIntermediateBeam
        ? Math.max(0.4, defaultStoreyH * 0.55 - beamD / 2)
        : Math.max(0.4, defaultStoreyH - beamD);
      explodeLayer = isGradeBeam ? -0.14 : isIntermediateBeam ? 0.52 : 0.86;

      const beamMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6366f1).lerp(accentColor, 0.4),
        map: concreteTex,
        roughness: 0.8,
        metalness: 0.08,
      });
      const soffitTrimMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x312e81).lerp(accentColor, 0.3),
        roughness: 0.7,
        metalness: 0.18,
      });

      const segPts =
        item.geometryType === 'polygon' && worldPts.length >= 3
          ? [...worldPts, worldPts[0]]
          : worldPts;

      for (let i = 0; i < segPts.length - 1; i++) {
        const a = segPts[i];
        const b = segPts[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;

        const midX = (a.x + b.x) / 2;
        const midZ = (a.z + b.z) / 2;
        const yaw = -Math.atan2(dz, dx);

        // 1. Main beam body
        const bGeo = new THREE.BoxGeometry(len, beamD, beamW);
        const bMesh = new THREE.Mesh(bGeo, beamMat);
        bMesh.position.set(midX, beamD / 2, midZ);
        bMesh.rotation.y = yaw;
        registerMesh(bMesh, item.id, meshes);
        itemGroup.add(bMesh);
        if (showEdges) bMesh.add(addEdges(bGeo, 0x1e1b4b, 0.48, edgeLines));

        // 2. Bottom soffit edge band
        const sofGeo = new THREE.BoxGeometry(len, 0.035, beamW + 0.02);
        const sofMesh = new THREE.Mesh(sofGeo, soffitTrimMat);
        sofMesh.position.set(midX, 0.018, midZ);
        sofMesh.rotation.y = yaw;
        registerMesh(sofMesh, item.id, meshes);
        itemGroup.add(sofMesh);

        // 3. Top bearing lip
        const topGeo = new THREE.BoxGeometry(len, 0.03, beamW + 0.02);
        const topMesh = new THREE.Mesh(topGeo, soffitTrimMat);
        topMesh.position.set(midX, beamD - 0.015, midZ);
        topMesh.rotation.y = yaw;
        registerMesh(topMesh, item.id, meshes);
        itemGroup.add(topMesh);
      }

      // Corner joint nodes so multi-segment beams miter cleanly
      for (const node of worldPts) {
        const nodeGeo = new THREE.BoxGeometry(beamW + 0.01, beamD + 0.01, beamW + 0.01);
        const nodeMesh = new THREE.Mesh(nodeGeo, soffitTrimMat);
        nodeMesh.position.set(node.x, beamD / 2, node.z);
        registerMesh(nodeMesh, item.id, meshes);
        itemGroup.add(nodeMesh);
      }
    } else if (compType === 'slab') {
      stats.slabCount++;
      const lowerLabel = item.label.toLowerCase();
      const isGroundSlab =
        lowerLabel.includes('ground') ||
        lowerLabel.includes('sog') ||
        lowerLabel.includes('raft') ||
        lowerLabel.includes('sub');

      const slabT = Math.max(
        0.08,
        (dims.thicknessMm ? dims.thicknessMm / 1000 : undefined) ?? dims.memberDepthM ?? 0.15
      );
      baseY = isGroundSlab ? -slabT - 0.002 : Math.max(0.2, defaultStoreyH - slabT);
      explodeLayer = isGroundSlab ? -0.06 : 1.32;

      const slabMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xcbd5e1).lerp(accentColor, 0.22),
        map: concreteTex,
        roughness: 0.84,
        metalness: 0.05,
        transparent: true,
        opacity: isGroundSlab ? 0.94 : 0.88,
      });

      if (worldPts.length >= 3) {
        const slabGeo = buildExtrudedPolygonGeometry(worldPts, slabT, true);
        if (slabGeo) {
          const slabMesh = new THREE.Mesh(slabGeo, slabMat);
          registerMesh(slabMesh, item.id, meshes);
          itemGroup.add(slabMesh);
          if (showEdges) slabMesh.add(addEdges(slabGeo, 0x334155, 0.55, edgeLines));
        }
      }
    } else if (
      compType === 'hcb-wall' ||
      compType === 'shear-wall' ||
      compType === 'lift-core'
    ) {
      stats.wallCount++;
      baseY = 0;
      explodeLayer = 0.45;

      const isHcb = compType === 'hcb-wall';
      const wallT = isHcb
        ? (dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 100
        : Math.max(
            0.15,
            (dims.thicknessMm && dims.thicknessMm > 0 ? dims.thicknessMm / 1000 : undefined) ??
              (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined) ??
              (compType === 'lift-core' ? 0.25 : 0.2)
          );
      const wallH = Math.max(
        0.6,
        isHcb
          ? (dims.depthMm && dims.depthMm > 400 ? dims.depthMm / 1000 : undefined) ??
              dims.memberDepthM ??
              (cls?.wallHeightMeters || 2.8)
          : (dims.depthMm && dims.depthMm > 800 ? dims.depthMm / 1000 : undefined) ??
              dims.memberDepthM ??
              defaultStoreyH
      );

      const wallMat = new THREE.MeshStandardMaterial({
        color: isHcb
          ? new THREE.Color(0xd6d3d1).lerp(accentColor, 0.25)
          : new THREE.Color(0x94a3b8).lerp(accentColor, 0.3),
        map: isHcb ? hcbTex : concreteTex,
        roughness: isHcb ? 0.9 : 0.8,
        metalness: isHcb ? 0.02 : 0.08,
      });
      const plinthMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.88,
        metalness: 0.05,
      });
      const ringBeamMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x64748b).lerp(accentColor, 0.2),
        map: concreteTex,
        roughness: 0.8,
        metalness: 0.06,
      });

      const segPts =
        item.geometryType === 'polygon' && worldPts.length >= 3
          ? [...worldPts, worldPts[0]]
          : worldPts;

      const plinthH = isHcb ? Math.min(0.12, wallH * 0.08) : 0;
      const copingH = isHcb ? Math.min(0.14, wallH * 0.1) : 0;
      const lintelH = 0.16;

      // Helper to add a vertical wall strip [y0, y1] along [s0, s1] of segment
      const addWallSubBox = (
        seg: WallSegInfo,
        s0: number,
        s1: number,
        y0: number,
        y1: number,
        thickness: number,
        mat: THREE.Material,
        withEdges = true
      ) => {
        const subLen = s1 - s0;
        const subH = y1 - y0;
        if (subLen < 0.03 || subH < 0.03) return;
        const sMid = (s0 + s1) / 2;
        const mx = seg.a.x + seg.ux * sMid;
        const mz = seg.a.z + seg.uz * sMid;
        const yaw = -Math.atan2(seg.dz, seg.dx);
        const geo = new THREE.BoxGeometry(subLen, subH, thickness);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(mx, (y0 + y1) / 2, mz);
        mesh.rotation.y = yaw;
        registerMesh(mesh, item.id, meshes);
        itemGroup.add(mesh);
        if (showEdges && withEdges) {
          mesh.add(addEdges(geo, isHcb ? 0x44403c : 0x0f172a, 0.36, edgeLines));
        }
      };

      const renderSolidWallStrip = (seg: WallSegInfo, s0: number, s1: number) => {
        if (isHcb) {
          addWallSubBox(seg, s0, s1, 0, plinthH, wallT + 0.015, plinthMat, false);
          addWallSubBox(seg, s0, s1, plinthH, wallH - copingH, wallT, wallMat, true);
          addWallSubBox(seg, s0, s1, wallH - copingH, wallH, wallT + 0.015, ringBeamMat, false);
        } else {
          addWallSubBox(seg, s0, s1, 0, wallH, wallT, wallMat, true);
        }
      };

      for (let i = 0; i < segPts.length - 1; i++) {
        const a = segPts[i];
        const b = segPts[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const ux = dx / len;
        const uz = dz / len;
        const seg: WallSegInfo = {
          itemId: item.id,
          segIdx: i,
          kind: compType,
          a,
          b,
          dx,
          dz,
          len,
          ux,
          uz,
          nx: -uz,
          nz: ux,
          wallT,
          wallH,
        };

        // Gather all breakpoints along [0, len]: column trims + door/window openings
        const colSpans: Array<[number, number]> = [];
        for (const col of columnBoxes) {
          const ov = getColumnOverlapOnWall(seg, col);
          if (ov) colSpans.push(ov);
        }
        const ops = wallCutouts.get(wallSegKey(item.id, i)) || [];

        if (colSpans.length === 0 && ops.length === 0) {
          renderSolidWallStrip(seg, 0, len);
          continue;
        }

        const breaks = new Set<number>([0, len]);
        for (const [c0, c1] of colSpans) {
          breaks.add(Math.max(0, Math.min(len, c0)));
          breaks.add(Math.max(0, Math.min(len, c1)));
        }
        for (const op of ops) {
          breaks.add(Math.max(0, Math.min(len, op.s0)));
          breaks.add(Math.max(0, Math.min(len, op.s1)));
        }
        const sorted = Array.from(breaks).sort((x, y) => x - y);

        for (let k = 0; k < sorted.length - 1; k++) {
          const u = sorted[k];
          const v = sorted[k + 1];
          if (v - u < 0.03) continue;
          const midS = (u + v) / 2;

          // If a column occupies this span, skip wall so zero overlap/Z-fighting
          const inCol = colSpans.some(([c0, c1]) => midS > c0 + 0.005 && midS < c1 - 0.005);
          if (inCol) continue;

          // Check all openings covering this span
          const activeOps = ops.filter((op) => midS > op.s0 + 0.005 && midS < op.s1 - 0.005);
          if (activeOps.length === 0) {
            renderSolidWallStrip(seg, u, v);
          } else {
            // Merge vertical cutout range (supports door+window edge cases cleanly)
            const cutBot = Math.min(...activeOps.map((o) => o.bottomY));
            const cutTop = Math.max(...activeOps.map((o) => o.topY));
            const hasDoor = activeOps.some((o) => o.kind === 'door');

            // 1. Sill wall below opening (for windows only; doors are completely clear to FFL y=0!)
            if (!hasDoor && cutBot > 0.04) {
              if (isHcb && cutBot > plinthH + 0.04) {
                addWallSubBox(seg, u, v, 0, plinthH, wallT + 0.015, plinthMat, false);
                addWallSubBox(seg, u, v, plinthH, cutBot, wallT, wallMat, true);
              } else {
                addWallSubBox(seg, u, v, 0, cutBot, wallT, wallMat, true);
              }
            }

            // 2. RC Lintel beam directly above opening
            if (cutTop < wallH - 0.03) {
              const lTop = Math.min(wallH, cutTop + lintelH);
              addWallSubBox(seg, u, v, cutTop, lTop, wallT + 0.012, ringBeamMat, false);

              // 3. Upper spandrel wall + ring beam above lintel
              if (lTop < wallH - 0.03) {
                if (isHcb && wallH - lTop > copingH + 0.04) {
                  addWallSubBox(seg, u, v, lTop, wallH - copingH, wallT, wallMat, true);
                  addWallSubBox(seg, u, v, wallH - copingH, wallH, wallT + 0.015, ringBeamMat, false);
                } else {
                  addWallSubBox(seg, u, v, lTop, wallH, wallT, ringBeamMat, true);
                }
              }
            }
          }
        }
      }

      // Clean corner stiffener posts only where no column occupies the node & no doorway cuts the node
      for (let ni = 0; ni < worldPts.length; ni++) {
        const node = worldPts[ni];
        const coveredByCol = columnBoxes.some(
          (c) =>
            Math.abs(node.x - c.x) <= c.halfW + wallT * 0.55 &&
            Math.abs(node.z - c.z) <= c.halfL + wallT * 0.55
        );
        if (coveredByCol) continue;

        let blockedByOpening = false;
        if (ni > 0) {
          const prevSegLen = Math.hypot(node.x - segPts[ni - 1].x, node.z - segPts[ni - 1].z);
          if (isPointNearOpeningCutout(item.id, ni - 1, prevSegLen, 0.08)) blockedByOpening = true;
        }
        if (ni < segPts.length - 1) {
          if (isPointNearOpeningCutout(item.id, ni, 0, 0.08)) blockedByOpening = true;
        }
        if (blockedByOpening) continue;

        // Only place corner stiffener at interior polyline corners (or closed polygons)
        const isInteriorCorner =
          (item.geometryType === 'polygon' && worldPts.length >= 3) ||
          (ni > 0 && ni < worldPts.length - 1);
        if (!isInteriorCorner) continue;

        const postGeo = new THREE.BoxGeometry(wallT + 0.008, wallH, wallT + 0.008);
        const postMesh = new THREE.Mesh(postGeo, ringBeamMat);
        postMesh.position.set(node.x, wallH / 2, node.z);
        registerMesh(postMesh, item.id, meshes);
        itemGroup.add(postMesh);
      }

      // Fallback for single-point polygon lift-core or shear-wall without linear span
      if (item.geometryType === 'polygon' && worldPts.length >= 3 && segPts.length < 2) {
        const coreGeo = buildExtrudedPolygonGeometry(worldPts, wallH, false);
        if (coreGeo) {
          const coreMesh = new THREE.Mesh(coreGeo, wallMat);
          registerMesh(coreMesh, item.id, meshes);
          itemGroup.add(coreMesh);
        }
      }
    } else if (compType === 'stair') {
      stats.slabCount++;
      baseY = 0;
      explodeLayer = 0.55;

      const stairH = Math.max(1.5, defaultStoreyH);
      const stairMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x94a3b8).lerp(accentColor, 0.28),
        map: concreteTex,
        roughness: 0.82,
        metalness: 0.05,
      });
      const railMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.4,
        metalness: 0.72,
      });

      let pA = worldPts[0];
      let pB = worldPts[1] ?? { x: pA.x + 3.2, z: pA.z };
      let stairW = Math.max(
        0.9,
        (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined) ?? 1.2
      );
      if (item.geometryType === 'polygon' && worldPts.length >= 3) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const wp of worldPts) {
          if (wp.x < minX) minX = wp.x;
          if (wp.x > maxX) maxX = wp.x;
          if (wp.z < minZ) minZ = wp.z;
          if (wp.z > maxZ) maxZ = wp.z;
        }
        const spanX = maxX - minX;
        const spanZ = maxZ - minZ;
        if (spanX >= spanZ) {
          pA = { x: minX, z: (minZ + maxZ) / 2 };
          pB = { x: maxX, z: (minZ + maxZ) / 2 };
          stairW = Math.max(0.9, spanZ);
        } else {
          pA = { x: (minX + maxX) / 2, z: minZ };
          pB = { x: (minX + maxX) / 2, z: maxZ };
          stairW = Math.max(0.9, spanX);
        }
      }

      const dx = pB.x - pA.x;
      const dz = pB.z - pA.z;
      const totalRun = Math.max(1.8, Math.hypot(dx, dz));
      const yaw = -Math.atan2(dz, dx);
      const stepCount = Math.max(8, Math.min(20, Math.round(stairH / 0.175)));
      const riserH = stairH / stepCount;
      const treadD = totalRun / stepCount;

      const stairSub = new THREE.Group();
      stairSub.position.set(pA.x, 0, pA.z);
      stairSub.rotation.y = yaw;

      // Individual concrete steps resting flush on FFL (y = 0)
      for (let s = 0; s < stepCount; s++) {
        const sH = riserH * (s + 1);
        const stepGeo = new THREE.BoxGeometry(treadD + 0.005, sH, stairW);
        const stepMesh = new THREE.Mesh(stepGeo, stairMat);
        stepMesh.position.set(treadD * (s + 0.5), sH / 2, 0);
        registerMesh(stepMesh, item.id, meshes);
        stairSub.add(stepMesh);
        if (showEdges) stepMesh.add(addEdges(stepGeo, 0x334155, 0.3, edgeLines));
      }

      // Steel handrail along outer side
      const railLen = Math.hypot(totalRun, stairH);
      const railAng = Math.atan2(stairH, totalRun);
      const railGeo = new THREE.BoxGeometry(railLen, 0.04, 0.04);
      const railMesh = new THREE.Mesh(railGeo, railMat);
      railMesh.position.set(totalRun / 2, stairH / 2 + 0.92, stairW / 2 - 0.04);
      railMesh.rotation.z = railAng;
      registerMesh(railMesh, item.id, meshes);
      stairSub.add(railMesh);

      const postGeo = new THREE.BoxGeometry(0.035, 0.92, 0.035);
      for (const f of [0.05, 0.5, 0.95]) {
        const pMesh = new THREE.Mesh(postGeo, railMat);
        pMesh.position.set(totalRun * f, stairH * f + 0.46, stairW / 2 - 0.04);
        registerMesh(pMesh, item.id, meshes);
        stairSub.add(pMesh);
      }

      itemGroup.add(stairSub);
    } else if (compType === 'room-finish') {
      stats.finishCount++;
      baseY = 0;
      explodeLayer = 0.18;

      const tileMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xe2e8f0).lerp(accentColor, 0.25),
        map: tileTex,
        roughness: 0.55,
        metalness: 0.04,
      });
      const skirtMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x64748b).lerp(accentColor, 0.3),
        roughness: 0.6,
        metalness: 0.1,
      });

      if (worldPts.length >= 3) {
        const floorGeo = buildExtrudedPolygonGeometry(worldPts, 0.017, false);
        if (floorGeo) {
          floorGeo.translate(0, 0.001, 0);
          const floorMesh = new THREE.Mesh(floorGeo, tileMat);
          registerMesh(floorMesh, item.id, meshes, false, true);
          itemGroup.add(floorMesh);
          if (showEdges) floorMesh.add(addEdges(floorGeo, 0x1e40af, 0.45, edgeLines));
        }

        // 10cm perimeter skirting band resting cleanly on tile finish
        for (let i = 0; i < worldPts.length; i++) {
          const a = worldPts[i];
          const b = worldPts[(i + 1) % worldPts.length];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const skGeo = new THREE.BoxGeometry(len, 0.1, 0.025);
          const skMesh = new THREE.Mesh(skGeo, skirtMat);
          skMesh.position.set((a.x + b.x) / 2, 0.068, (a.z + b.z) / 2);
          skMesh.rotation.y = -Math.atan2(dz, dx);
          registerMesh(skMesh, item.id, meshes);
          itemGroup.add(skMesh);
        }
      }
    } else if (compType === 'truss') {
      stats.beamCount++;
      baseY = defaultStoreyH;
      explodeLayer = 1.48;

      const chordW = Math.max(
        0.06,
        (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : undefined) ??
          dims.overrideWidthM ??
          0.14
      );
      const chordSec = Math.min(0.12, Math.max(0.05, chordW * 0.65));
      const pitchDeg = Math.max(4, Math.min(50, dims.roofPitchDeg ?? 18));
      const pitchRad = THREE.MathUtils.degToRad(pitchDeg);

      const trussSteelMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x475569).lerp(accentColor, 0.45),
        roughness: 0.42,
        metalness: 0.65,
      });

      const segPts =
        item.geometryType === 'polygon' && worldPts.length >= 3
          ? [...worldPts, worldPts[0]]
          : worldPts;

      for (let i = 0; i < segPts.length - 1; i++) {
        const a = segPts[i];
        const b = segPts[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.25) continue;

        const riseRaw =
          dims.trussRiseM && dims.trussRiseM > 0
            ? dims.trussRiseM
            : dims.depthMm && dims.depthMm > 0
            ? dims.depthMm / 1000
            : Math.tan(pitchRad) * (len / 2);
        const rise = Math.max(0.3, Math.min(Math.max(1.2, len * 0.45), riseRaw));

        const spanGroup = new THREE.Group();
        spanGroup.position.set(a.x, 0, a.z);
        spanGroup.rotation.y = -Math.atan2(dz, dx);

        // Bottom chord
        const botGeo = new THREE.BoxGeometry(len, chordSec, chordW);
        const botMesh = new THREE.Mesh(botGeo, trussSteelMat);
        botMesh.position.set(len / 2, chordSec / 2, 0);
        registerMesh(botMesh, item.id, meshes);
        spanGroup.add(botMesh);
        if (showEdges) botMesh.add(addEdges(botGeo, 0x0f172a, 0.45, edgeLines));

        // Left & right sloped top chords
        const rafterLen = Math.hypot(len / 2, rise);
        const rafterAngle = Math.atan2(rise, len / 2);
        const leftGeo = new THREE.BoxGeometry(rafterLen + 0.06, chordSec, chordW);
        const leftMesh = new THREE.Mesh(leftGeo, trussSteelMat);
        leftMesh.position.set(len / 4, rise / 2 + chordSec * 0.5, 0);
        leftMesh.rotation.z = rafterAngle;
        registerMesh(leftMesh, item.id, meshes);
        spanGroup.add(leftMesh);
        if (showEdges) leftMesh.add(addEdges(leftGeo, 0x0f172a, 0.45, edgeLines));

        const rightMesh = new THREE.Mesh(leftGeo.clone(), trussSteelMat);
        rightMesh.position.set((len * 3) / 4, rise / 2 + chordSec * 0.5, 0);
        rightMesh.rotation.z = -rafterAngle;
        registerMesh(rightMesh, item.id, meshes);
        spanGroup.add(rightMesh);
        if (showEdges) rightMesh.add(addEdges(leftGeo, 0x0f172a, 0.45, edgeLines));

        // King post + intermediate vertical & diagonal Pratt web struts
        const kingGeo = new THREE.BoxGeometry(chordSec * 0.85, rise, chordW * 0.8);
        const kingMesh = new THREE.Mesh(kingGeo, trussSteelMat);
        kingMesh.position.set(len / 2, rise / 2 + chordSec * 0.5, 0);
        registerMesh(kingMesh, item.id, meshes);
        spanGroup.add(kingMesh);

        const webPairs = Math.max(1, Math.min(4, Math.floor(len / 2.2)));
        for (let k = 1; k <= webPairs; k++) {
          const frac = k / (webPairs + 1);
          const xL = (len / 2) * frac;
          const xR = len - xL;
          const hAtX = rise * frac;
          if (hAtX > 0.12) {
            const vGeo = new THREE.BoxGeometry(chordSec * 0.7, hAtX, chordW * 0.7);
            const vLeft = new THREE.Mesh(vGeo, trussSteelMat);
            vLeft.position.set(xL, hAtX / 2 + chordSec * 0.5, 0);
            registerMesh(vLeft, item.id, meshes);
            spanGroup.add(vLeft);

            const vRight = new THREE.Mesh(vGeo.clone(), trussSteelMat);
            vRight.position.set(xR, hAtX / 2 + chordSec * 0.5, 0);
            registerMesh(vRight, item.id, meshes);
            spanGroup.add(vRight);
          }
        }

        // Diagonal struts connecting quarter-span bottom nodes to apex
        if (len >= 1.6) {
          const diagDx = len / 4;
          const diagDy = rise / 2;
          const diagLen = Math.hypot(diagDx, diagDy);
          const diagAng = Math.atan2(diagDy, diagDx);
          const dGeo = new THREE.BoxGeometry(diagLen, chordSec * 0.65, chordW * 0.65);

          const dL = new THREE.Mesh(dGeo, trussSteelMat);
          dL.position.set((len * 3) / 8, (rise * 3) / 4, 0);
          dL.rotation.z = diagAng;
          registerMesh(dL, item.id, meshes);
          spanGroup.add(dL);

          const dR = new THREE.Mesh(dGeo.clone(), trussSteelMat);
          dR.position.set((len * 5) / 8, (rise * 3) / 4, 0);
          dR.rotation.z = -diagAng;
          registerMesh(dR, item.id, meshes);
          spanGroup.add(dR);
        }

        itemGroup.add(spanGroup);
      }
    } else if (compType === 'roofing') {
      stats.slabCount++;
      baseY = defaultStoreyH + 0.05;
      explodeLayer = 1.72;

      const pitchDeg = Math.max(0, Math.min(60, dims.roofPitchDeg ?? 18));
      const pitchRad = THREE.MathUtils.degToRad(pitchDeg);
      const roofMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xb91c1c).lerp(accentColor, 0.55),
        map: roofTex,
        roughness: 0.48,
        metalness: 0.35,
      });
      const ridgeMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.4,
        metalness: 0.6,
      });

      if (worldPts.length >= 3) {
        if (pitchDeg < 2) {
          const flatGeo = buildExtrudedPolygonGeometry(worldPts, 0.06, false);
          if (flatGeo) {
            const flatMesh = new THREE.Mesh(flatGeo, roofMat);
            registerMesh(flatMesh, item.id, meshes);
            itemGroup.add(flatMesh);
            if (showEdges) flatMesh.add(addEdges(flatGeo, 0x0f172a, 0.45, edgeLines));
          }
        } else {
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          for (const wp of worldPts) {
            if (wp.x < minX) minX = wp.x;
            if (wp.x > maxX) maxX = wp.x;
            if (wp.z < minZ) minZ = wp.z;
            if (wp.z > maxZ) maxZ = wp.z;
          }
          const spanX = Math.max(0.8, maxX - minX);
          const spanZ = Math.max(0.8, maxZ - minZ);
          const cx = (minX + maxX) / 2;
          const cz = (minZ + maxZ) / 2;
          const ridgeAlongX = spanX >= spanZ;
          const ridgeLen = (ridgeAlongX ? spanX : spanZ) + 0.36;
          const acrossSpan = ridgeAlongX ? spanZ : spanX;
          const halfRun = acrossSpan / 2 + 0.25;
          const rise = Math.tan(pitchRad) * (acrossSpan / 2);
          const slopeLen = Math.hypot(halfRun, Math.tan(pitchRad) * halfRun);

          const roofSub = new THREE.Group();
          roofSub.position.set(cx, 0, cz);
          if (!ridgeAlongX) roofSub.rotation.y = Math.PI / 2;

          const panelGeo = new THREE.BoxGeometry(ridgeLen, 0.045, slopeLen);
          const pNorth = new THREE.Mesh(panelGeo, roofMat);
          pNorth.position.set(0, rise / 2, -halfRun / 2);
          pNorth.rotation.x = pitchRad;
          registerMesh(pNorth, item.id, meshes);
          roofSub.add(pNorth);
          if (showEdges) pNorth.add(addEdges(panelGeo, 0x1e293b, 0.45, edgeLines));

          const pSouth = new THREE.Mesh(panelGeo.clone(), roofMat);
          pSouth.position.set(0, rise / 2, halfRun / 2);
          pSouth.rotation.x = -pitchRad;
          registerMesh(pSouth, item.id, meshes);
          roofSub.add(pSouth);
          if (showEdges) pSouth.add(addEdges(panelGeo, 0x1e293b, 0.45, edgeLines));

          const capGeo = new THREE.BoxGeometry(ridgeLen + 0.04, 0.075, 0.22);
          const capMesh = new THREE.Mesh(capGeo, ridgeMat);
          capMesh.position.set(0, rise + 0.03, 0);
          registerMesh(capMesh, item.id, meshes);
          roofSub.add(capMesh);

          itemGroup.add(roofSub);
        }
      }
    } else if (compType === 'door') {
      stats.openingCount++;
      baseY = 0; // Always seated flush at FFL (0.000m)
      explodeLayer = 0.45;

      const resolved = resolvedOpenings.get(item.id);
      const pt = resolved?.center ?? worldPts[0];
      const yaw = resolved?.yaw ?? 0;
      const openW = resolved?.openW ?? 0.9;
      const openH = resolved?.openH ?? 2.1;
      const frameD = resolved?.frameD ?? 0.22;
      const doorFlip = resolved?.doorFlip ?? Boolean(dims.doorFlip);

      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.55,
      });
      const thresholdMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.55,
        metalness: 0.35,
      });
      const leafMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x92400e).lerp(accentColor, 0.25),
        roughness: 0.52,
        metalness: 0.05,
      });

      const frameT = 0.06;
      const threshH = 0.02;
      const doorSub = new THREE.Group();
      doorSub.position.set(pt.x, 0, pt.z);
      doorSub.rotation.y = yaw;

      // 0. FFL Threshold sill plate flush on finished floor level (y = 0)
      const threshGeo = new THREE.BoxGeometry(openW + frameT, threshH, frameD + 0.01);
      const threshMesh = new THREE.Mesh(threshGeo, thresholdMat);
      threshMesh.position.set(0, threshH / 2, 0);
      registerMesh(threshMesh, item.id, meshes);
      doorSub.add(threshMesh);

      // 1. Left & right jambs + head lintel wrapping host wall thickness
      const jambGeo = new THREE.BoxGeometry(frameT, openH, frameD);
      const leftJamb = new THREE.Mesh(jambGeo, frameMat);
      leftJamb.position.set(-openW / 2 + frameT / 2, openH / 2, 0);
      registerMesh(leftJamb, item.id, meshes);
      doorSub.add(leftJamb);

      const rightJamb = new THREE.Mesh(jambGeo.clone(), frameMat);
      rightJamb.position.set(openW / 2 - frameT / 2, openH / 2, 0);
      registerMesh(rightJamb, item.id, meshes);
      doorSub.add(rightJamb);

      const headGeo = new THREE.BoxGeometry(openW, frameT, frameD + 0.01);
      const headMesh = new THREE.Mesh(headGeo, frameMat);
      headMesh.position.set(0, openH - frameT / 2, 0);
      registerMesh(headMesh, item.id, meshes);
      doorSub.add(headMesh);

      // 2. Pivoted door leaf seated cleanly on threshold above FFL (ajar 22 deg matching 2D swing side)
      const leafH = Math.max(1.2, openH - frameT - threshH);
      const leafW = Math.max(0.3, openW - frameT * 2);
      const leafPivot = new THREE.Group();
      leafPivot.position.set(-openW / 2 + frameT, threshH, 0);
      leafPivot.rotation.y = doorFlip ? 0.38 : -0.38;

      const leafGeo = new THREE.BoxGeometry(leafW, leafH, 0.045);
      const leafMesh = new THREE.Mesh(leafGeo, leafMat);
      leafMesh.position.set(leafW / 2, leafH / 2, 0);
      registerMesh(leafMesh, item.id, meshes);
      leafPivot.add(leafMesh);
      if (showEdges) leafMesh.add(addEdges(leafGeo, 0x1e293b, 0.45, edgeLines));

      // 3. Steel lever handle
      const handleGeo = new THREE.BoxGeometry(0.12, 0.025, 0.09);
      const handleMesh = new THREE.Mesh(handleGeo, chromeMat.clone());
      handleMesh.position.set(leafW - 0.1, Math.min(1.0, leafH * 0.5), 0);
      registerMesh(handleMesh, item.id, meshes);
      leafPivot.add(handleMesh);

      doorSub.add(leafPivot);
      itemGroup.add(doorSub);
    } else if (compType === 'window') {
      stats.openingCount++;
      baseY = 0; // Sill height is measured cleanly above FFL (0.000m)
      explodeLayer = 0.45;

      const resolved = resolvedOpenings.get(item.id);
      const pt = resolved?.center ?? worldPts[0];
      const yaw = resolved?.yaw ?? 0;
      const openW = resolved?.openW ?? 1.5;
      const openH = resolved?.openH ?? 1.2;
      const sillY = resolved?.sillY ?? Math.max(0, dims.sillHeightM ?? 0.9);
      const frameD = resolved?.frameD ?? 0.2;

      const winSub = new THREE.Group();
      winSub.position.set(pt.x, 0, pt.z);
      winSub.rotation.y = yaw;

      // 1. Stone / precast sill projecting past host wall faces
      const sillGeo = new THREE.BoxGeometry(openW + 0.12, 0.06, frameD + 0.08);
      const sillMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 });
      const sillMesh = new THREE.Mesh(sillGeo, sillMat);
      sillMesh.position.set(0, sillY + 0.01, 0);
      registerMesh(sillMesh, item.id, meshes);
      winSub.add(sillMesh);

      // 2. Perimeter aluminum frame + bottom rail + center mullion
      const fMat = aluminumFrameMat.clone();
      const postGeo = new THREE.BoxGeometry(0.05, openH, frameD);
      const leftPost = new THREE.Mesh(postGeo, fMat);
      leftPost.position.set(-openW / 2 + 0.025, sillY + openH / 2, 0);
      registerMesh(leftPost, item.id, meshes);
      winSub.add(leftPost);

      const rightPost = new THREE.Mesh(postGeo.clone(), fMat);
      rightPost.position.set(openW / 2 - 0.025, sillY + openH / 2, 0);
      registerMesh(rightPost, item.id, meshes);
      winSub.add(rightPost);

      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, openH - 0.06, frameD * 0.65), fMat);
      mullion.position.set(0, sillY + openH / 2, 0);
      registerMesh(mullion, item.id, meshes);
      winSub.add(mullion);

      const railGeo = new THREE.BoxGeometry(openW, 0.05, frameD);
      const topRail = new THREE.Mesh(railGeo, fMat);
      topRail.position.set(0, sillY + openH - 0.025, 0);
      registerMesh(topRail, item.id, meshes);
      winSub.add(topRail);

      const botRail = new THREE.Mesh(railGeo.clone(), fMat);
      botRail.position.set(0, sillY + 0.055, 0);
      registerMesh(botRail, item.id, meshes);
      winSub.add(botRail);

      // 3. Glazed pane
      const paneGeo = new THREE.BoxGeometry(Math.max(0.2, openW - 0.08), Math.max(0.2, openH - 0.1), 0.025);
      const paneMesh = new THREE.Mesh(paneGeo, glassMat.clone());
      paneMesh.position.set(0, sillY + openH / 2 + 0.015, 0);
      registerMesh(paneMesh, item.id, meshes, false, false);
      winSub.add(paneMesh);
      if (showEdges) paneMesh.add(addEdges(paneGeo, 0x3b82f6, 0.45, edgeLines));

      itemGroup.add(winSub);
    } else if (compType === 'plumbing' || compType === 'electrical') {
      stats.mepCount++;
      baseY = 0;
      explodeLayer = 0.45;
      const pt = worldPts[0];

      if (compType === 'plumbing') {
        const porcelainMat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          roughness: 0.25,
          metalness: 0.05,
        });
        const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.45, 16), porcelainMat);
        baseMesh.position.set(pt.x, 0.225, pt.z);
        registerMesh(baseMesh, item.id, meshes);
        itemGroup.add(baseMesh);

        const tankMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.18), porcelainMat);
        tankMesh.position.set(pt.x, 0.62, pt.z - 0.14);
        registerMesh(tankMesh, item.id, meshes);
        itemGroup.add(tankMesh);

        const pipeMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 1.4, 12),
          chromeMat.clone()
        );
        pipeMesh.position.set(pt.x + 0.22, 0.7, pt.z - 0.16);
        registerMesh(pipeMesh, item.id, meshes);
        itemGroup.add(pipeMesh);
      } else {
        const panelMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(0x475569).lerp(accentColor, 0.35),
          roughness: 0.4,
          metalness: 0.6,
        });
        const boxGeo = new THREE.BoxGeometry(0.42, 0.58, 0.16);
        const boxMesh = new THREE.Mesh(boxGeo, panelMat);
        boxMesh.position.set(pt.x, 1.45, pt.z);
        registerMesh(boxMesh, item.id, meshes);
        itemGroup.add(boxMesh);
        if (showEdges) boxMesh.add(addEdges(boxGeo, 0x0f172a, 0.5, edgeLines));

        const conduitMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 1.3, 10),
          aluminumFrameMat.clone()
        );
        conduitMesh.position.set(pt.x, 2.35, pt.z);
        registerMesh(conduitMesh, item.id, meshes);
        itemGroup.add(conduitMesh);
      }
    } else {
      // Custom structural / general member
      stats.slabCount++;
      baseY = 0;
      explodeLayer = 0.45;
      const customH = Math.max(
        0.15,
        (dims.thicknessMm ? dims.thicknessMm / 1000 : undefined) ??
          (dims.depthMm ? dims.depthMm / 1000 : undefined) ??
          dims.memberDepthM ??
          0.45
      );
      const customMat = new THREE.MeshStandardMaterial({
        color: accentColor,
        map: concreteTex,
        roughness: 0.75,
        metalness: 0.1,
      });

      if (item.geometryType === 'polygon' && worldPts.length >= 3) {
        const cGeo = buildExtrudedPolygonGeometry(worldPts, customH, true);
        if (cGeo) {
          const cMesh = new THREE.Mesh(cGeo, customMat);
          registerMesh(cMesh, item.id, meshes);
          itemGroup.add(cMesh);
          if (showEdges) cMesh.add(addEdges(cGeo, 0x0f172a, 0.5, edgeLines));
        }
      } else if (item.geometryType === 'linear' && worldPts.length >= 2) {
        const w = (dims.widthMm ? dims.widthMm / 1000 : undefined) ?? 0.25;
        for (let i = 0; i < worldPts.length - 1; i++) {
          const a = worldPts[i];
          const b = worldPts[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const segGeo = new THREE.BoxGeometry(len, customH, w);
          const segMesh = new THREE.Mesh(segGeo, customMat);
          segMesh.position.set((a.x + b.x) / 2, customH / 2, (a.z + b.z) / 2);
          segMesh.rotation.y = -Math.atan2(dz, dx);
          registerMesh(segMesh, item.id, meshes);
          itemGroup.add(segMesh);
          if (showEdges) segMesh.add(addEdges(segGeo, 0x0f172a, 0.5, edgeLines));
        }
      } else {
        const pt = worldPts[0];
        const w = (dims.widthMm ? dims.widthMm / 1000 : undefined) ?? 0.45;
        const l = (dims.thicknessMm ? dims.thicknessMm / 1000 : undefined) ?? w;
        const cGeo = new THREE.BoxGeometry(w, customH, l);
        const cMesh = new THREE.Mesh(cGeo, customMat);
        cMesh.position.set(pt.x, customH / 2, pt.z);
        registerMesh(cMesh, item.id, meshes);
        itemGroup.add(cMesh);
        if (showEdges) cMesh.add(addEdges(cGeo, 0x0f172a, 0.5, edgeLines));
      }
    }

    const finalBaseY = baseY + elevationOffsetM;
    itemGroup.position.y = finalBaseY;
    root.add(itemGroup);
    members.set(item.id, {
      itemId: item.id,
      group: itemGroup,
      meshes,
      edgeLines,
      baseY: finalBaseY,
      explodeLayer,
      accentColor,
      discipline: item.bim?.discipline || componentTypeToDiscipline(compType),
      phase: item.bim?.phase || componentTypeToDefaultPhase(compType, item.label),
      levelId: item.bim?.levelId || levelId,
    });
  }

  // Dispose uncloned base templates (cloned instances live on individual meshes)
  steelPlateMat.dispose();
  aluminumFrameMat.dispose();
  chromeMat.dispose();
  glassMat.dispose();

  // Compute tight bounding box of structural geometry (ignoring giant grid)
  const bbox = new THREE.Box3();
  if (members.size > 0) {
    members.forEach((entry) => {
      bbox.expandByObject(entry.group);
    });
  } else if (floorPlane) {
    bbox.expandByObject(floorPlane);
  } else {
    bbox.setFromCenterAndSize(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(16, 4, 12));
  }
  stats.boundingBox = bbox;

  return {
    root,
    floorPlane,
    gridHelper,
    members,
    stats,
  };
}

function createLevelDatumTexture(label: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(4, 8, 248, 48, 8);
    ctx.fill();
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = colorHex;
    ctx.fillRect(14, 18, 6, 28);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 16), 30, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Composes multiple BuildingLevels (each linked to its PlanSheet) into a single
 * stacked multi-storey Federated BIM 3D scene with datum planes and elevation tags.
 */
export function buildFederatedBimModel(options: {
  levels: BuildingLevel[];
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  filterMode: StructuralFilterMode;
  showBlueprintFloor: boolean;
  showEdges: boolean;
  showLevelDatums: boolean;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  activeSheetTexture?: THREE.Texture | null;
  activeSheetId?: string | null;
  maxPhaseOrder?: number | null;
}): BuiltStructuralModel {
  const {
    levels,
    sheets,
    classifications,
    items,
    filterMode,
    showBlueprintFloor,
    showEdges,
    showLevelDatums,
    isSoftwareGl,
    maxAnisotropy,
    activeSheetTexture,
    activeSheetId,
    maxPhaseOrder = null,
  } = options;

  const root = new THREE.Group();
  root.name = 'FederatedBimRoot';
  const members = new Map<string, SelectableMemberEntry>();
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));

  const stats: BuiltSceneStats = {
    totalMembers: 0,
    visibleMembers: 0,
    footingCount: 0,
    columnCount: 0,
    beamCount: 0,
    slabCount: 0,
    wallCount: 0,
    openingCount: 0,
    finishCount: 0,
    mepCount: 0,
    boundingBox: new THREE.Box3(),
    pixelsPerMeter: 50,
    isCalibrated: true,
  };

  // Base architectural site plinth & ground grid at elevation 0
  const siteGeo = new THREE.BoxGeometry(36, 0.06, 28);
  const siteMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.94,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const floorPlane = new THREE.Mesh(siteGeo, siteMat);
  floorPlane.position.y = -0.04;
  floorPlane.receiveShadow = true;
  root.add(floorPlane);

  const gridHelper = new THREE.GridHelper(48, 48, 0x94a3b8, 0xcbd5e1);
  gridHelper.position.y = -0.012;
  const gMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
  for (const gm of gMats) {
    gm.transparent = true;
    gm.opacity = 0.35;
  }
  root.add(gridHelper);

  const sortedLevels = [...levels]
    .filter((l) => l.visible)
    .sort((a, b) => a.elevationM - b.elevationM);

  // Track which sheets were already built through assigned levels
  const builtSheetIds = new Set<string>();
  const bbox = new THREE.Box3();

  for (let li = 0; li < sortedLevels.length; li++) {
    const lvl = sortedLevels[li];
    const sheet = lvl.sheetId ? sheetMap.get(lvl.sheetId) || null : null;

    if (sheet) {
      builtSheetIds.add(sheet.id);
      const isAct = sheet.id === activeSheetId;
      const sub = buildStructuralSceneModel({
        sheet,
        classifications,
        items,
        filterMode,
        showBlueprintFloor: isAct && showBlueprintFloor,
        showEdges,
        isSoftwareGl,
        maxAnisotropy,
        blueprintTexture: isAct ? activeSheetTexture : null,
        elevationOffsetM: lvl.elevationM,
        storeyHeightOverrideM: lvl.storeyHeightM,
        levelId: lvl.id,
        maxPhaseOrder,
        omitGroundHelpers: true,
      });

      // Add a level index shift to explodeLayer so upper storeys cleanly separate above lower storeys
      sub.members.forEach((entry, id) => {
        entry.explodeLayer = li * 1.15 + entry.explodeLayer * 0.35;
        members.set(id, entry);
      });

      root.add(sub.root);
      stats.totalMembers += sub.stats.totalMembers;
      stats.visibleMembers += sub.stats.visibleMembers;
      stats.footingCount += sub.stats.footingCount;
      stats.columnCount += sub.stats.columnCount;
      stats.beamCount += sub.stats.beamCount;
      stats.slabCount += sub.stats.slabCount;
      stats.wallCount += sub.stats.wallCount;
      stats.openingCount += sub.stats.openingCount;
      stats.finishCount += sub.stats.finishCount;
      stats.mepCount += sub.stats.mepCount;
      stats.pixelsPerMeter = sub.stats.pixelsPerMeter;
      if (!sub.stats.isCalibrated) stats.isCalibrated = false;
      if (!sub.stats.boundingBox.isEmpty()) bbox.union(sub.stats.boundingBox);
    }

    // Translucent datum plane & floating elevation marker
    if (showLevelDatums) {
      const datumColor = lvl.color || '#2563EB';
      const w = bbox.isEmpty() ? 20 : Math.max(18, bbox.max.x - bbox.min.x + 6);
      const d = bbox.isEmpty() ? 16 : Math.max(14, bbox.max.z - bbox.min.z + 6);
      const cx = bbox.isEmpty() ? 0 : (bbox.min.x + bbox.max.x) / 2;
      const cz = bbox.isEmpty() ? 0 : (bbox.min.z + bbox.max.z) / 2;

      const edgesGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d));
      edgesGeo.rotateX(-Math.PI / 2);
      const edgeMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(datumColor),
        transparent: true,
        opacity: 0.48,
      });
      const outline = new THREE.LineSegments(edgesGeo, edgeMat);
      outline.position.set(cx, lvl.elevationM, cz);
      outline.raycast = () => {};
      root.add(outline);

      const sign = lvl.elevationM >= 0 ? '+' : '';
      const tagTex = createLevelDatumTexture(
        `${lvl.code} ${sign}${lvl.elevationM.toFixed(2)}m`,
        datumColor
      );
      const spMat = new THREE.SpriteMaterial({
        map: tagTex,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spMat);
      sprite.position.set(cx - w / 2 - 1.2, lvl.elevationM + 0.15, cz + d / 2);
      sprite.scale.set(3.4, 0.85, 1);
      sprite.raycast = () => {};
      root.add(sprite);
    }
  }

  // Fallback: if no visible level had an assigned sheet, render the active sheet cleanly at y=0
  if (builtSheetIds.size === 0 && activeSheetId) {
    const activeSheet = sheetMap.get(activeSheetId) || null;
    if (activeSheet) {
      return buildStructuralSceneModel({
        sheet: activeSheet,
        classifications,
        items,
        filterMode,
        showBlueprintFloor,
        showEdges,
        isSoftwareGl,
        maxAnisotropy,
        blueprintTexture: activeSheetTexture,
        maxPhaseOrder,
      });
    }
  }

  if (bbox.isEmpty()) {
    bbox.setFromCenterAndSize(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(16, 4, 12));
  }
  stats.boundingBox = bbox;

  return {
    root,
    floorPlane,
    gridHelper,
    members,
    stats,
  };
}

export function applySelectionHighlight(
  members: Map<string, SelectableMemberEntry>,
  selectedItemId: string | null,
  hoveredItemId: string | null,
  colorMode: BimColorMode = 'material',
  clashItemIds?: Set<string>
) {
  members.forEach((entry, id) => {
    const isSelected = id === selectedItemId;
    const isHovered = !isSelected && id === hoveredItemId;
    const isClash = Boolean(clashItemIds?.has(id));

    for (const mesh of entry.meshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      if (!mat) continue;

      // Apply semantic BIM color override (Material / Discipline / Phase / Clash)
      if ('color' in mat && mat.color) {
        if (colorMode === 'discipline' && entry.discipline) {
          mat.color.set(BIM_DISCIPLINE_META[entry.discipline].color);
        } else if (colorMode === 'phase' && entry.phase) {
          mat.color.set(BIM_PHASE_META[entry.phase].color);
        } else if (colorMode === 'clash') {
          mat.color.set(isClash ? '#EF4444' : '#94A3B8');
        } else if (typeof mat.userData.baseColorHex === 'number') {
          mat.color.setHex(mat.userData.baseColorHex);
        }
      }

      if (!('emissive' in mat)) continue;
      if (isSelected) {
        mat.emissive.setHex(0x2563eb);
        mat.emissiveIntensity = 0.45;
      } else if (colorMode === 'clash' && isClash) {
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 0.5;
      } else if (isHovered) {
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.24;
      } else {
        mat.emissive.setHex((mat.userData.baseEmissive as number) ?? 0x000000);
        mat.emissiveIntensity = (mat.userData.baseEmissiveIntensity as number) ?? 0;
      }
    }

    for (const lines of entry.edgeLines) {
      const lMat = lines.material as THREE.LineBasicMaterial;
      if (isSelected) {
        lMat.color.setHex(0x60a5fa);
        lMat.opacity = 1;
      } else if (colorMode === 'clash' && isClash) {
        lMat.color.setHex(0xf87171);
        lMat.opacity = 1;
      } else if (isHovered) {
        lMat.color.setHex(0x38bdf8);
        lMat.opacity = 0.85;
      } else {
        lMat.color.setHex((lMat.userData.baseColor as number) ?? 0x1e293b);
        lMat.opacity = (lMat.userData.baseOpacity as number) ?? 0.45;
      }
    }
  });
}

export function disposeObject3D(root: THREE.Object3D, preserveTextures?: Set<THREE.Texture>) {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && !preserveTextures?.has(std.map) && !disposedTexs.has(std.map)) {
          disposedTexs.add(std.map);
          std.map.dispose();
        }
        if (std.normalMap && !preserveTextures?.has(std.normalMap) && !disposedTexs.has(std.normalMap)) {
          disposedTexs.add(std.normalMap);
          std.normalMap.dispose();
        }
        if (std.roughnessMap && !preserveTextures?.has(std.roughnessMap) && !disposedTexs.has(std.roughnessMap)) {
          disposedTexs.add(std.roughnessMap);
          std.roughnessMap.dispose();
        }
        m.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      const m = obj.material;
      if (m && !disposedMats.has(m)) {
        disposedMats.add(m);
        if (m.map && !preserveTextures?.has(m.map) && !disposedTexs.has(m.map)) {
          disposedTexs.add(m.map);
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
}
