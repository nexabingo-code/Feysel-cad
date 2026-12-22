import React, { useEffect, useMemo, useState } from 'react';
import { Download, PencilLine, Printer, X } from 'lucide-react';
import { RebarEntry } from '../types/takeoff';
import { EurocodeBoqCalculation } from '../utils/geometry';
import {
  buildBoqSections,
  buildRebarMatrix,
  buildTakeoffSheetGroups,
  flattenTakeoffGroupsToRows,
  formatPrintableWorkbookHtml,
  PaymentSheetMeta,
  splitIntoDoubleTakeoffColumns,
  TakeoffFlatRow,
} from '../utils/paymentFormat';

export type PaymentSheetTab = 'boq' | 'takeoff' | 'bbs';

interface PaymentWorkbookViewProps {
  meta: PaymentSheetMeta;
  onChangeMeta?: (next: PaymentSheetMeta) => void;
  boq: EurocodeBoqCalculation;
  rebarEntries: RebarEntry[];
  activeTab: PaymentSheetTab;
  onChangeTab?: (tab: PaymentSheetTab) => void;
  onExportExcel?: () => void;
  onClose?: () => void;
  compactEmbedded?: boolean;
}

const SignatureBlock: React.FC = () => (
  <div className="grid grid-cols-3 gap-6 mt-8 pt-4 text-center text-[11px] font-bold text-neutral-900">
    <div className="space-y-1.5">
      <div>Contractor _______________</div>
      <div>Sign ____________________</div>
      <div>Date ____________________</div>
    </div>
    <div className="space-y-1.5">
      <div>Consultant _______________</div>
      <div>Sign ____________________</div>
      <div>Date ____________________</div>
    </div>
    <div className="space-y-1.5">
      <div>Client ___________________</div>
      <div>Sign ____________________</div>
      <div>Date ____________________</div>
    </div>
  </div>
);

export const PaymentRebarMatrixSheet: React.FC<{
  meta: PaymentSheetMeta;
  rebarEntries: RebarEntry[];
  showProjectHeader?: boolean;
}> = ({ meta, rebarEntries, showProjectHeader = true }) => {
  const matrix = useMemo(() => buildRebarMatrix(rebarEntries), [rebarEntries]);

  return (
    <div className="bg-white text-black p-4 min-w-[820px] font-sans">
      {showProjectHeader && (
        <div className="flex justify-between gap-6 mb-3 text-[11px] leading-relaxed">
          <div className="space-y-0.5">
            <div>
              <strong>PROJECT:-</strong> {meta.projectName || '—'}
            </div>
            <div>
              <strong>CLIENT:-</strong> {meta.clientName || '—'}
            </div>
            <div>
              <strong>CONSULTANT:-</strong> {meta.consultantName || '—'}
            </div>
            <div>
              <strong>CONTRACTOR:-</strong> {meta.contractorName || '—'}
            </div>
          </div>
          <div className="space-y-0.5 text-right sm:text-left">
            <div>
              <strong>Block type:-</strong> {meta.blockType || '—'}
            </div>
            <div>
              <strong>IPC:-</strong> {meta.ipcNumber || '1'}
            </div>
            <div>
              <strong>Location:-</strong> {meta.location || '—'}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px] border border-neutral-800">
          <thead>
            <tr className="bg-[#BFBFBF] text-neutral-900 font-bold text-center">
              <th className="border border-neutral-800 px-2 py-1.5 text-left min-w-[200px]">
                Description / Member
              </th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-12">Mark</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-10">Ø</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-12">Spc</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-11">Bars</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-10">Mbr</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-11">Layer</th>
              <th className="border border-neutral-800 px-1.5 py-1.5 w-14">L (m)</th>
              {matrix.diameters.map((d) => (
                <th
                  key={d}
                  className={`border border-neutral-800 px-1.5 py-1.5 w-16 font-mono-tabular ${
                    d === 14 ? 'bg-[#FFFFCC]' : ''
                  }`}
                >
                  Ø{d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.groups.length === 0 ? (
              <tr>
                <td
                  colSpan={8 + matrix.diameters.length}
                  className="border border-neutral-800 px-4 py-8 text-center text-neutral-500"
                >
                  No rebar schedule entries yet. Add bar rows or auto-detail RC members to populate this schedule.
                </td>
              </tr>
            ) : (
              matrix.groups.map((group) => (
                <React.Fragment key={group.title}>
                  <tr>
                    <td
                      colSpan={3}
                      className="border border-neutral-800 bg-[#D99694] px-2 py-1 text-center font-bold text-neutral-900 text-[11px]"
                    >
                      {group.title}
                    </td>
                    <td
                      colSpan={5 + matrix.diameters.length}
                      className="border border-neutral-800 bg-white"
                    />
                  </tr>
                  {group.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50">
                      <td className="border border-neutral-700 px-2 py-1 text-neutral-900">
                        {row.description}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular">
                        {row.barMark}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular">
                        {row.diameterMm}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular text-neutral-600">
                        {row.spacingMm ? row.spacingMm : ''}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular">
                        {row.barsPerMember}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular">
                        {row.memberCount}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-center font-mono-tabular">
                        {row.layers}
                      </td>
                      <td className="border border-neutral-700 px-1.5 py-1 text-right font-mono-tabular">
                        {row.cutLengthM.toFixed(2)}
                      </td>
                      {matrix.diameters.map((d) => {
                        const val = row.lengthsByDia[d];
                        return (
                          <td
                            key={d}
                            className={`border border-neutral-700 px-1.5 py-1 text-right font-mono-tabular ${
                              d === 14 ? 'bg-[#FFFFCC]' : ''
                            }`}
                          >
                            {val ? val.toFixed(2) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))
            )}

            {/* 3-Row Gray Summary Footer matching WPS/Excel screenshot */}
            <tr className="bg-[#BFBFBF] font-bold text-neutral-900">
              <td colSpan={4} rowSpan={3} className="border border-neutral-900 bg-[#BFBFBF]" />
              <td colSpan={4} className="border border-neutral-900 px-2 py-1 text-center">
                Total Length
              </td>
              {matrix.diameters.map((d) => (
                <td
                  key={d}
                  className={`border border-neutral-900 px-1.5 py-1 text-right font-mono-tabular ${
                    d === 14 ? 'bg-[#FFFFCC]' : ''
                  }`}
                >
                  {(matrix.totalLengthByDia[d] || 0).toFixed(2)}
                </td>
              ))}
            </tr>
            <tr className="bg-[#BFBFBF] text-neutral-900">
              <td colSpan={4} className="border border-neutral-900 px-2 py-1 text-center font-bold">
                Kg. Per Meter
              </td>
              {matrix.diameters.map((d) => (
                <td
                  key={d}
                  className={`border border-neutral-900 px-1.5 py-1 text-right font-mono-tabular italic ${
                    d === 14 ? 'bg-[#FFFFCC]' : ''
                  }`}
                >
                  {matrix.kgPerMeterByDia[d].toFixed(3)}
                </td>
              ))}
            </tr>
            <tr className="bg-[#BFBFBF] font-bold text-neutral-900">
              <td colSpan={4} className="border border-neutral-900 px-2 py-1 text-center">
                Weight in Kg.
              </td>
              {matrix.diameters.map((d) => (
                <td
                  key={d}
                  className={`border border-neutral-900 px-1.5 py-1 text-right font-mono-tabular ${
                    d === 14 ? 'bg-[#FFFFCC]' : ''
                  }`}
                >
                  {(matrix.weightKgByDia[d] || 0).toFixed(1)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <SignatureBlock />
    </div>
  );
};

export const PaymentWorkbookView: React.FC<PaymentWorkbookViewProps> = ({
  meta,
  onChangeMeta,
  boq,
  rebarEntries,
  activeTab,
  onChangeTab,
  onExportExcel,
  onClose,
}) => {
  const [editingMeta, setEditingMeta] = useState(false);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const boqSections = useMemo(() => buildBoqSections(boq), [boq]);
  const takeoffGroups = useMemo(() => buildTakeoffSheetGroups(boq), [boq]);
  const { left, right } = useMemo(
    () => splitIntoDoubleTakeoffColumns(flattenTakeoffGroupsToRows(takeoffGroups)),
    [takeoffGroups]
  );

  const handleDownloadPrintable = () => {
    const html = formatPrintableWorkbookHtml({ meta, boq, rebarEntries, activeTab });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (meta.projectName || 'Project').replace(/[^a-z0-9_-]/gi, '_');
    a.href = url;
    a.download = `${safeName}_${activeTab.toUpperCase()}_IPC${meta.ipcNumber || '1'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderTakeoffCells = (row?: TakeoffFlatRow) => {
    if (!row || row.kind === 'blank') {
      return (
        <>
          <td className="border border-neutral-700 h-5" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
        </>
      );
    }
    if (row.kind === 'heading') {
      return (
        <>
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700" />
          <td className="border border-neutral-700 px-2 py-1 font-bold underline text-center text-neutral-900">
            {row.description}
          </td>
        </>
      );
    }
    if (row.kind === 'subtotal') {
      return (
        <>
          <td className="border border-neutral-700 bg-[#BFBFBF]" />
          <td className="border border-neutral-700 bg-[#BFBFBF]" />
          <td className="border border-neutral-700 bg-[#BFBFBF] px-1.5 py-1 text-right font-mono-tabular font-bold">
            {row.qty}
          </td>
          <td className="border border-neutral-700 bg-[#BFBFBF] px-1 py-1 text-center">
            {row.unit}
          </td>
          <td className="border border-neutral-700 bg-[#BFBFBF] px-2 py-1 font-bold">
            {row.description}
          </td>
        </>
      );
    }
    return (
      <>
        <td className="border border-neutral-700 px-1 py-0.5 text-center font-mono-tabular font-bold">
          {row.no || ''}
        </td>
        <td className="border border-neutral-700 px-1.5 py-0.5 text-right font-mono-tabular">
          {row.lwh || ''}
        </td>
        <td className="border border-neutral-700 px-1.5 py-0.5 text-right font-mono-tabular font-semibold">
          {row.qty || ''}
        </td>
        <td className="border border-neutral-700 px-1 py-0.5 text-center">
          {row.unit || ''}
        </td>
        <td className="border border-neutral-700 px-2 py-0.5">
          {row.description || ''}
        </td>
      </>
    );
  };

  const takeoffRowCount = Math.max(left.length, right.length, 8);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
      <div className="w-full max-w-[1260px] h-[92vh] bg-[#1C2026] border border-[#323842] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top WPS / Excel Sheet Tab Strip */}
        <div className="px-4 py-2 bg-[#181B20] border-b border-[#2D333C] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'boq', label: 'BOQ' },
                { id: 'takeoff', label: 'TAKE OFF' },
                { id: 'bbs', label: 'REBAR SCHEDULE' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTab?.(t.id)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-white text-emerald-700 border-emerald-600'
                    : 'text-slate-300 hover:text-white border-transparent hover:bg-[#262B33]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {onChangeMeta && (
              <button
                type="button"
                onClick={() => setEditingMeta((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-colors ${
                  editingMeta
                    ? 'bg-[#2563EB] text-white border-[#3B82F6]'
                    : 'bg-[#252A32] text-slate-200 border-[#38404C] hover:bg-[#2F3640]'
                }`}
              >
                <PencilLine className="w-3.5 h-3.5" />
                <span>Header Info</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPrintable}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#252A32] hover:bg-[#2F3640] text-slate-200 border border-[#38404C] rounded flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Sheet</span>
            </button>
            {onExportExcel && (
              <button
                type="button"
                onClick={onExportExcel}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workbook view"
                className="p-1.5 text-slate-400 hover:text-white hover:bg-[#2A3038] rounded ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Editable Project / Client / Consultant / Contractor / IPC Strip */}
        {editingMeta && onChangeMeta && (
          <div className="px-4 py-3 bg-[#14171C] border-b border-[#2D333C] grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs text-slate-200 shrink-0">
            {(
              [
                ['projectName', 'Project'],
                ['clientName', 'Client'],
                ['consultantName', 'Consultant'],
                ['contractorName', 'Contractor'],
                ['location', 'Location'],
                ['blockType', 'Block Type'],
                ['ipcNumber', 'IPC #'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-0.5">
                <span className="text-[10px] text-slate-400 block">{label}</span>
                <input
                  type="text"
                  value={meta[key]}
                  onChange={(e) => onChangeMeta({ ...meta, [key]: e.target.value })}
                  className="w-full px-2 py-1 text-[11px] bg-[#1C2026] border border-[#363E4A] rounded text-white outline-none focus:border-[#3B82F6]"
                />
              </label>
            ))}
          </div>
        )}

        {/* Crisp White Spreadsheet Canvas */}
        <div className="flex-1 min-h-0 overflow-auto bg-[#2B3038] p-4">
          <div className="bg-white shadow-xl mx-auto max-w-[1180px] border border-neutral-400 overflow-x-auto">
            {activeTab === 'boq' && (
              <div className="p-5 text-black min-w-[780px] font-sans">
                <div className="grid grid-cols-2 gap-6 mb-3 text-[11px] leading-relaxed font-semibold">
                  <div className="space-y-0.5">
                    <div>Project:- {meta.projectName || '—'}</div>
                    <div>Client :- {meta.clientName || '—'}</div>
                    <div>Contractor:- {meta.contractorName || '—'}</div>
                    <div>Consultant :- {meta.consultantName || '—'}</div>
                    <div>Location:- {meta.location || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <div>BLOCK TYPE :- {meta.blockType || '—'}</div>
                    <div>SUMMARY OF WORK</div>
                  </div>
                </div>

                {/* Grey PAYMENT banner */}
                <div className="bg-[#BFBFBF] border border-neutral-800 border-b-0 py-1.5 px-3 text-center font-bold text-xs tracking-wide">
                  PAYMENT {meta.ipcNumber || '1'}
                </div>

                <table className="w-full border-collapse text-[11px] border border-neutral-800">
                  <thead>
                    <tr className="bg-[#C2B58A] text-neutral-900 font-bold text-center">
                      <th className="border border-neutral-800 px-2 py-2 w-20">Item no</th>
                      <th className="border border-neutral-800 px-3 py-2 text-left">Description</th>
                      <th className="border border-neutral-800 px-2 py-2 w-16">Unit</th>
                      <th className="border border-neutral-800 px-2 py-2 w-24">QTY</th>
                      <th className="border border-neutral-800 px-2 py-2 w-28">Rate</th>
                      <th className="border border-neutral-800 px-2 py-2 w-32">Amount</th>
                      <th className="border border-neutral-800 px-2 py-2 w-24">Previous</th>
                    </tr>
                  </thead>
                  <tbody>
                    {boqSections.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="border border-neutral-700 px-4 py-10 text-center text-neutral-500"
                        >
                          No BOQ quantities yet. Calibrate scale and draw elements or add rebar entries to populate this BOQ.
                        </td>
                      </tr>
                    ) : (
                      boqSections.map((sec) => (
                        <React.Fragment key={sec.heading}>
                          <tr>
                            <td className="border border-neutral-700 px-2 py-1" />
                            <td className="border border-neutral-700 px-3 py-1.5 text-center font-bold underline">
                              {sec.heading}
                            </td>
                            <td className="border border-neutral-700" />
                            <td className="border border-neutral-700" />
                            <td className="border border-neutral-700" />
                            <td className="border border-neutral-700" />
                            <td className="border border-neutral-700" />
                          </tr>
                          {sec.items.map((item) => (
                            <tr key={item.itemNo} className="hover:bg-neutral-50">
                              <td className="border border-neutral-700 px-2 py-1.5 text-center font-mono-tabular font-semibold">
                                {item.itemNo}
                              </td>
                              <td className="border border-neutral-700 px-3 py-1.5 leading-snug">
                                {item.description}
                              </td>
                              <td className="border border-neutral-700 px-2 py-1.5 text-center">
                                {item.unit}
                              </td>
                              <td className="border border-neutral-700 px-2 py-1.5 text-right font-mono-tabular">
                                {item.quantity.toFixed(2)}
                              </td>
                              <td className="border border-neutral-700 px-2 py-1.5 text-right font-mono-tabular">
                                {item.unitRateEtb.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                              <td className="border border-neutral-700 px-2 py-1.5 text-right font-mono-tabular font-semibold">
                                {item.totalAmountEtb.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                              <td className="border border-neutral-700 px-2 py-1.5 text-right font-mono-tabular text-neutral-500">
                                0.00
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))
                    )}
                    <tr className="bg-[#BFBFBF] font-bold">
                      <td className="border border-neutral-900 px-2 py-1.5" />
                      <td className="border border-neutral-900 px-3 py-1.5 text-right">
                        GRAND TOTAL (ETB)
                      </td>
                      <td className="border border-neutral-900" />
                      <td className="border border-neutral-900" />
                      <td className="border border-neutral-900" />
                      <td className="border border-neutral-900 px-2 py-1.5 text-right font-mono-tabular">
                        {boq.grandTotalEtb.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="border border-neutral-900 px-2 py-1.5 text-right font-mono-tabular">
                        0.00
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'takeoff' && (
              <div className="p-5 text-black min-w-[920px] font-sans">
                <div className="flex justify-between gap-6 mb-2 text-[11px] leading-relaxed font-semibold">
                  <div className="space-y-0.5">
                    <div>PROJECT:- {meta.projectName || '—'}</div>
                    <div>CLIENT:- {meta.clientName || '—'}</div>
                    <div>CONSULTANT:- {meta.consultantName || '—'}</div>
                    <div>CONTRACTOR:- {meta.contractorName || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <div>Block type:- {meta.blockType || '—'}</div>
                    <div>IPC:- {meta.ipcNumber || '1'}</div>
                    <div>Location:- {meta.location || '—'}</div>
                  </div>
                </div>

                <div className="text-center font-bold text-xs tracking-wide mb-2">
                  PAYMENT REQUEST TAKE-OFF SHEET
                </div>

                <table className="w-full border-collapse text-[11px] border border-neutral-900">
                  <thead>
                    <tr className="bg-[#BFBFBF] font-bold text-neutral-900">
                      <th className="border border-neutral-800 px-1 py-1.5 w-10">No</th>
                      <th className="border border-neutral-800 px-1.5 py-1.5 w-16">LWH</th>
                      <th className="border border-neutral-800 px-1.5 py-1.5 w-18">QTY</th>
                      <th className="border border-neutral-800 px-1 py-1.5 w-11">Unit</th>
                      <th className="border border-neutral-800 px-2 py-1.5 text-left">Descriptions</th>
                      <th className="border border-neutral-800 px-1 py-1.5 w-10">No</th>
                      <th className="border border-neutral-800 px-1.5 py-1.5 w-16">LWH</th>
                      <th className="border border-neutral-800 px-1.5 py-1.5 w-18">QTY</th>
                      <th className="border border-neutral-800 px-1 py-1.5 w-11">Unit</th>
                      <th className="border border-neutral-800 px-2 py-1.5 text-left">Descriptions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {takeoffGroups.length === 0 ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="border border-neutral-700 px-4 py-10 text-center text-neutral-500"
                        >
                          No takeoff measurements recorded yet. Draw elements on a calibrated plan to generate stacked No / LWH / QTY takeoff rows.
                        </td>
                      </tr>
                    ) : (
                      Array.from({ length: takeoffRowCount }, (_, idx) => (
                        <tr key={idx}>
                          {renderTakeoffCells(left[idx])}
                          {renderTakeoffCells(right[idx])}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'bbs' && (
              <PaymentRebarMatrixSheet
                meta={meta}
                rebarEntries={rebarEntries}
                showProjectHeader
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
