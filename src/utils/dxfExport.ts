import {
  isBeamComponentType,
  isRcDetailComponentType,
  PlanSheet,
  Point,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeItemMetrics, rebarUnitWeightKgPerM } from './geometry';
import { computeGridGeometry } from './gridSystem';
import {
  computeMemberRebarDetail,
  MemberRebarDetailOutput,
  resolveItemComponentType,
} from './rebarDetailing';
import { getContinuousGbSheetIds } from './rebarSync';

import { getCachedCadDrawing } from './cadLoader';

export interface DxfExportOptions {
  units: 'm' | 'mm';
  includePlanAndGrid: boolean;
  includeRawCadEntities?: boolean;
  includeRebarDetails: boolean;
  includeBbsTable: boolean;
  includeTitleBlock: boolean;
  sheetScope: 'active' | 'all';
}

class DxfWriter {
  private entities: string[] = [];
  private customLayers = new Set<string>();
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;

  private track(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.minX) this.minX = x;
    if (y < this.minY) this.minY = y;
    if (x > this.maxX) this.maxX = x;
    if (y > this.maxY) this.maxY = y;
  }

  private fmt(n: number): string {
    return Number.isFinite(n) ? n.toFixed(4) : '0.0000';
  }

  registerLayer(layer: string) {
    if (layer && layer.trim()) {
      this.customLayers.add(layer.trim());
    }
  }

  addLine(x1: number, y1: number, x2: number, y2: number, layer: string) {
    this.registerLayer(layer);
    this.track(x1, y1);
    this.track(x2, y2);
    this.entities.push(
      '0',
      'LINE',
      '8',
      layer,
      '10',
      this.fmt(x1),
      '20',
      this.fmt(y1),
      '30',
      '0.0',
      '11',
      this.fmt(x2),
      '21',
      this.fmt(y2),
      '31',
      '0.0'
    );
  }

  addRect(x: number, y: number, w: number, h: number, layer: string) {
    this.addPolyline(
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
      layer,
      true
    );
  }

  addCenteredRect(cx: number, cy: number, w: number, h: number, layer: string) {
    this.addRect(cx - w / 2, cy - h / 2, w, h, layer);
  }

  addPolyline(pts: Point[], layer: string, closed = false) {
    if (pts.length < 2) return;
    this.registerLayer(layer);
    this.entities.push(
      '0',
      'POLYLINE',
      '8',
      layer,
      '66',
      '1',
      '70',
      closed ? '1' : '0'
    );
    for (const pt of pts) {
      this.track(pt.x, pt.y);
      this.entities.push(
        '0',
        'VERTEX',
        '8',
        layer,
        '10',
        this.fmt(pt.x),
        '20',
        this.fmt(pt.y),
        '30',
        '0.0'
      );
    }
    this.entities.push('0', 'SEQEND');
  }

  addCircle(cx: number, cy: number, r: number, layer: string) {
    this.registerLayer(layer);
    this.track(cx - r, cy - r);
    this.track(cx + r, cy + r);
    this.entities.push(
      '0',
      'CIRCLE',
      '8',
      layer,
      '10',
      this.fmt(cx),
      '20',
      this.fmt(cy),
      '30',
      '0.0',
      '40',
      this.fmt(Math.max(0.0001, r))
    );
  }

  addArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number, layer: string) {
    this.track(cx - r, cy - r);
    this.track(cx + r, cy + r);
    this.entities.push(
      '0',
      'ARC',
      '8',
      layer,
      '10',
      this.fmt(cx),
      '20',
      this.fmt(cy),
      '30',
      '0.0',
      '40',
      this.fmt(Math.max(0.0001, r)),
      '50',
      this.fmt(startDeg),
      '51',
      this.fmt(endDeg)
    );
  }

  addText(
    x: number,
    y: number,
    height: number,
    text: string,
    layer: string,
    align: 'left' | 'center' | 'right' = 'left',
    rotationDeg = 0
  ) {
    const clean = text.replace(/[\r\n]+/g, ' ').replace(/Φ/g, '%%c').trim();
    if (!clean) return;
    this.registerLayer(layer);
    this.track(x, y);
    const hAlign = align === 'center' ? 1 : align === 'right' ? 2 : 0;
    this.entities.push(
      '0',
      'TEXT',
      '8',
      layer,
      '7',
      'STANDARD',
      '10',
      this.fmt(x),
      '20',
      this.fmt(y),
      '30',
      '0.0',
      '40',
      this.fmt(Math.max(0.01, height)),
      '1',
      clean,
      '50',
      this.fmt(rotationDeg)
    );
    if (hAlign !== 0) {
      this.entities.push(
        '72',
        String(hAlign),
        '73',
        '2',
        '11',
        this.fmt(x),
        '21',
        this.fmt(y),
        '31',
        '0.0'
      );
    }
  }

  getBounds() {
    if (!Number.isFinite(this.minX)) {
      return { minX: 0, minY: 0, maxX: 20, maxY: 15 };
    }
    return {
      minX: this.minX,
      minY: this.minY,
      maxX: this.maxX,
      maxY: this.maxY,
    };
  }

  buildDxfString(units: 'm' | 'mm'): string {
    const bounds = this.getBounds();
    const ltScale = units === 'mm' ? 350.0 : 0.35;

    const layers: Array<{ name: string; color: number; ltype: string }> = [
      { name: '0', color: 7, ltype: 'CONTINUOUS' },
      { name: 'S-GRID', color: 8, ltype: 'DASHED' },
      { name: 'S-GRID-TEXT', color: 7, ltype: 'CONTINUOUS' },
      { name: 'S-COLS', color: 1, ltype: 'CONTINUOUS' },
      { name: 'S-FNDN', color: 30, ltype: 'CONTINUOUS' },
      { name: 'S-BEAM', color: 5, ltype: 'CONTINUOUS' },
      { name: 'S-SLAB', color: 4, ltype: 'CONTINUOUS' },
      { name: 'A-WALL', color: 2, ltype: 'CONTINUOUS' },
      { name: 'A-OPENING', color: 6, ltype: 'CONTINUOUS' },
      { name: 'S-ROOF', color: 3, ltype: 'CONTINUOUS' },
      { name: 'A-ROOM', color: 9, ltype: 'DASHED' },
      { name: 'S-REBAR', color: 1, ltype: 'CONTINUOUS' },
      { name: 'S-REBAR-TOP', color: 3, ltype: 'CONTINUOUS' },
      { name: 'S-REBAR-STIRRUP', color: 2, ltype: 'CONTINUOUS' },
      { name: 'S-REBAR-DIM', color: 8, ltype: 'CONTINUOUS' },
      { name: 'S-REBAR-TEXT', color: 7, ltype: 'CONTINUOUS' },
      { name: 'S-BBS-TABLE', color: 4, ltype: 'CONTINUOUS' },
      { name: 'G-ANNO-TTLB', color: 7, ltype: 'CONTINUOUS' },
      { name: 'G-ANNO-TEXT', color: 7, ltype: 'CONTINUOUS' },
      { name: 'G-ANNO-DIM', color: 4, ltype: 'CONTINUOUS' },
    ];
    const knownLayerNames = new Set(layers.map((l) => l.name.toUpperCase()));
    for (const customName of this.customLayers) {
      if (!knownLayerNames.has(customName.toUpperCase())) {
        knownLayerNames.add(customName.toUpperCase());
        layers.push({ name: customName, color: 7, ltype: 'CONTINUOUS' });
      }
    }

    const out: string[] = [];

    // HEADER
    out.push(
      '0',
      'SECTION',
      '2',
      'HEADER',
      '9',
      '$ACADVER',
      '1',
      'AC1009',
      '9',
      '$INSUNITS',
      '70',
      units === 'mm' ? '4' : '6',
      '9',
      '$LTSCALE',
      '40',
      ltScale.toFixed(2),
      '9',
      '$EXTMIN',
      '10',
      this.fmt(bounds.minX - (units === 'mm' ? 1000 : 1)),
      '20',
      this.fmt(bounds.minY - (units === 'mm' ? 1000 : 1)),
      '30',
      '0.0',
      '9',
      '$EXTMAX',
      '10',
      this.fmt(bounds.maxX + (units === 'mm' ? 1000 : 1)),
      '20',
      this.fmt(bounds.maxY + (units === 'mm' ? 1000 : 1)),
      '30',
      '0.0',
      '0',
      'ENDSEC'
    );

    // TABLES
    out.push('0', 'SECTION', '2', 'TABLES');

    // LTYPE Table
    out.push(
      '0',
      'TABLE',
      '2',
      'LTYPE',
      '70',
      '2',
      '0',
      'LTYPE',
      '2',
      'CONTINUOUS',
      '70',
      '0',
      '3',
      'Solid line',
      '72',
      '65',
      '73',
      '0',
      '40',
      '0.0',
      '0',
      'LTYPE',
      '2',
      'DASHED',
      '70',
      '0',
      '3',
      '__ __ __ __',
      '72',
      '65',
      '73',
      '2',
      '40',
      '0.75',
      '49',
      '0.5',
      '49',
      '-0.25',
      '0',
      'ENDTAB'
    );

    // LAYER Table
    out.push('0', 'TABLE', '2', 'LAYER', '70', String(layers.length));
    for (const l of layers) {
      out.push(
        '0',
        'LAYER',
        '2',
        l.name,
        '70',
        '0',
        '62',
        String(l.color),
        '6',
        l.ltype
      );
    }
    out.push('0', 'ENDTAB');

    // STYLE Table
    out.push(
      '0',
      'TABLE',
      '2',
      'STYLE',
      '70',
      '1',
      '0',
      'STYLE',
      '2',
      'STANDARD',
      '70',
      '0',
      '40',
      '0.0',
      '41',
      '1.0',
      '50',
      '0.0',
      '71',
      '0',
      '42',
      units === 'mm' ? '200.0' : '0.2',
      '3',
      'txt',
      '4',
      '',
      '0',
      'ENDTAB'
    );

    out.push('0', 'ENDSEC');

    // BLOCKS
    out.push('0', 'SECTION', '2', 'BLOCKS', '0', 'ENDSEC');

    // ENTITIES
    out.push('0', 'SECTION', '2', 'ENTITIES', ...this.entities, '0', 'ENDSEC', '0', 'EOF');

    return out.join('\n');
  }
}

function drawMemberDetailFrame(
  dxf: DxfWriter,
  detailOut: MemberRebarDetailOutput,
  originX: number,
  originY: number,
  uScale: number
) {
  // Frame dimensions: 14m x 7.5m in CAD meters (or 14000 x 7500 mm)
  const fw = 14.0 * uScale;
  const fh = 7.5 * uScale;
  const headerH = 0.85 * uScale;
  const txtSm = 0.17 * uScale;
  const txtMd = 0.23 * uScale;

  // Outer Frame & Header Divider
  dxf.addRect(originX, originY, fw, fh, 'G-ANNO-TTLB');
  dxf.addLine(originX, originY + fh - headerH, originX + fw, originY + fh - headerH, 'G-ANNO-TTLB');
  dxf.addLine(originX + 6.0 * uScale, originY, originX + 6.0 * uScale, originY + fh - headerH, 'S-REBAR-DIM');

  const { memberType, memberMark, detail, dimensions } = detailOut;
  const dimDesc =
    memberType === 'slab'
      ? `${dimensions.lxM.toFixed(2)}x${dimensions.lyM.toFixed(2)}m t=${dimensions.tMm}mm`
      : memberType === 'footing'
      ? `${dimensions.bMm}x${dimensions.hMm}x${dimensions.tMm}mm`
      : memberType === 'column'
      ? `${dimensions.bMm}x${dimensions.tMm} H=${dimensions.spanM.toFixed(2)}m`
      : `${dimensions.bMm}x${dimensions.hMm} L=${dimensions.spanM.toFixed(2)}m`;

  dxf.addText(
    originX + 0.3 * uScale,
    originY + fh - 0.38 * uScale,
    txtMd,
    `${memberMark}  |  ${dimDesc}  |  Total Steel: ${detailOut.totalWeightKg.toFixed(1)} kg (${detailOut.steelRatioKgPerM3.toFixed(0)} kg/m3)`,
    'S-REBAR-TEXT',
    'left'
  );
  dxf.addText(
    originX + 0.3 * uScale,
    originY + fh - 0.72 * uScale,
    txtSm,
    `SPEC: ${detailOut.summaryText}  |  Cover c=${detail.coverMm}mm`,
    'S-REBAR-DIM',
    'left'
  );

  // LEFT PANE: Cross-Section (centered around secCx, secCy)
  const secCx = originX + 3.0 * uScale;
  const secCy = originY + 3.35 * uScale;

  if (isBeamComponentType(memberType) || memberType === 'column') {
    const bM = dimensions.bMm / 1000;
    const hM = (memberType === 'column' ? dimensions.tMm : dimensions.hMm) / 1000;
    const fitScale = Math.min((3.2 * uScale) / Math.max(0.15, bM), (3.8 * uScale) / Math.max(0.15, hM));
    const drawW = bM * fitScale;
    const drawH = hM * fitScale;
    const covDraw = Math.max(0.14 * uScale, (detail.coverMm / 1000) * fitScale);

    const sx = secCx - drawW / 2;
    const sy = secCy - drawH / 2;
    dxf.addRect(sx, sy, drawW, drawH, memberType === 'column' ? 'S-COLS' : 'S-BEAM');

    // Stirrup Closed Loop
    const ix = sx + covDraw;
    const iy = sy + covDraw;
    const iw = Math.max(0.3 * uScale, drawW - 2 * covDraw);
    const ih = Math.max(0.3 * uScale, drawH - 2 * covDraw);
    dxf.addRect(ix, iy, iw, ih, 'S-REBAR-STIRRUP');

    // 135 degree hooks at top-right
    dxf.addLine(ix + iw - 0.05 * uScale, iy + ih, ix + iw - 0.28 * uScale, iy + ih - 0.25 * uScale, 'S-REBAR-STIRRUP');

    const barR = 0.075 * uScale;
    if (isBeamComponentType(memberType)) {
      const topN = Math.max(2, detail.topBarCount);
      const botN = Math.max(2, detail.bottomBarCount);
      for (let i = 0; i < topN; i++) {
        const bx = ix + barR + (i / (topN - 1)) * Math.max(0, iw - 2 * barR);
        dxf.addCircle(bx, iy + ih - barR, barR, 'S-REBAR-TOP');
      }
      for (let i = 0; i < botN; i++) {
        const bx = ix + barR + (i / (botN - 1)) * Math.max(0, iw - 2 * barR);
        dxf.addCircle(bx, iy + barR, barR, 'S-REBAR');
      }
      if (detail.stirrupLegs >= 4) {
        dxf.addRect(ix + iw * 0.34, iy, iw * 0.32, ih, 'S-REBAR-STIRRUP');
      }
    } else {
      // Column perimeter bars
      const corners = [
        { x: ix + barR, y: iy + ih - barR },
        { x: ix + iw - barR, y: iy + ih - barR },
        { x: ix + iw - barR, y: iy + barR },
        { x: ix + barR, y: iy + barR },
      ];
      corners.forEach((p) => dxf.addCircle(p.x, p.y, barR, 'S-REBAR'));
      const extra = Math.max(0, (detail.bottomBarCount || 8) - 4);
      const perFace = Math.floor(extra / 4);
      const rem = extra % 4;
      const tbExtra = perFace + (rem >= 2 ? 1 : 0);
      for (let i = 1; i <= tbExtra; i++) {
        const f = i / (tbExtra + 1);
        dxf.addCircle(ix + barR + f * (iw - 2 * barR), iy + ih - barR, barR, 'S-REBAR');
        dxf.addCircle(ix + barR + f * (iw - 2 * barR), iy + barR, barR, 'S-REBAR');
      }
      for (let i = 1; i <= perFace; i++) {
        const f = i / (perFace + 1);
        dxf.addCircle(ix + barR, iy + barR + f * (ih - 2 * barR), barR, 'S-REBAR');
        dxf.addCircle(ix + iw - barR, iy + barR + f * (ih - 2 * barR), barR, 'S-REBAR');
      }
      if (detail.stirrupLegs >= 4) {
        dxf.addPolyline(
          [
            { x: ix + iw / 2, y: iy + ih },
            { x: ix + iw, y: iy + ih / 2 },
            { x: ix + iw / 2, y: iy },
            { x: ix, y: iy + ih / 2 },
          ],
          'S-REBAR-STIRRUP',
          true
        );
      }
    }

    // Section Labels
    dxf.addText(secCx, sy - 0.38 * uScale, txtSm, `b = ${dimensions.bMm} mm`, 'S-REBAR-DIM', 'center');
    dxf.addText(
      sx - 0.4 * uScale,
      secCy,
      txtSm,
      `${memberType === 'column' ? 't' : 'h'} = ${memberType === 'column' ? dimensions.tMm : dimensions.hMm} mm`,
      'S-REBAR-DIM',
      'center',
      90
    );
    dxf.addText(secCx, originY + 0.45 * uScale, txtSm, 'CROSS-SECTION A-A (NTS)', 'S-REBAR-TEXT', 'center');
  } else {
    // Footing or Slab Section
    const sw = 4.2 * uScale;
    const sh = (memberType === 'footing' ? 1.25 : 0.9) * uScale;
    const sx = secCx - sw / 2;
    const sy = secCy - sh / 2;
    dxf.addRect(sx, sy, sw, sh, memberType === 'footing' ? 'S-FNDN' : 'S-SLAB');
    if (memberType === 'footing') {
      dxf.addRect(secCx - 0.55 * uScale, sy + sh, 1.1 * uScale, 1.2 * uScale, 'S-COLS');
      // Bottom U-bar
      dxf.addPolyline(
        [
          { x: sx + 0.15 * uScale, y: sy + sh - 0.15 * uScale },
          { x: sx + 0.15 * uScale, y: sy + 0.18 * uScale },
          { x: sx + sw - 0.15 * uScale, y: sy + 0.18 * uScale },
          { x: sx + sw - 0.15 * uScale, y: sy + sh - 0.15 * uScale },
        ],
        'S-REBAR',
        false
      );
    } else {
      dxf.addLine(sx + 0.12 * uScale, sy + 0.16 * uScale, sx + sw - 0.12 * uScale, sy + 0.16 * uScale, 'S-REBAR');
      if (detail.topMeshBarDiaMm && detail.topMeshSpacingMm) {
        dxf.addLine(sx + 0.12 * uScale, sy + sh - 0.16 * uScale, sx + 1.3 * uScale, sy + sh - 0.16 * uScale, 'S-REBAR-TOP');
        dxf.addLine(sx + sw - 1.3 * uScale, sy + sh - 0.16 * uScale, sx + sw - 0.12 * uScale, sy + sh - 0.16 * uScale, 'S-REBAR-TOP');
      }
    }
    dxf.addText(secCx, originY + 0.45 * uScale, txtSm, `SECTION (t = ${dimensions.tMm} mm)`, 'S-REBAR-TEXT', 'center');
  }

  // RIGHT PANE: Longitudinal Elevation / Plan Grid
  const elX = originX + 6.6 * uScale;
  const elW = 6.8 * uScale;
  const elCy = originY + 3.35 * uScale;

  if (isBeamComponentType(memberType)) {
    const bh = 1.65 * uScale;
    const by = elCy - bh / 2;
    dxf.addRect(elX, by, elW, bh, 'S-BEAM');
    // Top hooked bar
    dxf.addPolyline(
      [
        { x: elX + 0.1 * uScale, y: by + 0.55 * uScale },
        { x: elX + 0.1 * uScale, y: by + bh - 0.18 * uScale },
        { x: elX + elW - 0.1 * uScale, y: by + bh - 0.18 * uScale },
        { x: elX + elW - 0.1 * uScale, y: by + 0.55 * uScale },
      ],
      'S-REBAR-TOP',
      false
    );
    // Bottom hooked bar
    dxf.addPolyline(
      [
        { x: elX + 0.1 * uScale, y: by + bh - 0.55 * uScale },
        { x: elX + 0.1 * uScale, y: by + 0.18 * uScale },
        { x: elX + elW - 0.1 * uScale, y: by + 0.18 * uScale },
        { x: elX + elW - 0.1 * uScale, y: by + bh - 0.55 * uScale },
      ],
      'S-REBAR',
      false
    );
    // Stirrup ticks
    const tickN = 12;
    for (let i = 0; i < tickN; i++) {
      const tx = elX + 0.35 * uScale + (i / (tickN - 1)) * (elW - 0.7 * uScale);
      dxf.addLine(tx, by + 0.16 * uScale, tx, by + bh - 0.16 * uScale, 'S-REBAR-STIRRUP');
    }
    dxf.addText(
      elX + elW / 2,
      by + bh + 0.3 * uScale,
      txtSm,
      `TOP: ${detail.topBarCount}Φ${detail.topBarDiaMm} (L=${(detailOut.lines[0]?.shapeLengthM || 0).toFixed(2)}m)`,
      'S-REBAR-TOP',
      'center'
    );
    dxf.addText(
      elX + elW / 2,
      by - 0.42 * uScale,
      txtSm,
      `BOT: ${detail.bottomBarCount}Φ${detail.bottomBarDiaMm} (L=${(detailOut.lines[1]?.shapeLengthM || 0).toFixed(2)}m)`,
      'S-REBAR',
      'center'
    );
    dxf.addText(
      elX + elW / 2,
      originY + 0.45 * uScale,
      txtSm,
      `SPAN L = ${dimensions.spanM.toFixed(2)}m | LINKS Φ${detail.stirrupDiaMm} c/c ${detail.stirrupSpacingMm}mm`,
      'S-REBAR-TEXT',
      'center'
    );
  } else if (memberType === 'column') {
    const cw = 1.4 * uScale;
    const ch = 4.0 * uScale;
    const cx = elX + 1.4 * uScale;
    const cy = elCy - ch / 2;
    dxf.addRect(cx, cy, cw, ch, 'S-COLS');
    dxf.addLine(cx + 0.18 * uScale, cy, cx + 0.18 * uScale, cy + ch + 0.65 * uScale, 'S-REBAR');
    dxf.addLine(cx + cw - 0.18 * uScale, cy, cx + cw - 0.18 * uScale, cy + ch + 0.65 * uScale, 'S-REBAR');
    for (let i = 0; i < 10; i++) {
      const ty = cy + 0.2 * uScale + (i / 9) * (ch - 0.4 * uScale);
      dxf.addLine(cx + 0.15 * uScale, ty, cx + cw - 0.15 * uScale, ty, 'S-REBAR-STIRRUP');
    }
    dxf.addText(
      cx + cw + 0.45 * uScale,
      elCy + 0.4 * uScale,
      txtSm,
      `${detail.bottomBarCount}Φ${detail.bottomBarDiaMm} MAIN + ${detail.lapMultiplier}d LAP`,
      'S-REBAR',
      'left'
    );
    dxf.addText(
      cx + cw + 0.45 * uScale,
      elCy - 0.15 * uScale,
      txtSm,
      `TIES Φ${detail.stirrupDiaMm} c/c ${detail.stirrupSpacingMm}mm`,
      'S-REBAR-STIRRUP',
      'left'
    );
    dxf.addText(
      elX + elW / 2,
      originY + 0.45 * uScale,
      txtSm,
      `HEIGHT H = ${dimensions.spanM.toFixed(2)}m`,
      'S-REBAR-TEXT',
      'center'
    );
  } else {
    // Footing or Slab Plan Layout
    const pw = 4.2 * uScale;
    const ph = 3.6 * uScale;
    const px = elX + (elW - pw) / 2;
    const py = elCy - ph / 2;
    dxf.addRect(px, py, pw, ph, memberType === 'footing' ? 'S-FNDN' : 'S-SLAB');
    for (let i = 0; i < 6; i++) {
      const yy = py + 0.35 * uScale + (i / 5) * (ph - 0.7 * uScale);
      dxf.addLine(px + 0.2 * uScale, yy, px + pw - 0.2 * uScale, yy, 'S-REBAR');
      const xx = px + 0.35 * uScale + (i / 5) * (pw - 0.7 * uScale);
      dxf.addLine(xx, py + 0.2 * uScale, xx, py + ph - 0.2 * uScale, 'S-REBAR-STIRRUP');
    }
    if (memberType === 'footing') {
      dxf.addCenteredRect(px + pw / 2, py + ph / 2, 0.75 * uScale, 0.75 * uScale, 'S-COLS');
    }
    dxf.addText(
      elX + elW / 2,
      originY + 0.45 * uScale,
      txtSm,
      `PLAN ${dimensions.lxM.toFixed(2)}m x ${dimensions.lyM.toFixed(2)}m | MESH Φ${detail.meshBarDiaMm} c/c ${detail.meshSpacingMm} B/W`,
      'S-REBAR-TEXT',
      'center'
    );
  }
}

export function exportProjectToDxf(params: {
  projectName: string;
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  options: DxfExportOptions;
}) {
  const { projectName, sheets, activeSheet, classifications, items, rebarEntries, options } = params;
  const uScale = options.units === 'mm' ? 1000 : 1;
  const dxf = new DxfWriter();
  const clsMap = new Map(classifications.map((c) => [c.id, c]));

  const targetSheets =
    options.sheetScope === 'all' && sheets.length > 0
      ? sheets
      : activeSheet
      ? [activeSheet]
      : sheets.slice(0, 1);

  const scopedItems = items.filter((it) => targetSheets.some((s) => s.id === it.sheetId));
  const sheetMap = new Map(targetSheets.map((s) => [s.id, s]));

  // --------------------------------------------------------------------------
  // 1. FLOOR PLAN & STRUCTURAL GRID GEOMETRY
  // --------------------------------------------------------------------------
  let planMaxX = 20 * uScale;
  let planMaxY = 16 * uScale;
  let planMinY = 0;

  if (options.includePlanAndGrid && targetSheets.length > 0) {
    let sheetOffsetX = 0;

    for (const sheet of targetSheets) {
      const ppm = sheet.pixelsPerMeter && sheet.pixelsPerMeter > 0 ? sheet.pixelsPerMeter : 72;
      const refX = sheet.structuralGrid ? sheet.structuralGrid.originX : 0;
      const refY = sheet.structuralGrid ? sheet.structuralGrid.originY : sheet.height;

      const toCad = (pt: Point): Point => ({
        x: ((pt.x - refX) / ppm) * uScale + sheetOffsetX,
        y: (-(pt.y - refY) / ppm) * uScale,
      });

      // Sheet Header Label in CAD
      dxf.addText(
        sheetOffsetX,
        -(sheet.height / ppm) * uScale + 0.5 * uScale,
        0.28 * uScale,
        `PLAN: ${sheet.sheetCode} - ${sheet.title}`,
        'G-ANNO-TTLB',
        'left'
      );

      // Export Original & Edited CAD Entities (if sheet has vector CAD data)
      if (options.includeRawCadEntities !== false) {
        const cadData = getCachedCadDrawing(sheet.id);
        if (cadData && cadData.entities.length > 0) {
          for (const ent of cadData.entities) {
            if (ent.kind === 'insert') continue;
            const layerName = (ent.layer || '0').replace(/[^\w.-]/g, '_');
            if (ent.kind === 'polyline' && ent.points.length >= 2) {
              dxf.addPolyline(ent.points.map(toCad), layerName, ent.closed);
            } else if (ent.kind === 'circle' && ent.radius > 0) {
              const cp = toCad(ent.center);
              dxf.addCircle(cp.x, cp.y, (ent.radius / ppm) * uScale, layerName);
            } else if (ent.kind === 'text' && ent.text.trim()) {
              const tp = toCad(ent.pos);
              dxf.addText(
                tp.x,
                tp.y,
                Math.max(0.08 * uScale, (ent.heightPx / ppm) * uScale),
                ent.text,
                layerName,
                'left',
                ent.rotationDeg || 0
              );
            }
          }
        }
      }

      // Draw Structural Grid & C/C Dimensions
      if (sheet.structuralGrid && sheet.structuralGrid.enabled) {
        const gridGeom = computeGridGeometry(sheet.structuralGrid, ppm);
        const bubbleR = 0.34 * uScale;
        const gridTxtH = 0.24 * uScale;
        const dimTxtH = 0.19 * uScale;

        for (const ax of gridGeom.xAxes) {
          const p1 = toCad(ax.p1);
          const p2 = toCad(ax.p2);
          const bs = toCad(ax.bubbleStart);
          const be = toCad(ax.bubbleEnd);
          dxf.addLine(p1.x, p1.y, p2.x, p2.y, 'S-GRID');
          dxf.addCircle(bs.x, bs.y, bubbleR, 'S-GRID-TEXT');
          dxf.addCircle(be.x, be.y, bubbleR, 'S-GRID-TEXT');
          dxf.addText(bs.x, bs.y, gridTxtH, ax.label, 'S-GRID-TEXT', 'center');
          dxf.addText(be.x, be.y, gridTxtH, ax.label, 'S-GRID-TEXT', 'center');
        }

        for (const ay of gridGeom.yAxes) {
          const p1 = toCad(ay.p1);
          const p2 = toCad(ay.p2);
          const bs = toCad(ay.bubbleStart);
          const be = toCad(ay.bubbleEnd);
          dxf.addLine(p1.x, p1.y, p2.x, p2.y, 'S-GRID');
          dxf.addCircle(bs.x, bs.y, bubbleR, 'S-GRID-TEXT');
          dxf.addCircle(be.x, be.y, bubbleR, 'S-GRID-TEXT');
          dxf.addText(bs.x, bs.y, gridTxtH, ay.label, 'S-GRID-TEXT', 'center');
          dxf.addText(be.x, be.y, gridTxtH, ay.label, 'S-GRID-TEXT', 'center');
        }

        if (sheet.structuralGrid.showCcDimensions) {
          for (let i = 0; i < gridGeom.xAxes.length - 1; i++) {
            const a1 = toCad(gridGeom.xAxes[i].p1);
            const a2 = toCad(gridGeom.xAxes[i + 1].p1);
            const midX = (a1.x + a2.x) / 2;
            const midY = (a1.y + a2.y) / 2;
            const spanM = gridGeom.xAxes[i + 1].ordinateM - gridGeom.xAxes[i].ordinateM;
            const label =
              options.units === 'mm' ? `${Math.round(spanM * 1000)}` : `${spanM.toFixed(2)}m`;
            dxf.addLine(a1.x, a1.y, a2.x, a2.y, 'S-REBAR-DIM');
            dxf.addText(midX, midY + 0.18 * uScale, dimTxtH, label, 'S-GRID-TEXT', 'center');
          }
          for (let i = 0; i < gridGeom.yAxes.length - 1; i++) {
            const a1 = toCad(gridGeom.yAxes[i].p1);
            const a2 = toCad(gridGeom.yAxes[i + 1].p1);
            const midX = (a1.x + a2.x) / 2;
            const midY = (a1.y + a2.y) / 2;
            const spanM = gridGeom.yAxes[i + 1].ordinateM - gridGeom.yAxes[i].ordinateM;
            const label =
              options.units === 'mm' ? `${Math.round(spanM * 1000)}` : `${spanM.toFixed(2)}m`;
            dxf.addLine(a1.x, a1.y, a2.x, a2.y, 'S-REBAR-DIM');
            dxf.addText(midX - 0.18 * uScale, midY, dimTxtH, label, 'S-GRID-TEXT', 'center', 90);
          }
        }
      }

      // Draw Traced Structural & Architectural Items
      const sheetItems = scopedItems.filter((it) => it.sheetId === sheet.id);
      for (const item of sheetItems) {
        const cls = clsMap.get(item.classificationId);
        const mType = resolveItemComponentType(item, cls);
        const dims = item.dimensions || {};
        const tag = (item.memberMark || item.label || '').slice(0, 14);
        const txtH = 0.16 * uScale;

        if (item.geometryType === 'polygon' && item.points.length >= 3) {
          const cadPts = item.points.map(toCad);
          const layer =
            mType === 'slab'
              ? 'S-SLAB'
              : mType === 'roofing'
              ? 'S-ROOF'
              : mType === 'footing'
              ? 'S-FNDN'
              : 'A-ROOM';
          dxf.addPolyline(cadPts, layer, true);
          const cx = cadPts.reduce((s, p) => s + p.x, 0) / cadPts.length;
          const cy = cadPts.reduce((s, p) => s + p.y, 0) / cadPts.length;
          dxf.addText(cx, cy, txtH, tag, layer, 'center');
        } else if (item.geometryType === 'linear' && item.points.length >= 2) {
          const cadPts = item.points.map(toCad);
          const layer = isBeamComponentType(mType)
            ? 'S-BEAM'
            : mType === 'truss'
            ? 'S-ROOF'
            : 'A-WALL';
          dxf.addPolyline(cadPts, layer, false);

          // Draw scaled thickness band for beams & HCB walls
          const widthM =
            mType === 'hcb-wall'
              ? (dims.hcbThicknessCm ?? cls?.hcbThicknessCm ?? 20) / 100
              : isBeamComponentType(mType)
              ? (dims.widthMm && dims.widthMm > 0 ? dims.widthMm / 1000 : dims.overrideWidthM ?? 0.25)
              : 0;

          if (widthM > 0) {
            const halfW = (widthM / 2) * uScale;
            for (let i = 0; i < cadPts.length - 1; i++) {
              const p1 = cadPts[i];
              const p2 = cadPts[i + 1];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy);
              if (len < 1e-4) continue;
              const nx = (-dy / len) * halfW;
              const ny = (dx / len) * halfW;
              dxf.addLine(p1.x + nx, p1.y + ny, p2.x + nx, p2.y + ny, layer);
              dxf.addLine(p1.x - nx, p1.y - ny, p2.x - nx, p2.y - ny, layer);
            }
          } else if (mType === 'truss') {
            // Draw roof truss zigzag schematic chords
            const halfW = 0.08 * uScale;
            for (let i = 0; i < cadPts.length - 1; i++) {
              const p1 = cadPts[i];
              const p2 = cadPts[i + 1];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy);
              if (len < 1e-4) continue;
              const nx = (-dy / len) * halfW;
              const ny = (dx / len) * halfW;
              dxf.addLine(p1.x + nx, p1.y + ny, p2.x + nx, p2.y + ny, 'S-ROOF');
              dxf.addLine(p1.x - nx, p1.y - ny, p2.x - nx, p2.y - ny, 'S-ROOF');
            }
          }

          // Label midpoint
          const midIdx = Math.floor(cadPts.length / 2);
          const mp = cadPts[midIdx];
          const prev = cadPts[Math.max(0, midIdx - 1)];
          dxf.addText((mp.x + prev.x) / 2, (mp.y + prev.y) / 2 + 0.14 * uScale, txtH, tag, layer, 'center');
        } else if (item.points.length >= 1) {
          for (const pt of item.points) {
            const cp = toCad(pt);
            if (mType === 'column') {
              const bw = ((dims.widthMm && dims.widthMm > 0 ? dims.widthMm : 300) / 1000) * uScale;
              const bh =
                ((dims.thicknessMm && dims.thicknessMm > 0
                  ? dims.thicknessMm
                  : dims.depthMm && dims.depthMm <= 1200
                  ? dims.depthMm
                  : 300) /
                  1000) *
                uScale;
              dxf.addCenteredRect(cp.x, cp.y, bw, bh, 'S-COLS');
              dxf.addLine(cp.x - bw / 2, cp.y - bh / 2, cp.x + bw / 2, cp.y + bh / 2, 'S-COLS');
              dxf.addLine(cp.x - bw / 2, cp.y + bh / 2, cp.x + bw / 2, cp.y - bh / 2, 'S-COLS');
              dxf.addText(cp.x, cp.y + bh / 2 + 0.16 * uScale, txtH, tag, 'S-COLS', 'center');
            } else if (mType === 'footing') {
              const fw = ((dims.widthMm && dims.widthMm > 0 ? dims.widthMm : 1500) / 1000) * uScale;
              const fh = ((dims.depthMm && dims.depthMm > 0 ? dims.depthMm : 1500) / 1000) * uScale;
              dxf.addCenteredRect(cp.x, cp.y, fw, fh, 'S-FNDN');
              dxf.addText(cp.x, cp.y + fh / 2 + 0.16 * uScale, txtH, tag, 'S-FNDN', 'center');
            } else if (mType === 'door') {
              const dw =
                (dims.openingWidthM && dims.openingWidthM > 0
                  ? dims.openingWidthM
                  : (dims.widthMm || 900) / 1000) * uScale;
              dxf.addLine(cp.x - dw / 2, cp.y, cp.x - dw / 2, cp.y + dw, 'A-OPENING');
              dxf.addArc(cp.x - dw / 2, cp.y, dw, 0, 90, 'A-OPENING');
              dxf.addLine(cp.x - dw / 2, cp.y, cp.x + dw / 2, cp.y, 'A-OPENING');
              dxf.addText(cp.x, cp.y - 0.22 * uScale, txtH, tag, 'A-OPENING', 'center');
            } else if (mType === 'window') {
              const ww =
                (dims.openingWidthM && dims.openingWidthM > 0
                  ? dims.openingWidthM
                  : (dims.widthMm || 1500) / 1000) * uScale;
              dxf.addCenteredRect(cp.x, cp.y, ww, 0.18 * uScale, 'A-OPENING');
              dxf.addLine(cp.x - ww / 2, cp.y, cp.x + ww / 2, cp.y, 'A-OPENING');
              dxf.addText(cp.x, cp.y + 0.2 * uScale, txtH, tag, 'A-OPENING', 'center');
            } else {
              dxf.addCircle(cp.x, cp.y, 0.2 * uScale, 'A-OPENING');
              dxf.addText(cp.x, cp.y + 0.26 * uScale, txtH, tag, 'A-OPENING', 'center');
            }
          }
        }
      }

      sheetOffsetX += ((sheet.width / ppm) + 6) * uScale;
    }

    const b = dxf.getBounds();
    planMaxX = b.maxX;
    planMaxY = b.maxY;
    planMinY = b.minY;
  }

  // --------------------------------------------------------------------------
  // 2. REBAR DETAILING CAD SHEETS (Right of Floor Plan)
  // --------------------------------------------------------------------------
  const rcItems = scopedItems.filter((it) =>
    isRcDetailComponentType(resolveItemComponentType(it, clsMap.get(it.classificationId)))
  );

  const computedRcDetails = rcItems.map((it) => {
    const sh = sheetMap.get(it.sheetId);
    const cls = clsMap.get(it.classificationId);
    return computeMemberRebarDetail(it, cls, sh?.pixelsPerMeter ?? null);
  });

  const detailStartX = options.includePlanAndGrid ? planMaxX + 4.0 * uScale : 0;
  let detailBottomY = planMaxY;

  if (options.includeRebarDetails && computedRcDetails.length > 0) {
    const cols = 2;
    const frameW = 14.0 * uScale;
    const frameH = 7.5 * uScale;
    const gapX = 1.4 * uScale;
    const gapY = 1.4 * uScale;

    dxf.addText(
      detailStartX,
      planMaxY + 0.65 * uScale,
      0.38 * uScale,
      `REINFORCEMENT DETAILING SCHEDULE (EUROCODE 2 / BS 8666)`,
      'G-ANNO-TTLB',
      'left'
    );

    computedRcDetails.forEach((det, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const fx = detailStartX + col * (frameW + gapX);
      const fy = planMaxY - (row + 1) * frameH - row * gapY;
      drawMemberDetailFrame(dxf, det, fx, fy, uScale);
      if (fy < detailBottomY) detailBottomY = fy;
    });
  }

  // --------------------------------------------------------------------------
  // 3. BAR BENDING SCHEDULE (BBS) CAD TABLE
  // --------------------------------------------------------------------------
  if (options.includeBbsTable) {
    // Combine explicit rebarEntries matching scope PLUS computed lines only for RC members
    // not already represented in activeBbs (and not covered by Continuous Grade Beam on that sheet).
    // Guarantees zero omitted members and zero double-counting.
    const scopedSheetIds = new Set(targetSheets.map((s) => s.id));
    const activeBbs = rebarEntries.filter(
      (r) => !r.sheetId || scopedSheetIds.has(r.sheetId)
    );
    const coveredMemberIds = new Set(
      activeBbs.map((r) => r.memberItemId).filter((id): id is string => Boolean(id))
    );
    const cgbSheets = getContinuousGbSheetIds(activeBbs);
    const hasGlobalCgb = cgbSheets.has('__global__');

    const rows: Array<{
      mark: string;
      member: string;
      dia: number;
      shape: string;
      cutM: number;
      qty: number;
      totLenM: number;
      weightKg: number;
    }> = [
      ...activeBbs.map((r) => {
        const totLenM = r.shapeLengthM * r.numBars;
        return {
          mark: r.barMark,
          member: r.member,
          dia: r.diameterMm,
          shape: r.shapeCode || '00',
          cutM: r.shapeLengthM,
          qty: r.numBars,
          totLenM,
          weightKg: totLenM * rebarUnitWeightKgPerM(r.diameterMm),
        };
      }),
      ...rcItems.flatMap((it, idx) => {
        if (coveredMemberIds.has(it.id)) return [];
        const det = computedRcDetails[idx];
        if (!det) return [];
        if (det.memberType === 'grade-beam' && (hasGlobalCgb || cgbSheets.has(it.sheetId))) {
          return [];
        }
        return det.lines.map((l) => ({
          mark: l.barMark,
          member: l.member,
          dia: l.diameterMm,
          shape: l.shapeCode || '00',
          cutM: l.shapeLengthM,
          qty: l.numBars,
          totLenM: l.totalLengthM,
          weightKg: l.totalWeightKg,
        }));
      }),
    ];

    if (rows.length > 0) {
      const tableX = options.includeRebarDetails && computedRcDetails.length > 0
        ? detailStartX
        : options.includePlanAndGrid
        ? planMaxX + 4.0 * uScale
        : 0;
      const tableTopY =
        options.includeRebarDetails && computedRcDetails.length > 0
          ? detailBottomY - 1.6 * uScale
          : planMaxY;

      const colWidths = [
        2.2 * uScale, // Mark
        6.5 * uScale, // Member
        1.6 * uScale, // Dia
        1.6 * uScale, // Shape
        2.2 * uScale, // Cut Len
        1.8 * uScale, // Qty
        2.4 * uScale, // Total Len
        2.6 * uScale, // Weight Kg
      ];
      const tableW = colWidths.reduce((a, b) => a + b, 0);
      const rowH = 0.72 * uScale;
      const headers = ['BAR MARK', 'MEMBER / ELEMENT', 'DIA', 'SHAPE', 'CUT (M)', 'QTY', 'TOT LEN (M)', 'WEIGHT (KG)'];

      dxf.addText(
        tableX,
        tableTopY + 0.35 * uScale,
        0.34 * uScale,
        'BAR BENDING SCHEDULE (d^2 / 162 kg/m)',
        'G-ANNO-TTLB',
        'left'
      );

      const totalRows = rows.length + 2; // Header + Data + Grand Total
      const tableH = totalRows * rowH;
      dxf.addRect(tableX, tableTopY - tableH, tableW, tableH, 'S-BBS-TABLE');

      // Vertical column dividers
      let accW = 0;
      for (let c = 0; c < colWidths.length - 1; c++) {
        accW += colWidths[c];
        dxf.addLine(tableX + accW, tableTopY, tableX + accW, tableTopY - tableH, 'S-BBS-TABLE');
      }

      // Header row
      dxf.addLine(tableX, tableTopY - rowH, tableX + tableW, tableTopY - rowH, 'S-BBS-TABLE');
      let cx = tableX;
      headers.forEach((h, i) => {
        dxf.addText(cx + 0.15 * uScale, tableTopY - rowH * 0.52, 0.17 * uScale, h, 'S-REBAR-TEXT', 'left');
        cx += colWidths[i];
      });

      let grandWeight = 0;
      rows.forEach((row, rIdx) => {
        grandWeight += row.weightKg;
        const ryTop = tableTopY - (rIdx + 1) * rowH;
        const ryMid = ryTop - rowH * 0.52;
        dxf.addLine(tableX, ryTop - rowH, tableX + tableW, ryTop - rowH, 'S-BBS-TABLE');

        const vals = [
          row.mark,
          row.member.slice(0, 28),
          `Φ${row.dia}`,
          `SC ${row.shape}`,
          row.cutM.toFixed(2),
          String(row.qty),
          row.totLenM.toFixed(1),
          row.weightKg.toFixed(1),
        ];
        let xCursor = tableX;
        vals.forEach((val, ci) => {
          dxf.addText(xCursor + 0.15 * uScale, ryMid, 0.16 * uScale, val, 'S-REBAR-TEXT', 'left');
          xCursor += colWidths[ci];
        });
      });

      // Grand Total Row
      const totMidY = tableTopY - tableH + rowH * 0.45;
      dxf.addText(
        tableX + 0.2 * uScale,
        totMidY,
        0.2 * uScale,
        `GRAND TOTAL REINFORCEMENT STEEL: ${grandWeight.toFixed(1)} kg (${(grandWeight / 1000).toFixed(3)} Metric Tonnes)`,
        'S-REBAR-TOP',
        'left'
      );
    }
  }

  // --------------------------------------------------------------------------
  // 4. OVERALL DRAWING TITLE BLOCK BORDER
  // --------------------------------------------------------------------------
  if (options.includeTitleBlock) {
    const b = dxf.getBounds();
    const pad = 2.0 * uScale;
    const bx = b.minX - pad;
    const by = Math.min(b.minY, planMinY) - pad - 1.6 * uScale;
    const bw = Math.max(18 * uScale, b.maxX - b.minX + pad * 2);
    const bh = Math.max(12 * uScale, b.maxY - by + pad);
    dxf.addRect(bx, by, bw, bh, 'G-ANNO-TTLB');
    dxf.addLine(bx, by + 1.3 * uScale, bx + bw, by + 1.3 * uScale, 'G-ANNO-TTLB');
    dxf.addText(
      bx + 0.5 * uScale,
      by + 0.65 * uScale,
      0.34 * uScale,
      `FEYSEL CAD  |  PROJECT: ${projectName}  |  UNITS: ${options.units === 'mm' ? 'MILLIMETERS (1:1)' : 'METERS (1:1)'}  |  ${new Date().toISOString().slice(0, 10)}`,
      'G-ANNO-TTLB',
      'left'
    );
  }

  // Force clean download
  const dxfContent = dxf.buildDxfString(options.units);
  const blob = new Blob([dxfContent], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (projectName || 'Feysel_CAD_Project').replace(/[^a-z0-9_-]/gi, '_');
  a.href = url;
  a.download = `${safeName}_CAD_${options.units}.dxf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  // Suppress unused import lint if computeItemMetrics is needed later
  void computeItemMetrics;
}
