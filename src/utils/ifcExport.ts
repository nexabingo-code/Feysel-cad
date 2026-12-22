import { BimProjectSettings, BuildingLevel, DEFAULT_BIM_SETTINGS } from '../types/bim';
import {
  isBeamComponentType,
  PlanSheet,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics } from './geometry';
import { generateIfcGlobalId, resolveItemBimMetadata } from './bimEngine';
import { resolveItemComponentType } from './rebarDetailing';

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0.0';
  const rounded = Math.abs(n) < 1e-9 ? 0 : n;
  return rounded.toFixed(4).replace(/\.?0+$/, (m) => (m === '' ? '' : '.0')).replace(/(\.\d*?[1-9])0+$/, '$1');
}

function escIfc(text: string): string {
  return String(text || '').replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
}

/**
 * Generates an ISO 10303-21 STEP Physical File compliant with IFC4 (OpenBIM).
 * Includes Project, Site, Building, BuildingStoreys, typed structural/architectural/MEP elements
 * with 3D extruded geometry, spatial containment, Pset_FeyselBIM properties & BaseQuantities.
 */
export function generateIfc4StepContent(params: {
  projectName: string;
  settings?: BimProjectSettings;
  levels: BuildingLevel[];
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
}): string {
  const { projectName, levels, sheets, classifications, items } = params;
  const settings = params.settings || DEFAULT_BIM_SETTINGS;
  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, '');
  const timestamp = Math.floor(Date.now() / 1000);

  let nextId = 1;
  const lines: string[] = [];
  const add = (entity: string): number => {
    const id = nextId++;
    lines.push(`#${id}=${entity};`);
    return id;
  };

  // Owner History & Units (Metric: Meters, m2, m3)
  const person = add(`IFCPERSON($,'${escIfc(settings.author)}',$,$,$,$,$,$)`);
  const org = add(`IFCORGANIZATION($,'${escIfc(settings.organization)}',$,$,$)`);
  const pao = add(`IFCPERSONANDORGANIZATION(#${person},#${org},$)`);
  const app = add(`IFCAPPLICATION(#${org},'2026.1','FEYSEL BIM','FEYSEL_BIM')`);
  const ownerHist = add(
    `IFCOWNERHISTORY(#${pao},#${app},$,.ADDED.,$,#${pao},#${app},${timestamp})`
  );

  const unitLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
  const unitArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
  const unitVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
  const unitMass = add(`IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)`);
  const unitAngle = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
  const units = add(
    `IFCUNITASSIGNMENT((#${unitLen},#${unitArea},#${unitVol},#${unitMass},#${unitAngle}))`
  );

  // Geometric Context
  const pt0 = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
  const dirZ = add(`IFCDIRECTION((0.,0.,1.))`);
  const dirX = add(`IFCDIRECTION((1.,0.,0.))`);
  const wcs = add(`IFCAXIS2PLACEMENT3D(#${pt0},#${dirZ},#${dirX})`);
  const geomCtx = add(
    `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${wcs},$)`
  );
  const bodySubCtx = add(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${geomCtx},$,.MODEL_VIEW.,$)`
  );

  // Project → Site → Building hierarchy
  const projId = add(
    `IFCPROJECT('${generateIfcGlobalId(`proj-${projectName}`)}',#${ownerHist},'${escIfc(projectName)}','${escIfc(settings.projectNumber)}',$,$,$,(#${geomCtx}),#${units})`
  );
  const sitePlace = add(`IFCLOCALPLACEMENT($,#${wcs})`);
  const siteId = add(
    `IFCSITE('${generateIfcGlobalId(`site-${settings.siteName}`)}',#${ownerHist},'${escIfc(settings.siteName)}',$,$,#${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`
  );
  const bldgPlace = add(`IFCLOCALPLACEMENT(#${sitePlace},#${wcs})`);
  const bldgId = add(
    `IFCBUILDING('${generateIfcGlobalId(`bldg-${settings.buildingName}`)}',#${ownerHist},'${escIfc(settings.buildingName)}',$,$,#${bldgPlace},$,$,.ELEMENT.,$,$,$)`
  );

  add(
    `IFCRELAGGREGATES('${generateIfcGlobalId('rel-proj-site')}',#${ownerHist},$,$,#${projId},(#${siteId}))`
  );
  add(
    `IFCRELAGGREGATES('${generateIfcGlobalId('rel-site-bldg')}',#${ownerHist},$,$,#${siteId},(#${bldgId}))`
  );

  // Building Storeys
  const sortedLevels = [...levels].sort((a, b) => a.elevationM - b.elevationM);
  const storeyEntityById = new Map<string, number>();
  const storeyPlaceById = new Map<string, number>();
  const storeyElements = new Map<string, number[]>();

  const storeyRefs: number[] = [];
  for (const lvl of sortedLevels) {
    const pt = add(`IFCCARTESIANPOINT((0.,0.,${fmt(lvl.elevationM)}))`);
    const ax = add(`IFCAXIS2PLACEMENT3D(#${pt},#${dirZ},#${dirX})`);
    const place = add(`IFCLOCALPLACEMENT(#${bldgPlace},#${ax})`);
    const sId = add(
      `IFCBUILDINGSTOREY('${generateIfcGlobalId(`storey-${lvl.id}`)}',#${ownerHist},'${escIfc(lvl.name)}','${escIfc(lvl.code)}',$,#${place},$,$,.ELEMENT.,${fmt(lvl.elevationM)})`
    );
    storeyEntityById.set(lvl.id, sId);
    storeyPlaceById.set(lvl.id, place);
    storeyElements.set(lvl.id, []);
    storeyRefs.push(sId);
  }

  if (storeyRefs.length > 0) {
    add(
      `IFCRELAGGREGATES('${generateIfcGlobalId('rel-bldg-storeys')}',#${ownerHist},$,$,#${bldgId},(${storeyRefs.map((r) => `#${r}`).join(',')}))`
    );
  }

  const sheetMap = new Map(sheets.map((s) => [s.id, s]));
  const clsMap = new Map(classifications.map((c) => [c.id, c]));
  const levelMap = new Map(sortedLevels.map((l) => [l.id, l]));

  const pt2d0 = add(`IFCCARTESIANPOINT((0.,0.))`);
  const dir2dX = add(`IFCDIRECTION((1.,0.))`);
  const ax2d = add(`IFCAXIS2PLACEMENT2D(#${pt2d0},#${dir2dX})`);

  const buildBoxShape = (
    dx: number,
    dy: number,
    dz: number,
    cx: number,
    cy: number,
    cz: number,
    storeyPlace: number,
    rotRad = 0
  ): { placement: number; shape: number } => {
    const p = add(`IFCCARTESIANPOINT((${fmt(cx)},${fmt(cy)},${fmt(cz)}))`);
    const refDir =
      Math.abs(rotRad) > 1e-4
        ? add(`IFCDIRECTION((${fmt(Math.cos(rotRad))},${fmt(Math.sin(rotRad))},0.))`)
        : dirX;
    const ax = add(`IFCAXIS2PLACEMENT3D(#${p},#${dirZ},#${refDir})`);
    const placement = add(`IFCLOCALPLACEMENT(#${storeyPlace},#${ax})`);
    const profile = add(
      `IFCRECTANGLEPROFILEDEF(.AREA.,$,#${ax2d},${fmt(Math.max(0.05, dx))},${fmt(Math.max(0.05, dy))})`
    );
    const solid = add(
      `IFCEXTRUDEDAREASOLID(#${profile},#${wcs},#${dirZ},${fmt(Math.max(0.02, dz))})`
    );
    const rep = add(`IFCSHAPEREPRESENTATION(#${bodySubCtx},'Body','SweptSolid',(#${solid}))`);
    const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
    return { placement, shape };
  };

  // Export every TakeoffItem as a typed IFC4 Building Element
  for (const item of items) {
    const sheet = sheetMap.get(item.sheetId);
    const cls = clsMap.get(item.classificationId);
    const mType = resolveItemComponentType(item, cls);
    const bim = resolveItemBimMetadata(item, cls, sortedLevels);
    const level = levelMap.get(bim.levelId) || sortedLevels[0];
    if (!level) continue;

    const storeyPlace = storeyPlaceById.get(level.id);
    if (!storeyPlace) continue;

    const ppm = sheet?.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 50;
    const ox = sheet ? sheet.width / 2 : 0;
    const oy = sheet ? sheet.height / 2 : 0;
    const toIfcXY = (px: number, py: number) => ({
      x: (px - ox) / ppm,
      // Invert screen Y so IFC +Y faces North (plan up)
      y: -(py - oy) / ppm,
    });

    const pts = (item.points || []).map((p) => toIfcXY(p.x, p.y));
    if (pts.length === 0) continue;

    const dims = item.dimensions || {};
    const metrics = computeItemMetrics(
      item,
      ppm,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );
    const storeyH = level.storeyHeightM || 3.2;

    let placement = 0;
    let shape = 0;

    if (mType === 'column' || mType === 'footing' || mType === 'plumbing' || mType === 'electrical') {
      const p = pts[0];
      const dx =
        mType === 'footing'
          ? (dims.widthMm ?? 1500) / 1000
          : mType === 'column'
          ? (dims.widthMm ?? 300) / 1000
          : 0.45;
      const dy =
        mType === 'footing'
          ? (dims.depthMm ?? 1500) / 1000
          : mType === 'column'
          ? (dims.thicknessMm ?? dims.widthMm ?? 300) / 1000
          : 0.45;
      const dz =
        mType === 'footing'
          ? (dims.thicknessMm ?? 450) / 1000
          : mType === 'column'
          ? dims.depthMm && dims.depthMm > 1000
            ? dims.depthMm / 1000
            : storeyH
          : mType === 'electrical'
          ? 0.6
          : 0.85;
      const cz = mType === 'footing' ? -dz : mType === 'electrical' ? 1.2 : 0;
      const built = buildBoxShape(dx, dy, dz, p.x, p.y, cz, storeyPlace);
      placement = built.placement;
      shape = built.shape;
    } else if (
      (item.geometryType === 'polygon' && pts.length >= 3) &&
      (mType === 'slab' || mType === 'room-finish' || mType === 'roofing' || mType === 'stair')
    ) {
      const t =
        mType === 'slab'
          ? (dims.thicknessMm ?? 150) / 1000
          : mType === 'room-finish'
          ? 0.03
          : mType === 'roofing'
          ? 0.08
          : 0.25;
      const cz = mType === 'slab' ? storeyH - t : mType === 'roofing' ? storeyH : 0;
      const p0 = add(`IFCCARTESIANPOINT((0.,0.,${fmt(cz)}))`);
      const ax = add(`IFCAXIS2PLACEMENT3D(#${p0},#${dirZ},#${dirX})`);
      placement = add(`IFCLOCALPLACEMENT(#${storeyPlace},#${ax})`);
      const polyPts = [...pts, pts[0]].map((pt) =>
        add(`IFCCARTESIANPOINT((${fmt(pt.x)},${fmt(pt.y)}))`)
      );
      const poly = add(`IFCPOLYLINE((${polyPts.map((id) => `#${id}`).join(',')}))`);
      const profile = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${poly})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(#${profile},#${wcs},#${dirZ},${fmt(t)})`);
      const rep = add(`IFCSHAPEREPRESENTATION(#${bodySubCtx},'Body','SweptSolid',(#${solid}))`);
      shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
    } else if (pts.length >= 2) {
      const a = pts[0];
      const b = pts[pts.length - 1];
      const dxSpan = b.x - a.x;
      const dySpan = b.y - a.y;
      const len = Math.max(0.25, Math.hypot(dxSpan, dySpan));
      const ang = Math.atan2(dySpan, dxSpan);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const isBeam = isBeamComponentType(mType);
      const thick = isBeam
        ? (dims.widthMm ?? 250) / 1000
        : mType === 'hcb-wall'
        ? (dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 100
        : mType === 'door' || mType === 'window'
        ? 0.2
        : (dims.thicknessMm ?? dims.widthMm ?? 200) / 1000;
      const h = isBeam
        ? (dims.depthMm ?? 450) / 1000
        : mType === 'door'
        ? dims.openingHeightM ?? 2.1
        : mType === 'window'
        ? dims.openingHeightM ?? 1.2
        : dims.memberDepthM ?? cls?.wallHeightMeters ?? storeyH;
      const cz =
        mType === 'grade-beam'
          ? -h
          : isBeam
          ? storeyH - h
          : mType === 'window'
          ? dims.sillHeightM ?? 0.9
          : 0;
      const built = buildBoxShape(len, thick, h, cx, cy, cz, storeyPlace, ang);
      placement = built.placement;
      shape = built.shape;
    } else {
      const built = buildBoxShape(0.6, 0.6, 1.0, pts[0].x, pts[0].y, 0, storeyPlace);
      placement = built.placement;
      shape = built.shape;
    }

    const ifcUpper = bim.ifcClass.toUpperCase();
    const guid = bim.ifcGlobalId;
    const tag = escIfc(item.memberMark || item.id.slice(-6));
    const name = escIfc(item.memberMark ? `${item.memberMark} - ${item.label}` : item.label);
    const desc = escIfc(`${mType} | ${bim.discipline} | ${bim.phase} | LOD ${bim.lod}`);

    // Emit class-appropriate attribute list per IFC4 schema
    let elemId = 0;
    if (ifcUpper === 'IFCFOOTING') {
      elemId = add(`IFCFOOTING('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.PAD_FOOTING.)`);
    } else if (ifcUpper === 'IFCCOLUMN') {
      elemId = add(`IFCCOLUMN('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.COLUMN.)`);
    } else if (ifcUpper === 'IFCBEAM') {
      elemId = add(`IFCBEAM('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.BEAM.)`);
    } else if (ifcUpper === 'IFCSLAB') {
      elemId = add(`IFCSLAB('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.FLOOR.)`);
    } else if (ifcUpper === 'IFCWALL' || ifcUpper === 'IFCWALLSTANDARDCASE') {
      elemId = add(`IFCWALL('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.STANDARD.)`);
    } else if (ifcUpper === 'IFCSTAIR') {
      elemId = add(`IFCSTAIR('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.STRAIGHT_RUN_STAIR.)`);
    } else if (ifcUpper === 'IFCROOF') {
      elemId = add(`IFCROOF('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.GABLE_ROOF.)`);
    } else if (ifcUpper === 'IFCDOOR') {
      const ow = dims.openingWidthM ?? (dims.widthMm ?? 900) / 1000;
      const oh = dims.openingHeightM ?? (dims.depthMm ?? 2100) / 1000;
      elemId = add(`IFCDOOR('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',${fmt(oh)},${fmt(ow)},.DOOR.,.SINGLE_SWING_LEFT.,$)`);
    } else if (ifcUpper === 'IFCWINDOW') {
      const ow = dims.openingWidthM ?? (dims.widthMm ?? 1500) / 1000;
      const oh = dims.openingHeightM ?? (dims.depthMm ?? 1200) / 1000;
      elemId = add(`IFCWINDOW('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',${fmt(oh)},${fmt(ow)},.WINDOW.,.SINGLE_PANEL.,$)`);
    } else if (ifcUpper === 'IFCSPACE') {
      elemId = add(`IFCSPACE('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${escIfc(item.label)}',.ELEMENT.,.INTERNAL.,$)`);
    } else if (ifcUpper === 'IFCFLOWTERMINAL') {
      elemId = add(`IFCFLOWTERMINAL('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}')`);
    } else if (ifcUpper === 'IFCDISTRIBUTIONCONTROLELEMENT') {
      elemId = add(`IFCDISTRIBUTIONCONTROLELEMENT('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}')`);
    } else {
      elemId = add(`IFCBUILDINGELEMENTPROXY('${guid}',#${ownerHist},'${name}','${desc}',$,#${placement},#${shape},'${tag}',.USERDEFINED.)`);
    }

    storeyElements.get(level.id)?.push(elemId);

    // Attach Pset_FeyselBIM Property Set
    const props: number[] = [];
    props.push(add(`IFCPROPERTYSINGLEVALUE('Discipline',$,IFCTEXT('${escIfc(bim.discipline)}'),$)`));
    props.push(add(`IFCPROPERTYSINGLEVALUE('Phase',$,IFCTEXT('${escIfc(bim.phase)}'),$)`));
    props.push(add(`IFCPROPERTYSINGLEVALUE('LOD',$,IFCTEXT('LOD ${escIfc(bim.lod)}'),$)`));
    props.push(add(`IFCPROPERTYSINGLEVALUE('OmniClass',$,IFCTEXT('${escIfc(bim.omniClass)}'),$)`));
    props.push(add(`IFCPROPERTYSINGLEVALUE('ConcreteGrade',$,IFCTEXT('${escIfc(dims.concreteGrade || '')}'),$)`));
    if (bim.fireRating) {
      props.push(add(`IFCPROPERTYSINGLEVALUE('FireRating',$,IFCTEXT('${escIfc(bim.fireRating)}'),$)`));
    }
    if (bim.zone) {
      props.push(add(`IFCPROPERTYSINGLEVALUE('Zone',$,IFCTEXT('${escIfc(bim.zone)}'),$)`));
    }
    if (item.reinforcementSummary) {
      props.push(add(`IFCPROPERTYSINGLEVALUE('RebarSpec',$,IFCTEXT('${escIfc(item.reinforcementSummary)}'),$)`));
    }
    const pset = add(
      `IFCPROPERTYSET('${generateIfcGlobalId(`pset-${item.id}`)}',#${ownerHist},'Pset_FeyselBIM',$,(${props.map((p) => `#${p}`).join(',')}))`
    );
    add(
      `IFCRELDEFINESBYPROPERTIES('${generateIfcGlobalId(`relp-${item.id}`)}',#${ownerHist},$,$,(#${elemId}),#${pset})`
    );

    // Attach Qto_BaseQuantities
    const qtos: number[] = [];
    if (metrics.volumeM3 > 0) {
      qtos.push(add(`IFCQUANTITYVOLUME('NetVolume',$,$,${fmt(metrics.volumeM3)},$)`));
    }
    const qArea =
      mType === 'hcb-wall' || mType === 'room-finish' ? metrics.wallAreaM2 : metrics.areaM2;
    if (qArea > 0) {
      qtos.push(add(`IFCQUANTITYAREA('GrossArea',$,$,${fmt(qArea)},$)`));
    }
    if (metrics.perimeterM > 0) {
      qtos.push(add(`IFCQUANTITYLENGTH('Length',$,$,${fmt(metrics.perimeterM)},$)`));
    }
    if (qtos.length > 0) {
      const qset = add(
        `IFCELEMENTQUANTITY('${generateIfcGlobalId(`qto-${item.id}`)}',#${ownerHist},'Qto_BaseQuantities',$,'FEYSEL BIM',(${qtos.map((q) => `#${q}`).join(',')}))`
      );
      add(
        `IFCRELDEFINESBYPROPERTIES('${generateIfcGlobalId(`relq-${item.id}`)}',#${ownerHist},$,$,(#${elemId}),#${qset})`
      );
    }
  }

  // Relate elements to their Building Storey
  for (const [lvlId, elemIds] of storeyElements.entries()) {
    if (elemIds.length === 0) continue;
    const sId = storeyEntityById.get(lvlId);
    if (!sId) continue;
    add(
      `IFCRELCONTAINEDINSPATIALSTRUCTURE('${generateIfcGlobalId(`relc-${lvlId}`)}',#${ownerHist},$,$,(${elemIds.map((id) => `#${id}`).join(',')}),#${sId})`
    );
  }

  const safeName = escIfc(projectName || 'Feysel BIM Project');
  return [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');`,
    `FILE_NAME('${safeName}.ifc','${nowIso}',('${escIfc(settings.author)}'),('${escIfc(settings.organization)}'),'FEYSEL BIM 2026','FEYSEL BIM Exporter','');`,
    `FILE_SCHEMA(('IFC4'));`,
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}

export function downloadIfc4File(params: {
  projectName: string;
  settings?: BimProjectSettings;
  levels: BuildingLevel[];
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
}): { fileName: string; elementCount: number; storeyCount: number } {
  const content = generateIfc4StepContent(params);
  const blob = new Blob([content], { type: 'application/x-step;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (params.projectName || 'Feysel_BIM_Project').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeName}.ifc`;
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return {
    fileName,
    elementCount: params.items.length,
    storeyCount: params.levels.length,
  };
}
