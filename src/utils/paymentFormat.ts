import { RebarEntry } from '../types/takeoff';
import {
  BoqDimensionRow,
  BoqSummaryLine,
  computeRebarRows,
  EurocodeBoqCalculation,
  rebarUnitWeightKgPerM,
} from './geometry';

export interface PaymentSheetMeta {
  projectName: string;
  clientName: string;
  consultantName: string;
  contractorName: string;
  location: string;
  blockType: string;
  ipcNumber: string;
}

export const PAYMENT_META_STORAGE_KEY = 'feysel_cad_payment_meta_v1';

export const DEFAULT_PAYMENT_META: PaymentSheetMeta = {
  projectName: 'CONSTRUCTION PROJECT',
  clientName: '',
  consultantName: '',
  contractorName: '',
  location: '',
  blockType: '',
  ipcNumber: '1',
};

export function loadPaymentMeta(fallbackProjectName?: string): PaymentSheetMeta {
  try {
    const raw = window.localStorage.getItem(PAYMENT_META_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PAYMENT_META,
        projectName: fallbackProjectName || DEFAULT_PAYMENT_META.projectName,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PaymentSheetMeta>;
    return {
      projectName: parsed.projectName || fallbackProjectName || DEFAULT_PAYMENT_META.projectName,
      clientName: parsed.clientName || '',
      consultantName: parsed.consultantName || '',
      contractorName: parsed.contractorName || '',
      location: parsed.location || '',
      blockType: parsed.blockType || '',
      ipcNumber: parsed.ipcNumber || '1',
    };
  } catch {
    return {
      ...DEFAULT_PAYMENT_META,
      projectName: fallbackProjectName || DEFAULT_PAYMENT_META.projectName,
    };
  }
}

export function savePaymentMeta(meta: PaymentSheetMeta): void {
  try {
    window.localStorage.setItem(PAYMENT_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

// =========================================================================
// BOQ FORMAT (Khaki/Olive Ethiopian IPC BOQ Sheet)
// =========================================================================
export interface BoqFormattedSection {
  heading: string;
  items: BoqSummaryLine[];
  subtotalEtb: number;
}

function boqDivisionHeading(division: string): string {
  switch (division) {
    case 'Substructure / Superstructure Concrete':
      return 'A. CONCRETE WORK';
    case 'Formwork':
      return 'B. FORMWORK';
    case 'Reinforcement Steel':
      return 'C. REINFORCEMENT STEEL';
    case 'Masonry & Blockwork':
      return 'D. MASONRY & BLOCKWORK';
    case 'Truss & Roofing':
      return 'E. ROOF TRUSS & COVERING';
    case 'Finishing':
      return 'F. FINISHING WORK';
    case 'MEP & Openings':
      return 'G. OPENINGS & MEP';
    default:
      return division.toUpperCase();
  }
}

export function buildBoqSections(boq: EurocodeBoqCalculation): BoqFormattedSection[] {
  const map = new Map<string, BoqSummaryLine[]>();
  for (const line of boq.summaryLines) {
    const key = boqDivisionHeading(line.division);
    const list = map.get(key) || [];
    list.push(line);
    map.set(key, list);
  }

  return Array.from(map.entries()).map(([heading, items]) => ({
    heading,
    items,
    subtotalEtb: items.reduce((sum, l) => sum + l.totalAmountEtb, 0),
  }));
}

// =========================================================================
// TAKE-OFF SHEET FORMAT (Double-Column Ethiopian Payment Request Take-Off)
// =========================================================================
export interface TakeoffBlockEntry {
  no: number | null;
  lwhValues: string[];
  qty: number;
  unit: string;
  description: string;
  isTotal?: boolean;
  isHeading?: boolean;
}

export interface TakeoffSheetGroup {
  heading: string;
  unit: string;
  entries: TakeoffBlockEntry[];
  totalQty: number;
}

function parseLwhNumbers(dimensionText: string): string[] {
  if (!dimensionText) return [];
  const matches = dimensionText.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return [dimensionText];
  return matches.slice(0, 3);
}

export function buildTakeoffSheetGroups(boq: EurocodeBoqCalculation): TakeoffSheetGroup[] {
  const byDiv = new Map<string, BoqDimensionRow[]>();
  for (const row of boq.dimensionRows) {
    const key = row.division || 'General Work';
    const arr = byDiv.get(key) || [];
    arr.push(row);
    byDiv.set(key, arr);
  }

  const groups: TakeoffSheetGroup[] = [];
  for (const [division, rows] of byDiv.entries()) {
    const primaryUnit = rows[0]?.unit || 'm²';
    const entries: TakeoffBlockEntry[] = [];
    let totalQty = 0;

    for (const r of rows) {
      const lwhValues = parseLwhNumbers(r.dimensionText);
      const qty = Number(r.netQty.toFixed(2));
      totalQty += r.unit === primaryUnit ? r.netQty : 0;
      entries.push({
        no: r.timesing || 1,
        lwhValues: lwhValues.length > 0 ? lwhValues : [qty.toFixed(2)],
        qty,
        unit: r.unit.replace('²', '2').replace('³', '3'),
        description:
          r.wastePercent > 0
            ? `${r.description} (incl. ${r.wastePercent}% waste)`
            : r.description,
      });
    }

    groups.push({
      heading: boqDivisionHeading(division),
      unit: primaryUnit.replace('²', '2').replace('³', '3'),
      entries,
      totalQty: Number(totalQty.toFixed(2)),
    });
  }

  return groups;
}

/**
 * Flatten TakeoffSheetGroups into stacked spreadsheet lines matching the exact
 * Ethiopian Take-Off Sheet:
 *   Row 1: No | L |    |      |
 *   Row 2:    | W |    |      |
 *   Row 3:    | H |    |      |
 *   Result:   |   |QTY | Unit | Descriptions
 */
export interface TakeoffFlatRow {
  kind: 'heading' | 'measure' | 'result' | 'subtotal' | 'blank';
  no?: string;
  lwh?: string;
  qty?: string;
  unit?: string;
  description?: string;
}

export function flattenTakeoffGroupsToRows(groups: TakeoffSheetGroup[]): TakeoffFlatRow[] {
  const rows: TakeoffFlatRow[] = [];

  for (const group of groups) {
    rows.push({ kind: 'heading', description: group.heading });

    for (const entry of group.entries) {
      const vals = entry.lwhValues.length > 0 ? entry.lwhValues : [''];
      vals.forEach((v, idx) => {
        rows.push({
          kind: 'measure',
          no: idx === 0 && entry.no !== null ? String(entry.no) : '',
          lwh: v,
        });
      });
      rows.push({
        kind: 'result',
        qty: entry.qty.toFixed(2),
        unit: entry.unit,
        description: entry.description,
      });
    }

    if (group.entries.length > 1) {
      rows.push({
        kind: 'subtotal',
        qty: group.totalQty.toFixed(2),
        unit: group.unit,
        description: `Total ${group.heading.replace(/^[A-Z]\.\s*/, '')}`,
      });
    }
    rows.push({ kind: 'blank' });
  }

  return rows;
}

/** Split flat takeoff rows evenly into Left and Right side-by-side columns */
export function splitIntoDoubleTakeoffColumns(
  flatRows: TakeoffFlatRow[]
): { left: TakeoffFlatRow[]; right: TakeoffFlatRow[] } {
  if (flatRows.length <= 14) {
    return { left: flatRows, right: [] };
  }
  const mid = Math.ceil(flatRows.length / 2);
  // Avoid splitting right in the middle of a measure block
  let splitIdx = mid;
  while (splitIdx < flatRows.length && flatRows[splitIdx].kind === 'measure') {
    splitIdx += 1;
  }
  if (splitIdx < flatRows.length && flatRows[splitIdx].kind === 'result') {
    splitIdx += 1;
  }
  return {
    left: flatRows.slice(0, splitIdx),
    right: flatRows.slice(splitIdx),
  };
}

// =========================================================================
// REBAR SCHEDULE MATRIX FORMAT (Ethiopian BBS by Diameter)
// =========================================================================
export const REBAR_MATRIX_DIAMETERS = [6, 8, 10, 12, 14, 16, 20] as const;

export const REBAR_KG_PER_METER: Record<number, number> = {
  6: 0.222,
  8: 0.394,
  10: 0.616,
  12: 0.887,
  14: 1.208,
  16: 1.578,
  20: 2.465,
};

export interface RebarMatrixRow {
  id: string;
  description: string;
  barMark: string;
  diameterMm: number;
  spacingMm?: number;
  barsPerMember: number;
  memberCount: number;
  layers: number;
  cutLengthM: number;
  totalLengthM: number;
  lengthsByDia: Record<number, number>;
}

export interface RebarMatrixGroup {
  title: string;
  rows: RebarMatrixRow[];
}

export interface RebarMatrixSummary {
  groups: RebarMatrixGroup[];
  diameters: number[];
  totalLengthByDia: Record<number, number>;
  kgPerMeterByDia: Record<number, number>;
  weightKgByDia: Record<number, number>;
  grandTotalLengthM: number;
  grandTotalWeightKg: number;
}

function classifyRebarGroupTitle(member: string): string {
  const upper = member.toUpperCase();
  if (upper.includes('MAT')) return 'MAT SLAB & FOUNDATION';
  if (upper.includes('FOOT') || /^F\d+/.test(upper)) return 'PAD FOOTINGS';
  if (upper.includes('COL') || /^C\d+/.test(upper)) return 'COLUMNS';
  if (upper.includes('GRADE') || upper.includes('GB')) return 'GRADE BEAMS';
  if (upper.includes('TIE') || upper.includes('TTB')) return 'TOP TIE BEAMS';
  if (upper.includes('BEAM') || /^B\d+|^FB\d+|^IB\d+/.test(upper)) return 'BEAMS';
  if (upper.includes('SLAB') || /^S\d+/.test(upper)) return 'SLABS';
  if (upper.includes('STAIR')) return 'STAIRCASE';
  if (upper.includes('WALL') || upper.includes('SHEAR')) return 'SHEAR / RETAINING WALLS';
  return member.trim() || 'GENERAL REINFORCEMENT';
}

export function buildRebarMatrix(entries: RebarEntry[]): RebarMatrixSummary {
  const computed = computeRebarRows(entries);
  const extraDias = new Set<number>();
  computed.forEach((r) => {
    if (!REBAR_MATRIX_DIAMETERS.includes(r.diameterMm as (typeof REBAR_MATRIX_DIAMETERS)[number])) {
      extraDias.add(r.diameterMm);
    }
  });
  const diameters = [
    ...REBAR_MATRIX_DIAMETERS,
    ...Array.from(extraDias).sort((a, b) => a - b),
  ];

  const groupMap = new Map<string, RebarMatrixRow[]>();
  const totalLengthByDia: Record<number, number> = {};
  const kgPerMeterByDia: Record<number, number> = {};
  const weightKgByDia: Record<number, number> = {};

  diameters.forEach((d) => {
    totalLengthByDia[d] = 0;
    kgPerMeterByDia[d] = rebarUnitWeightKgPerM(d);
    weightKgByDia[d] = 0;
  });

  for (const row of computed) {
    const groupTitle = classifyRebarGroupTitle(row.member);
    const list = groupMap.get(groupTitle) || [];

    const memberCount = row.memberCount ?? 1;
    const barsPerMember = row.barsPerMember ?? row.numBars;
    const computedLayers =
      memberCount * barsPerMember > 0
        ? Math.max(1, Math.round(row.numBars / (memberCount * barsPerMember)))
        : 1;
    const totalLengthM = row.totalLengthM;
    const lengthsByDia: Record<number, number> = {};
    lengthsByDia[row.diameterMm] = totalLengthM;

    totalLengthByDia[row.diameterMm] = (totalLengthByDia[row.diameterMm] || 0) + totalLengthM;

    list.push({
      id: row.id,
      description: row.notes ? `${row.member} (${row.notes})` : row.member,
      barMark: row.barMark,
      diameterMm: row.diameterMm,
      spacingMm: row.spacingMm,
      barsPerMember,
      memberCount,
      layers: computedLayers,
      cutLengthM: row.shapeLengthM,
      totalLengthM,
      lengthsByDia,
    });
    groupMap.set(groupTitle, list);
  }

  let grandTotalLengthM = 0;
  let grandTotalWeightKg = 0;
  diameters.forEach((d) => {
    const len = totalLengthByDia[d] || 0;
    const wt = len * kgPerMeterByDia[d];
    weightKgByDia[d] = wt;
    grandTotalLengthM += len;
    grandTotalWeightKg += wt;
  });

  return {
    groups: Array.from(groupMap.entries()).map(([title, rows]) => ({ title, rows })),
    diameters,
    totalLengthByDia,
    kgPerMeterByDia,
    weightKgByDia,
    grandTotalLengthM,
    grandTotalWeightKg,
  };
}

export function formatPrintableWorkbookHtml(params: {
  meta: PaymentSheetMeta;
  boq: EurocodeBoqCalculation;
  rebarEntries: RebarEntry[];
  activeTab: 'boq' | 'takeoff' | 'bbs';
}): string {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const { meta, boq, rebarEntries, activeTab } = params;
  const boqSections = buildBoqSections(boq);
  const takeoffGroups = buildTakeoffSheetGroups(boq);
  const { left, right } = splitIntoDoubleTakeoffColumns(flattenTakeoffGroupsToRows(takeoffGroups));
  const matrix = buildRebarMatrix(rebarEntries);

  const headerBlock = `
    <div class="proj-head">
      <div>
        <div><strong>PROJECT:-</strong> ${esc(meta.projectName)}</div>
        <div><strong>CLIENT:-</strong> ${esc(meta.clientName || '—')}</div>
        <div><strong>CONSULTANT:-</strong> ${esc(meta.consultantName || '—')}</div>
        <div><strong>CONTRACTOR:-</strong> ${esc(meta.contractorName || '—')}</div>
      </div>
      <div>
        <div><strong>Block type:-</strong> ${esc(meta.blockType || '—')}</div>
        <div><strong>IPC:-</strong> ${esc(meta.ipcNumber || '1')}</div>
        <div><strong>Location:-</strong> ${esc(meta.location || '—')}</div>
      </div>
    </div>`;

  const boqHtml = `
    <section>
      ${headerBlock}
      <div class="banner">PAYMENT ${esc(meta.ipcNumber || '1')} — SUMMARY OF WORK</div>
      <table>
        <thead>
          <tr class="boq-head">
            <th style="width:70px;">Item no</th>
            <th>Description</th>
            <th style="width:60px;">Unit</th>
            <th style="width:85px;">QTY</th>
            <th style="width:105px;">Rate</th>
            <th style="width:120px;">Amount</th>
            <th style="width:90px;">Previous</th>
          </tr>
        </thead>
        <tbody>
          ${boqSections
            .map(
              (sec) => `
              <tr><td></td><td class="sec-title">${esc(sec.heading)}</td><td></td><td></td><td></td><td></td><td></td></tr>
              ${sec.items
                .map(
                  (it) => `
                  <tr>
                    <td class="c">${esc(it.itemNo)}</td>
                    <td>${esc(it.description)}</td>
                    <td class="c">${esc(it.unit)}</td>
                    <td class="r">${it.quantity.toFixed(2)}</td>
                    <td class="r">${it.unitRateEtb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td class="r"><strong>${it.totalAmountEtb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
                    <td class="r">0.00</td>
                  </tr>`
                )
                .join('')}`
            )
            .join('')}
          <tr class="gray-total">
            <td></td>
            <td><strong>GRAND TOTAL (ETB)</strong></td>
            <td></td><td></td><td></td>
            <td class="r"><strong>${boq.grandTotalEtb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
            <td class="r">0.00</td>
          </tr>
        </tbody>
      </table>
    </section>`;

  const rowCount = Math.max(left.length, right.length, 1);
  const takeoffRowsHtml = Array.from({ length: rowCount }, (_, i) => {
    const l = left[i];
    const r = right[i];
    const cellSet = (row?: TakeoffFlatRow) => {
      if (!row || row.kind === 'blank') return `<td></td><td></td><td></td><td></td><td></td>`;
      if (row.kind === 'heading') {
        return `<td></td><td></td><td></td><td></td><td class="sec-title">${esc(row.description || '')}</td>`;
      }
      if (row.kind === 'subtotal') {
        return `<td class="sub"></td><td class="sub"></td><td class="sub r"><strong>${esc(row.qty || '')}</strong></td><td class="sub c">${esc(row.unit || '')}</td><td class="sub"><strong>${esc(row.description || '')}</strong></td>`;
      }
      return `<td class="c">${esc(row.no || '')}</td><td class="r">${esc(row.lwh || '')}</td><td class="r"><strong>${esc(row.qty || '')}</strong></td><td class="c">${esc(row.unit || '')}</td><td>${esc(row.description || '')}</td>`;
    };
    return `<tr>${cellSet(l)}${cellSet(r)}</tr>`;
  }).join('');

  const takeoffHtml = `
    <section>
      ${headerBlock}
      <div class="sheet-title">PAYMENT REQUEST TAKE-OFF SHEET</div>
      <table>
        <thead>
          <tr class="gray-head">
            <th style="width:40px;">No</th><th style="width:65px;">LWH</th><th style="width:72px;">QTY</th><th style="width:44px;">Unit</th><th>Descriptions</th>
            <th style="width:40px;">No</th><th style="width:65px;">LWH</th><th style="width:72px;">QTY</th><th style="width:44px;">Unit</th><th>Descriptions</th>
          </tr>
        </thead>
        <tbody>${takeoffRowsHtml}</tbody>
      </table>
    </section>`;

  const bbsHtml = `
    <section>
      ${headerBlock}
      <div class="sheet-title">REBAR SCHEDULE (BAR BENDING SCHEDULE)</div>
      <table>
        <thead>
          <tr class="gray-head">
            <th>Description</th>
            <th style="width:44px;">Mark</th>
            <th style="width:36px;">Ø</th>
            <th style="width:44px;">Bars</th>
            <th style="width:38px;">Mbr</th>
            <th style="width:42px;">Layer</th>
            <th style="width:52px;">L (m)</th>
            ${matrix.diameters
              .map(
                (d) =>
                  `<th style="width:60px;" class="${d === 14 ? 'yellow-col' : ''}">Ø${d}</th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${matrix.groups
            .map(
              (g) => `
              <tr>
                <td colspan="3" class="rose-head"><strong>${esc(g.title)}</strong></td>
                <td colspan="${4 + matrix.diameters.length}"></td>
              </tr>
              ${g.rows
                .map(
                  (row) => `
                  <tr>
                    <td>${esc(row.description)}</td>
                    <td class="c">${esc(row.barMark)}</td>
                    <td class="c">${row.diameterMm}</td>
                    <td class="c">${row.barsPerMember}</td>
                    <td class="c">${row.memberCount}</td>
                    <td class="c">${row.layers}</td>
                    <td class="r">${row.cutLengthM.toFixed(2)}</td>
                    ${matrix.diameters
                      .map((d) => {
                        const v = row.lengthsByDia[d];
                        return `<td class="r ${d === 14 ? 'yellow-col' : ''}">${v ? v.toFixed(2) : ''}</td>`;
                      })
                      .join('')}
                  </tr>`
                )
                .join('')}`
            )
            .join('')}
          <tr class="gray-total">
            <td colspan="3" rowspan="3" style="background:#BFBFBF;"></td>
            <td colspan="4" class="c"><strong>Total Length</strong></td>
            ${matrix.diameters.map((d) => `<td class="r ${d === 14 ? 'yellow-col' : ''}"><strong>${(matrix.totalLengthByDia[d] || 0).toFixed(2)}</strong></td>`).join('')}
          </tr>
          <tr class="gray-total">
            <td colspan="4" class="c"><strong>Kg. Per Meter</strong></td>
            ${matrix.diameters.map((d) => `<td class="r ${d === 14 ? 'yellow-col' : ''}"><em>${matrix.kgPerMeterByDia[d].toFixed(3)}</em></td>`).join('')}
          </tr>
          <tr class="gray-total">
            <td colspan="4" class="c"><strong>Weight in Kg.</strong></td>
            ${matrix.diameters.map((d) => `<td class="r ${d === 14 ? 'yellow-col' : ''}"><strong>${(matrix.weightKgByDia[d] || 0).toFixed(1)}</strong></td>`).join('')}
          </tr>
        </tbody>
      </table>
      <div class="sig-row">
        <div>Contractor ____________<br/>Sign _________________<br/>Date _________________</div>
        <div>Consultant ____________<br/>Sign _________________<br/>Date _________________</div>
        <div>Client ________________<br/>Sign _________________<br/>Date _________________</div>
      </div>
    </section>`;

  const body = activeTab === 'boq' ? boqHtml : activeTab === 'takeoff' ? takeoffHtml : bbsHtml;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(meta.projectName)} — ${activeTab.toUpperCase()}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #000; margin: 18px; }
    .proj-head { display: flex; justify-content: space-between; margin-bottom: 10px; line-height: 1.5; font-size: 10.5px; }
    .banner { background: #BFBFBF; font-weight: 700; padding: 5px 10px; text-align: center; border: 1px solid #333; border-bottom: none; letter-spacing: 0.04em; }
    .sheet-title { text-align: center; font-weight: 700; font-size: 12px; margin: 4px 0 6px; letter-spacing: 0.02em; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #333; padding: 3px 5px; vertical-align: middle; word-wrap: break-word; }
    .boq-head th { background: #C2B58A; font-weight: 700; text-align: center; }
    .gray-head th { background: #BFBFBF; font-weight: 700; text-align: center; }
    .gray-total td { background: #BFBFBF; }
    .rose-head { background: #D99694; text-align: center; font-size: 10.5px; }
    .yellow-col { background: #FFFFCC; }
    .sec-title { font-weight: 700; text-decoration: underline; text-align: center; }
    .sub { background: #BFBFBF; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .sig-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 26px; font-weight: 700; font-size: 10.5px; line-height: 1.9; text-align: center; }
    @media print { @page { size: landscape; margin: 10mm; } body { margin: 0; } }
  </style>
</head>
<body>${body}</body>
</html>`;
}
