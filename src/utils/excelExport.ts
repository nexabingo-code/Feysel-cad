import * as XLSX from 'xlsx';
import {
  BoqRateConfig,
  PlanSheet,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeEurocodeBoq } from './geometry';
import {
  buildBoqSections,
  buildRebarMatrix,
  buildTakeoffSheetGroups,
  DEFAULT_PAYMENT_META,
  flattenTakeoffGroupsToRows,
  PaymentSheetMeta,
  splitIntoDoubleTakeoffColumns,
} from './paymentFormat';

export function exportTakeoffToExcel(
  projectName: string,
  sheets: PlanSheet[],
  classifications: TakeoffClassification[],
  items: TakeoffItem[],
  rebarEntries: RebarEntry[],
  rates: BoqRateConfig,
  paymentMeta?: PaymentSheetMeta
): void {
  const wb = XLSX.utils.book_new();
  const boq = computeEurocodeBoq(sheets, classifications, items, rebarEntries, rates);
  const meta: PaymentSheetMeta = {
    ...DEFAULT_PAYMENT_META,
    ...(paymentMeta || {}),
    projectName: paymentMeta?.projectName || projectName || 'CONSTRUCTION PROJECT',
  };

  // =========================================================================
  // TAB 1: BOQ (Ethiopian Payment Request BOQ Format)
  // Columns: Item no | Description | Unit | QTY | Rate | Amount | Previous
  // =========================================================================
  const boqSections = buildBoqSections(boq);
  const wsBoqRows: Array<Array<string | number | { t: 'n'; f: string }>> = [
    [`Project:- ${meta.projectName}`, '', '', '', `BLOCK TYPE :- ${meta.blockType || ''}`, '', ''],
    [`Client :- ${meta.clientName || ''}`, '', '', '', 'SUMMARY OF WORK', '', ''],
    [`Contractor:- ${meta.contractorName || ''}`, '', '', '', '', '', ''],
    [`Consultant :- ${meta.consultantName || ''}`, '', '', '', '', '', ''],
    [`Location:- ${meta.location || ''}`, '', '', '', '', '', ''],
    ['', '', '', '', '', `PAYMENT ${meta.ipcNumber || '1'}`, ''],
    ['Item no', 'Description', 'Unit', 'QTY', 'Rate', 'Amount', 'Previous'],
  ];

  const firstBoqRow = 8; // 1-indexed Excel row
  let curRow = firstBoqRow;
  const amountCellRefs: string[] = [];

  if (boqSections.length === 0) {
    wsBoqRows.push(['1.1', 'No BOQ quantities computed yet', 'm²', 0, 0, { t: 'n', f: `D${curRow}*E${curRow}` }, 0]);
    amountCellRefs.push(`F${curRow}`);
    curRow += 1;
  } else {
    for (const sec of boqSections) {
      wsBoqRows.push(['', sec.heading, '', '', '', '', '']);
      curRow += 1;
      for (const item of sec.items) {
        wsBoqRows.push([
          item.itemNo,
          item.description,
          item.unit,
          Number(item.quantity.toFixed(2)),
          Number(item.unitRateEtb.toFixed(2)),
          { t: 'n', f: `D${curRow}*E${curRow}` },
          0,
        ]);
        amountCellRefs.push(`F${curRow}`);
        curRow += 1;
      }
    }
  }

  wsBoqRows.push([
    '',
    'GRAND TOTAL (ETB)',
    '',
    '',
    '',
    amountCellRefs.length > 0 ? { t: 'n', f: `SUM(${amountCellRefs.join(',')})` } : 0,
    0,
  ]);

  const wsBoq = XLSX.utils.aoa_to_sheet(wsBoqRows);
  wsBoq['!cols'] = [
    { wch: 11 },
    { wch: 58 },
    { wch: 9 },
    { wch: 13 },
    { wch: 16 },
    { wch: 18 },
    { wch: 13 },
  ];
  wsBoq['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    { s: { r: 1, c: 4 }, e: { r: 1, c: 6 } },
    { s: { r: 5, c: 5 }, e: { r: 5, c: 6 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsBoq, 'BOQ');

  // =========================================================================
  // TAB 2: TAKE OFF (Double-Column Ethiopian Payment Request Take-Off Sheet)
  // Left & Right halves: No | LWH | QTY | Unit | Descriptions
  // =========================================================================
  const takeoffGroups = buildTakeoffSheetGroups(boq);
  const { left, right } = splitIntoDoubleTakeoffColumns(flattenTakeoffGroupsToRows(takeoffGroups));
  const wsTakeoffRows: Array<Array<string | number>> = [
    [`PROJECT:- ${meta.projectName}`, '', '', '', '', `Block type:- ${meta.blockType || ''}`, '', '', '', ''],
    [`CLIENT:- ${meta.clientName || ''}`, '', '', '', '', `IPC:- ${meta.ipcNumber || '1'}`, '', '', '', ''],
    [`CONSULTANT:- ${meta.consultantName || ''}`, '', '', '', '', `Location:- ${meta.location || ''}`, '', '', '', ''],
    [`CONTRACTOR:- ${meta.contractorName || ''}`, '', '', '', '', '', '', '', '', ''],
    ['', '', '', 'PAYMENT REQUEST TAKE-OFF SHEET', '', '', '', '', '', ''],
    ['No', 'LWH', 'QTY', 'Unit', 'Descriptions', 'No', 'LWH', 'QTY', 'Unit', 'Descriptions'],
  ];

  const rowCount = Math.max(left.length, right.length, 1);
  if (takeoffGroups.length === 0) {
    wsTakeoffRows.push(['', '', '', '', 'No calibrated measurements recorded yet', '', '', '', '', '']);
  } else {
    for (let i = 0; i < rowCount; i++) {
      const l = left[i];
      const r = right[i];
      const toCols = (entry?: typeof l): Array<string | number> => {
        if (!entry || entry.kind === 'blank') return ['', '', '', '', ''];
        if (entry.kind === 'heading') return ['', '', '', '', entry.description || ''];
        if (entry.kind === 'subtotal') {
          return ['', '', Number(entry.qty || 0), entry.unit || '', entry.description || ''];
        }
        return [
          entry.no ? Number(entry.no) : '',
          entry.lwh ? Number(entry.lwh) || entry.lwh : '',
          entry.qty ? Number(entry.qty) : '',
          entry.unit || '',
          entry.description || '',
        ];
      };
      wsTakeoffRows.push([...toCols(l), ...toCols(r)]);
    }
  }

  const wsTakeoff = XLSX.utils.aoa_to_sheet(wsTakeoffRows);
  wsTakeoff['!cols'] = [
    { wch: 7 },
    { wch: 11 },
    { wch: 12 },
    { wch: 7 },
    { wch: 36 },
    { wch: 7 },
    { wch: 11 },
    { wch: 12 },
    { wch: 7 },
    { wch: 36 },
  ];
  wsTakeoff['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 4 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 4 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 9 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsTakeoff, 'TAKE OFF');

  // =========================================================================
  // TAB 3: REBAR SCHEDULE (Diameter Matrix + 3-Row Summary + Signature Block)
  // =========================================================================
  const matrix = buildRebarMatrix(rebarEntries);
  const diaHeaders = matrix.diameters.map((d) => `Ø${d}`);
  const wsBbsRows: Array<Array<string | number | { t: 'n'; f: string }>> = [
    [`PROJECT:- ${meta.projectName}`, '', '', '', '', `Block type:- ${meta.blockType || ''}`],
    [`CLIENT:- ${meta.clientName || ''}`, '', '', '', '', `IPC:- ${meta.ipcNumber || '1'}`],
    [],
    ['Description', 'Mark', 'Dia (mm)', 'Spacing', 'No. of Bars', 'No. of Members', 'Layers', 'Cut Length (m)', ...diaHeaders],
  ];

  const bbsDataStart = 5; // 1-indexed Excel row
  let bbsCurRow = bbsDataStart;

  if (matrix.groups.length === 0) {
    wsBbsRows.push(['No rebar schedule entries yet', '', 0, '', 0, 0, 0, 0, ...matrix.diameters.map(() => 0)]);
    bbsCurRow += 1;
  } else {
    for (const group of matrix.groups) {
      wsBbsRows.push([group.title]);
      bbsCurRow += 1;
      for (const row of group.rows) {
        const diaCells: Array<string | number | { t: 'n'; f: string }> = matrix.diameters.map((d) =>
          row.diameterMm === d ? { t: 'n', f: `E${bbsCurRow}*F${bbsCurRow}*G${bbsCurRow}*H${bbsCurRow}` } : ''
        );
        wsBbsRows.push([
          row.description,
          row.barMark,
          row.diameterMm,
          row.spacingMm ?? '',
          row.barsPerMember,
          row.memberCount,
          row.layers,
          Number(row.cutLengthM.toFixed(3)),
          ...diaCells,
        ]);
        bbsCurRow += 1;
      }
    }
  }

  const bbsDataEnd = Math.max(bbsDataStart, bbsCurRow - 1);
  const totalLenRow = bbsCurRow;
  const kgPerMRow = bbsCurRow + 1;

  const colLetter = (idx: number): string => {
    let n = idx;
    let s = '';
    while (n >= 0) {
      s = String.fromCharCode((n % 26) + 65) + s;
      n = Math.floor(n / 26) - 1;
    }
    return s;
  };

  wsBbsRows.push([
    '',
    '',
    '',
    '',
    'Total Length',
    '',
    '',
    '',
    ...matrix.diameters.map((_, i) => {
      const col = colLetter(8 + i);
      return { t: 'n' as const, f: `SUM(${col}${bbsDataStart}:${col}${bbsDataEnd})` };
    }),
  ]);
  wsBbsRows.push([
    '',
    '',
    '',
    '',
    'Kg. Per Meter',
    '',
    '',
    '',
    ...matrix.diameters.map((d) => matrix.kgPerMeterByDia[d]),
  ]);
  wsBbsRows.push([
    '',
    '',
    '',
    '',
    'Weight in Kg.',
    '',
    '',
    '',
    ...matrix.diameters.map((_, i) => {
      const col = colLetter(8 + i);
      return { t: 'n' as const, f: `${col}${totalLenRow}*${col}${kgPerMRow}` };
    }),
  ]);

  wsBbsRows.push([]);
  wsBbsRows.push(['Contractor ____________', '', '', '', 'Consultant ____________', '', '', '', 'Client ____________']);
  wsBbsRows.push(['Sign _________________', '', '', '', 'Sign _________________', '', '', '', 'Sign _________________']);
  wsBbsRows.push(['Date _________________', '', '', '', 'Date _________________', '', '', '', 'Date _________________']);

  const wsBbs = XLSX.utils.aoa_to_sheet(wsBbsRows);
  wsBbs['!cols'] = [
    { wch: 34 },
    { wch: 8 },
    { wch: 9 },
    { wch: 9 },
    { wch: 11 },
    { wch: 12 },
    { wch: 8 },
    { wch: 14 },
    ...matrix.diameters.map(() => ({ wch: 12 })),
  ];
  XLSX.utils.book_append_sheet(wb, wsBbs, 'REBAR SCHEDULE');

  const safeFile = meta.projectName.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40) || 'Project';
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeFile}_IPC${meta.ipcNumber || '1'}_${dateStr}.xlsx`);
}
