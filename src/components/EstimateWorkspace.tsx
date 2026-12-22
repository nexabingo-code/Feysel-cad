import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FilePlus2,
  FileText,
  GitBranch,
  Layers,
  MessageSquarePlus,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BoqRateConfig,
  ParsedElementSpec,
  PlanSheet,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { computeEurocodeBoq } from '../utils/geometry';
import {
  AddendumRecord,
  BidReadinessCheck,
  ChangeOrderRecord,
  computeBidReadinessChecks,
  computeProposalBreakdown,
  downloadPrintableProposalHtml,
  EstimateAssembly,
  formatAreaUnit,
  formatLengthUnit,
  formatMoney,
  formatVolumeUnit,
  formatWeightUnit,
  MoneyState,
  OpenTakeoffWorkspaceState,
  ProposalConfig,
  RfiRecord,
  SheetNotePin,
  syncAssembliesWithRates,
} from '../utils/openTakeoffData';

export type EstimateSubTab = 'assemblies' | 'readiness' | 'proposal' | 'addenda' | 'notes';

interface EstimateWorkspaceProps {
  projectName: string;
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  parsedElements: ParsedElementSpec[];
  rebarEntries: RebarEntry[];
  rates: BoqRateConfig;
  state: OpenTakeoffWorkspaceState;
  activeTab: EstimateSubTab;
  onChangeTab: (tab: EstimateSubTab) => void;
  onUpdateState: (updater: (prev: OpenTakeoffWorkspaceState) => OpenTakeoffWorkspaceState) => void;
  onUpdateRate: (key: keyof BoqRateConfig, value: number) => void;
  onJumpToReadinessTarget: (target: BidReadinessCheck['target']) => void;
  onSelectSheet: (sheetId: string) => void;
}

export const EstimateWorkspace: React.FC<EstimateWorkspaceProps> = ({
  projectName,
  sheets,
  activeSheet,
  classifications,
  items,
  parsedElements,
  rebarEntries,
  rates,
  state,
  activeTab,
  onChangeTab,
  onUpdateState,
  onUpdateRate,
  onJumpToReadinessTarget,
  onSelectSheet,
}) => {
  const [tradeFilter, setTradeFilter] = useState('All');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [newAsmName, setNewAsmName] = useState('');
  const [newAsmCode, setNewAsmCode] = useState('01 00 00');
  const [newAsmTrade, setNewAsmTrade] = useState('General');
  const [newAsmUnit, setNewAsmUnit] = useState('m²');

  const [newAddTitle, setNewAddTitle] = useState('');
  const [newAddSheets, setNewAddSheets] = useState('');
  const [newAddDelta, setNewAddDelta] = useState('');

  const [newCoTitle, setNewCoTitle] = useState('');
  const [newCoDelta, setNewCoDelta] = useState('');
  const [newCoDays, setNewCoDays] = useState('0');

  const [newPinTitle, setNewPinTitle] = useState('');
  const [newPinBody, setNewPinBody] = useState('');
  const [newPinKind, setNewPinKind] = useState<SheetNotePin['kind']>('note');

  const [newRfiSubject, setNewRfiSubject] = useState('');
  const [newRfiQuestion, setNewRfiQuestion] = useState('');
  const [newRfiSheet, setNewRfiSheet] = useState('');

  const boq = useMemo(
    () => computeEurocodeBoq(sheets, classifications, items, rebarEntries, rates),
    [sheets, classifications, items, rebarEntries, rates]
  );

  const syncedAssemblies = useMemo(
    () => syncAssembliesWithRates(state.assemblies, rates),
    [state.assemblies, rates]
  );

  const trades = useMemo(
    () => ['All', ...Array.from(new Set(syncedAssemblies.map((a) => a.trade)))],
    [syncedAssemblies]
  );

  const filteredAssemblies = useMemo(
    () =>
      tradeFilter === 'All'
        ? syncedAssemblies
        : syncedAssemblies.filter((a) => a.trade === tradeFilter),
    [syncedAssemblies, tradeFilter]
  );

  const readinessChecks = useMemo(
    () =>
      computeBidReadinessChecks({
        sheets,
        items,
        parsedElements,
        rebarEntries,
        classifications,
        boq,
        addenda: state.addenda,
        notePins: state.notePins,
      }),
    [sheets, items, parsedElements, rebarEntries, classifications, boq, state.addenda, state.notePins]
  );

  const blockingCount = readinessChecks.filter((c) => c.severity === 'blocking').length;
  const warningCount = readinessChecks.filter((c) => c.severity === 'warning').length;
  const ackedSet = useMemo(() => new Set(state.ackedReadinessIds), [state.ackedReadinessIds]);

  const breakdown = useMemo(
    () =>
      computeProposalBreakdown(
        boq.grandTotalEtb,
        state.proposal,
        state.addenda,
        state.changeOrders
      ),
    [boq.grandTotalEtb, state.proposal, state.addenda, state.changeOrders]
  );

  const flashCopied = (label: string) => {
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 2200);
  };

  const handleUpdateAssembly = (id: string, patch: Partial<EstimateAssembly>) => {
    const existing = syncedAssemblies.find((a) => a.id === id);
    if (!existing) return;
    const updated: EstimateAssembly = { ...existing, ...patch };
    if (updated.linkedRateKey) {
      onUpdateRate(
        updated.linkedRateKey,
        Math.max(0, Math.round(updated.materialRateEtb + updated.laborRateEtb))
      );
    }
    onUpdateState((prev) => ({
      ...prev,
      assemblies: prev.assemblies.map((a) => (a.id === id ? updated : a)),
    }));
  };

  const handleAddAssembly = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAsmName.trim()) return;
    const created: EstimateAssembly = {
      id: `asm-${Date.now()}`,
      costCode: newAsmCode.trim() || '01 00 00',
      name: newAsmName.trim(),
      trade: newAsmTrade.trim() || 'General',
      unit: newAsmUnit.trim() || 'ea',
      materialRateEtb: 0,
      laborRateEtb: 0,
      wastePercent: 5,
    };
    onUpdateState((prev) => ({ ...prev, assemblies: [...prev.assemblies, created] }));
    setNewAsmName('');
  };

  const handleAddAddendum = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddTitle.trim()) return;
    const nextNum =
      state.addenda.reduce((max, a) => Math.max(max, a.number), 0) + 1;
    const delta = parseFloat(newAddDelta) || 0;
    const record: AddendumRecord = {
      id: `add-${Date.now()}`,
      number: nextNum,
      title: newAddTitle.trim(),
      phase: 'bidding',
      receivedDate: new Date().toISOString().slice(0, 10),
      summary: '',
      sheetRefs: newAddSheets.trim(),
      read: false,
      priced: delta !== 0,
      subsNotified: false,
      acknowledged: false,
      moneyState: delta !== 0 ? 'pricing_requested' : 'unpriced',
      costDeltaEtb: delta,
    };
    onUpdateState((prev) => ({ ...prev, addenda: [...prev.addenda, record] }));
    setNewAddTitle('');
    setNewAddSheets('');
    setNewAddDelta('');
  };

  const handleAddChangeOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCoTitle.trim()) return;
    const nextNum = state.changeOrders.length + 1;
    const record: ChangeOrderRecord = {
      id: `co-${Date.now()}`,
      code: `CO-${String(nextNum).padStart(2, '0')}`,
      title: newCoTitle.trim(),
      reason: '',
      date: new Date().toISOString().slice(0, 10),
      status: 'draft',
      costDeltaEtb: parseFloat(newCoDelta) || 0,
      daysImpact: parseInt(newCoDays, 10) || 0,
    };
    onUpdateState((prev) => ({ ...prev, changeOrders: [...prev.changeOrders, record] }));
    setNewCoTitle('');
    setNewCoDelta('');
    setNewCoDays('0');
  };

  const handleAddNotePin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPinTitle.trim()) return;
    const prefix = newPinKind === 'rfi' ? 'RFI' : newPinKind === 'redline' ? 'RL' : newPinKind === 'revision' ? 'REV' : 'N';
    const record: SheetNotePin = {
      id: `pin-${Date.now()}`,
      sheetId: activeSheet?.id,
      tag: `${prefix}-${state.notePins.length + 1}`,
      title: newPinTitle.trim(),
      body: newPinBody.trim(),
      kind: newPinKind,
      status: newPinKind === 'rfi' ? 'rfi' : 'open',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    onUpdateState((prev) => ({ ...prev, notePins: [record, ...prev.notePins] }));
    setNewPinTitle('');
    setNewPinBody('');
  };

  const handleAddRfi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRfiSubject.trim()) return;
    const nextNum = state.rfis.reduce((m, r) => Math.max(m, r.number), 0) + 1;
    const rfi: RfiRecord = {
      id: `rfi-${Date.now()}`,
      number: nextNum,
      subject: newRfiSubject.trim(),
      sheetRef: newRfiSheet.trim() || activeSheet?.sheetCode || '',
      question: newRfiQuestion.trim(),
      suggestedAction: '',
      status: 'draft',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    onUpdateState((prev) => ({ ...prev, rfis: [rfi, ...prev.rfis] }));
    setNewRfiSubject('');
    setNewRfiQuestion('');
    setNewRfiSheet('');
  };

  const handleProposalPatch = (patch: Partial<ProposalConfig>) => {
    onUpdateState((prev) => ({
      ...prev,
      proposal: { ...prev.proposal, ...patch },
    }));
  };

  const handleCopyProposalText = async () => {
    const text = [
      `${state.proposal.companyName} — Commercial Proposal`,
      `Project: ${projectName}`,
      `Client: ${state.proposal.clientName} (Attn: ${state.proposal.clientAttention})`,
      `Bid Due: ${state.proposal.bidDueDate}`,
      ``,
      `Direct Construction Cost: ${formatMoney(breakdown.directCostEtb)}`,
      `Overhead (${state.proposal.overheadPercent}%): ${formatMoney(breakdown.overheadEtb)}`,
      `Profit (${state.proposal.profitPercent}%): ${formatMoney(breakdown.profitEtb)}`,
      `Contingency (${state.proposal.contingencyPercent}%): ${formatMoney(breakdown.contingencyEtb)}`,
      `VAT / Tax (${state.proposal.taxPercent}%): ${formatMoney(breakdown.taxEtb)}`,
      `TOTAL BID PRICE: ${formatMoney(breakdown.grandTotalEtb)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      flashCopied('Proposal summary copied');
    } catch {
      flashCopied('Copy unavailable in browser');
    }
  };

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-slate-50 overflow-hidden">
      {/* Top Command Bar */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="min-w-0">
          <h1 className="font-display text-sm font-semibold text-slate-900 tracking-tight">
            Estimate &amp; Bidding Hub
          </h1>
          <p className="text-[11px] text-slate-500">
            Assemblies, bid readiness checks, addenda ledger, RFIs &amp; commercial proposals
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono-tabular">
          <div className="text-slate-500">
            Base BOQ <span className="font-semibold text-slate-900 ml-1">{formatMoney(boq.grandTotalEtb)}</span>
          </div>
          <div className="w-px h-4 bg-slate-200" aria-hidden="true" />
          <div className="text-slate-500">
            Total Bid <span className="font-semibold text-blue-700 ml-1">{formatMoney(breakdown.grandTotalEtb)}</span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-3 overflow-x-auto shrink-0">
        <nav className="flex items-center gap-1">
          {(
            [
              { id: 'assemblies', label: 'Costbook', icon: Layers },
              {
                id: 'readiness',
                label: 'Checks',
                icon: ClipboardCheck,
                count: blockingCount + warningCount,
              },
              { id: 'proposal', label: 'Proposal', icon: FileText },
              {
                id: 'addenda',
                label: 'Addenda',
                icon: GitBranch,
                count: state.addenda.length + state.changeOrders.length,
              },
              {
                id: 'notes',
                label: 'Notes',
                icon: Pin,
                count: state.notePins.length,
              },
            ] as Array<{
              id: EstimateSubTab;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
              count?: number;
            }>
          ).map(({ id, label, icon: Icon, count }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                {typeof count === 'number' && count > 0 && (
                  <span
                    className={`font-mono-tabular text-[10px] ${
                      id === 'readiness' && blockingCount > 0
                        ? 'text-red-600 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex items-center gap-3 text-[11px] font-mono-tabular text-slate-500 py-2">
          <span>{formatVolumeUnit(boq.totalConcreteM3, state.unitSystem, 1)} conc</span>
          <span>{formatAreaUnit(boq.totalFormworkM2, state.unitSystem, 1)} form</span>
          <span>{formatWeightUnit(boq.totalRebarKg, state.unitSystem, 0)} steel</span>
          <span>{formatLengthUnit(boq.totalTrussLengthM, state.unitSystem, 1)} truss</span>
        </div>
      </div>

      {copiedMsg && (
        <div className="px-5 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 shrink-0">
          <Check className="w-3.5 h-3.5" />
          <span>{copiedMsg}</span>
        </div>
      )}

      {/* Active Sub-tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5">
        {activeTab === 'assemblies' && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {trades.map((trade) => (
                  <button
                    key={trade}
                    type="button"
                    onClick={() => setTradeFilter(trade)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                      tradeFilter === trade
                        ? 'bg-slate-900 text-white font-medium'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {trade}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500">
                Linked assemblies update live BOQ rates automatically
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Cost Code</th>
                      <th className="py-2.5 px-3 font-medium">Assembly Name</th>
                      <th className="py-2.5 px-3 font-medium">Trade</th>
                      <th className="py-2.5 px-2 font-medium text-center">Unit</th>
                      <th className="py-2.5 px-2 font-medium text-right">Material (ETB)</th>
                      <th className="py-2.5 px-2 font-medium text-right">Labor (ETB)</th>
                      <th className="py-2.5 px-2 font-medium text-right">Waste %</th>
                      <th className="py-2.5 px-3 font-medium text-right">Total Rate</th>
                      <th className="py-2.5 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssemblies.map((asm) => {
                      const totalRate = asm.materialRateEtb + asm.laborRateEtb;
                      return (
                        <tr key={asm.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                            {asm.costCode}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-800">{asm.name}</div>
                            {asm.notes && (
                              <div className="text-[11px] text-slate-400 truncate max-w-xs">
                                {asm.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{asm.trade}</td>
                          <td className="py-2 px-2 text-center font-mono-tabular text-slate-600">
                            {asm.unit}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={asm.materialRateEtb}
                              onChange={(e) =>
                                handleUpdateAssembly(asm.id, {
                                  materialRateEtb: Math.max(0, parseFloat(e.target.value) || 0),
                                })
                              }
                              className="w-24 text-right font-mono-tabular px-1.5 py-1 border border-slate-200 rounded bg-white focus:border-blue-500 outline-none"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={asm.laborRateEtb}
                              onChange={(e) =>
                                handleUpdateAssembly(asm.id, {
                                  laborRateEtb: Math.max(0, parseFloat(e.target.value) || 0),
                                })
                              }
                              className="w-20 text-right font-mono-tabular px-1.5 py-1 border border-slate-200 rounded bg-white focus:border-blue-500 outline-none"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={asm.wastePercent}
                              onChange={(e) =>
                                handleUpdateAssembly(asm.id, {
                                  wastePercent: Math.max(0, Math.min(50, parseFloat(e.target.value) || 0)),
                                })
                              }
                              className="w-14 text-right font-mono-tabular px-1.5 py-1 border border-slate-200 rounded bg-white focus:border-blue-500 outline-none"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                            {Math.round(totalRate).toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {!asm.linkedRateKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateState((prev) => ({
                                    ...prev,
                                    assemblies: prev.assemblies.filter((a) => a.id !== asm.id),
                                  }))
                                }
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                aria-label="Delete custom assembly"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={handleAddAssembly}
              className="bg-white border border-slate-200 rounded-xl p-3 flex items-end gap-2.5 flex-wrap text-xs"
            >
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Cost Code</label>
                <input
                  type="text"
                  value={newAsmCode}
                  onChange={(e) => setNewAsmCode(e.target.value)}
                  className="w-24 px-2 py-1.5 border border-slate-200 rounded-md font-mono-tabular"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[10px] text-slate-500 mb-1">Custom Assembly Name</label>
                <input
                  type="text"
                  value={newAsmName}
                  onChange={(e) => setNewAsmName(e.target.value)}
                  placeholder="e.g., Suspended Gypsum Ceiling"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Trade</label>
                <input
                  type="text"
                  value={newAsmTrade}
                  onChange={(e) => setNewAsmTrade(e.target.value)}
                  className="w-28 px-2 py-1.5 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Unit</label>
                <input
                  type="text"
                  value={newAsmUnit}
                  onChange={(e) => setNewAsmUnit(e.target.value)}
                  className="w-16 px-2 py-1.5 border border-slate-200 rounded-md"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Assembly</span>
              </button>
            </form>
          </div>
        )}

        {activeTab === 'readiness' && (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {readinessChecks.length === 0
                    ? 'Ready to Submit Proposal'
                    : blockingCount > 0
                    ? `${blockingCount} blocking issue${blockingCount === 1 ? '' : 's'} to fix before bid`
                    : `${warningCount} warning${warningCount === 1 ? '' : 's'} to review`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Checks calibration, traced quantities, BOQ rates, bar schedules, addenda acknowledgement, and open RFIs.
                </p>
              </div>
              {readinessChecks.length === 0 ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle
                  className={`w-7 h-7 shrink-0 ${
                    blockingCount > 0 ? 'text-red-500' : 'text-amber-500'
                  }`}
                />
              )}
            </div>

            {readinessChecks.length > 0 && (
              <div className="space-y-2">
                {readinessChecks.map((check) => {
                  const isBlocking = check.severity === 'blocking';
                  const isAcked = ackedSet.has(check.id);
                  return (
                    <div
                      key={check.id}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {isBlocking ? (
                          <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                        ) : (
                          <input
                            type="checkbox"
                            checked={isAcked}
                            onChange={(e) => {
                              onUpdateState((prev) => {
                                const next = new Set(prev.ackedReadinessIds);
                                if (e.target.checked) next.add(check.id);
                                else next.delete(check.id);
                                return { ...prev, ackedReadinessIds: Array.from(next) };
                              });
                            }}
                            className="mt-1 accent-blue-600 shrink-0"
                            aria-label={`Acknowledge ${check.label}`}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                            <span>{check.label}</span>
                            {typeof check.count === 'number' && (
                              <span className="font-mono-tabular text-[11px] text-slate-400">
                                ({check.count})
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{check.detail}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJumpToReadinessTarget(check.target)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md whitespace-nowrap shrink-0"
                      >
                        {check.actionLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'proposal' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Proposal Composer */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">Proposal Details</h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyProposalText}
                      className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Summary</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadPrintableProposalHtml({
                          projectName,
                          proposal: state.proposal,
                          boq,
                          breakdown,
                          addenda: state.addenda,
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export HTML Proposal</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Company Name</span>
                    <input
                      type="text"
                      value={state.proposal.companyName}
                      onChange={(e) => handleProposalPatch({ companyName: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Client / Owner</span>
                    <input
                      type="text"
                      value={state.proposal.clientName}
                      onChange={(e) => handleProposalPatch({ clientName: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Bid Due Date</span>
                    <input
                      type="date"
                      value={state.proposal.bidDueDate}
                      onChange={(e) => handleProposalPatch({ bidDueDate: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Project Location</span>
                    <input
                      type="text"
                      value={state.proposal.projectLocation}
                      onChange={(e) => handleProposalPatch({ projectLocation: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {(
                    [
                      ['overheadPercent', 'Overhead %'],
                      ['profitPercent', 'Profit %'],
                      ['contingencyPercent', 'Contingency %'],
                      ['taxPercent', 'VAT / Tax %'],
                    ] as Array<[keyof ProposalConfig, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="block">
                      <span className="text-[11px] text-slate-500">{label}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={state.proposal[key] as number}
                        onChange={(e) =>
                          handleProposalPatch({
                            [key]: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)),
                          } as Partial<ProposalConfig>)
                        }
                        className="mt-1 w-full px-2 py-1.5 border border-slate-200 rounded-md font-mono-tabular text-right"
                      />
                    </label>
                  ))}
                </div>

                <label className="block">
                  <span className="text-[11px] text-slate-500">Scope Summary</span>
                  <textarea
                    rows={2}
                    value={state.proposal.scopeSummary}
                    onChange={(e) => handleProposalPatch({ scopeSummary: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Inclusions</span>
                    <textarea
                      rows={4}
                      value={state.proposal.inclusions}
                      onChange={(e) => handleProposalPatch({ inclusions: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Exclusions</span>
                    <textarea
                      rows={4}
                      value={state.proposal.exclusions}
                      onChange={(e) => handleProposalPatch({ exclusions: e.target.value })}
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                  </label>
                </div>
              </div>

              {/* RFI Composer & Log */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <MessageSquarePlus className="w-4 h-4 text-slate-400" />
                  <span>Requests for Information (RFIs)</span>
                </h3>
                <form onSubmit={handleAddRfi} className="space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newRfiSubject}
                      onChange={(e) => setNewRfiSubject(e.target.value)}
                      placeholder="RFI subject..."
                      className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                    <input
                      type="text"
                      value={newRfiSheet}
                      onChange={(e) => setNewRfiSheet(e.target.value)}
                      placeholder={activeSheet?.sheetCode || 'Sheet ref'}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-tabular"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newRfiQuestion}
                      onChange={(e) => setNewRfiQuestion(e.target.value)}
                      placeholder="Clarification needed from architect / structural engineer..."
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-md shrink-0"
                    >
                      Log RFI
                    </button>
                  </div>
                </form>

                {state.rfis.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {state.rfis.map((rfi) => (
                      <div key={rfi.id} className="p-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900">
                            <span className="font-mono-tabular text-blue-700 mr-1.5">
                              RFI-{String(rfi.number).padStart(2, '0')}
                            </span>
                            {rfi.subject}
                            {rfi.sheetRef && (
                              <span className="ml-2 text-[10px] font-mono-tabular text-slate-400">
                                ({rfi.sheetRef})
                              </span>
                            )}
                          </div>
                          {rfi.question && (
                            <p className="text-[11px] text-slate-500 mt-0.5">{rfi.question}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={rfi.status}
                            onChange={(e) =>
                              onUpdateState((prev) => ({
                                ...prev,
                                rfis: prev.rfis.map((x) =>
                                  x.id === rfi.id
                                    ? { ...x, status: e.target.value as RfiRecord['status'] }
                                    : x
                                ),
                              }))
                            }
                            className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white"
                          >
                            <option value="draft">Draft</option>
                            <option value="sent">Sent</option>
                            <option value="answered">Answered</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                rfis: prev.rfis.filter((x) => x.id !== rfi.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Live Price Rollup */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs sticky top-0">
                <h2 className="text-sm font-semibold text-slate-900">Bid Price Summary</h2>
                <div className="divide-y divide-slate-100 font-mono-tabular">
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Base BOQ Direct Cost</span>
                    <span className="text-slate-900">{formatMoney(breakdown.baseBoqEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Addenda Adjustments</span>
                    <span className="text-slate-900">{formatMoney(breakdown.addendaDeltaEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Approved Change Orders</span>
                    <span className="text-slate-900">{formatMoney(breakdown.approvedChangesEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between font-semibold text-slate-900">
                    <span>Total Direct Cost</span>
                    <span>{formatMoney(breakdown.directCostEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Overhead ({state.proposal.overheadPercent}%)</span>
                    <span>{formatMoney(breakdown.overheadEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Profit ({state.proposal.profitPercent}%)</span>
                    <span>{formatMoney(breakdown.profitEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>Contingency ({state.proposal.contingencyPercent}%)</span>
                    <span>{formatMoney(breakdown.contingencyEtb)}</span>
                  </div>
                  <div className="py-2 flex justify-between text-slate-600">
                    <span>VAT / Tax ({state.proposal.taxPercent}%)</span>
                    <span>{formatMoney(breakdown.taxEtb)}</span>
                  </div>
                  <div className="pt-3 flex justify-between text-base font-bold text-blue-700">
                    <span>Total Bid Price</span>
                    <span>{formatMoney(breakdown.grandTotalEtb)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'addenda' && (
          <div className="max-w-5xl mx-auto space-y-6 text-xs">
            {/* Addenda Tracker */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Addenda &amp; Bid-Day Checklist</h2>
                <span className="font-mono-tabular text-[11px] text-slate-500">
                  {state.addenda.filter((a) => a.acknowledged).length}/{state.addenda.length} acknowledged
                </span>
              </div>

              <form onSubmit={handleAddAddendum} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newAddTitle}
                  onChange={(e) => setNewAddTitle(e.target.value)}
                  placeholder="Addendum title (e.g., Revised foundation depth)..."
                  className="sm:col-span-6 px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
                <input
                  type="text"
                  value={newAddSheets}
                  onChange={(e) => setNewAddSheets(e.target.value)}
                  placeholder="Sheets (S1.1, A2.1)"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-tabular"
                />
                <input
                  type="number"
                  value={newAddDelta}
                  onChange={(e) => setNewAddDelta(e.target.value)}
                  placeholder="Delta ETB"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-tabular text-right"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md flex items-center justify-center gap-1"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {state.addenda.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {state.addenda.map((a) => (
                    <div key={a.id} className="p-3 flex items-center justify-between gap-4 flex-wrap">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">
                          <span className="font-mono-tabular text-blue-700 mr-1.5">
                            Add. #{a.number}
                          </span>
                          {a.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono-tabular">
                          {a.receivedDate}
                          {a.sheetRefs ? ` · Sheets: ${a.sheetRefs}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-wrap">
                        {(
                          [
                            ['read', 'Read'],
                            ['priced', 'Priced'],
                            ['subsNotified', 'Subs'],
                            ['acknowledged', 'Ack'],
                          ] as Array<['read' | 'priced' | 'subsNotified' | 'acknowledged', string]>
                        ).map(([field, lbl]) => (
                          <label key={field} className="flex items-center gap-1 text-[11px] text-slate-600">
                            <input
                              type="checkbox"
                              checked={a[field]}
                              onChange={(e) =>
                                onUpdateState((prev) => ({
                                  ...prev,
                                  addenda: prev.addenda.map((x) =>
                                    x.id === a.id ? { ...x, [field]: e.target.checked } : x
                                  ),
                                }))
                              }
                              className="accent-blue-600"
                            />
                            <span>{lbl}</span>
                          </label>
                        ))}
                        <select
                          value={a.moneyState}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              addenda: prev.addenda.map((x) =>
                                x.id === a.id
                                  ? { ...x, moneyState: e.target.value as MoneyState }
                                  : x
                              ),
                            }))
                          }
                          className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-white"
                        >
                          <option value="unpriced">Unpriced</option>
                          <option value="pricing_requested">Pricing Requested</option>
                          <option value="directed_unpriced">Directed, Unpriced</option>
                          <option value="agreed">Agreed</option>
                          <option value="no_cost_impact">No Cost Impact</option>
                        </select>
                        <input
                          type="number"
                          value={a.costDeltaEtb}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              addenda: prev.addenda.map((x) =>
                                x.id === a.id
                                  ? { ...x, costDeltaEtb: parseFloat(e.target.value) || 0 }
                                  : x
                              ),
                            }))
                          }
                          className="w-24 text-right font-mono-tabular px-1.5 py-1 border border-slate-200 rounded"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              addenda: prev.addenda.filter((x) => x.id !== a.id),
                            }))
                          }
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Change Orders */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Change Orders Ledger</h2>
              <form onSubmit={handleAddChangeOrder} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newCoTitle}
                  onChange={(e) => setNewCoTitle(e.target.value)}
                  placeholder="Change order description..."
                  className="sm:col-span-6 px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
                <input
                  type="number"
                  value={newCoDelta}
                  onChange={(e) => setNewCoDelta(e.target.value)}
                  placeholder="Cost Delta ETB"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-tabular text-right"
                />
                <input
                  type="number"
                  value={newCoDays}
                  onChange={(e) => setNewCoDays(e.target.value)}
                  placeholder="Days"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-tabular text-right"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-md"
                >
                  Add CO
                </button>
              </form>

              {state.changeOrders.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {state.changeOrders.map((co) => (
                    <div key={co.id} className="p-3 flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <span className="font-mono-tabular font-semibold text-slate-700 mr-2">
                          {co.code}
                        </span>
                        <span className="font-medium text-slate-900">{co.title}</span>
                        <span className="ml-2 text-[11px] font-mono-tabular text-slate-400">
                          {co.date} · {co.daysImpact}d
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {formatMoney(co.costDeltaEtb)}
                        </span>
                        <select
                          value={co.status}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              changeOrders: prev.changeOrders.map((x) =>
                                x.id === co.id
                                  ? { ...x, status: e.target.value as ChangeOrderRecord['status'] }
                                  : x
                              ),
                            }))
                          }
                          className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-white"
                        >
                          <option value="draft">Draft</option>
                          <option value="submitted">Submitted</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              changeOrders: prev.changeOrders.filter((x) => x.id !== co.id),
                            }))
                          }
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="max-w-4xl mx-auto space-y-4 text-xs">
            <form
              onSubmit={handleAddNotePin}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <h2 className="text-sm font-semibold text-slate-900">Add Drawing Note or Callout Pin</h2>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  value={newPinKind}
                  onChange={(e) => setNewPinKind(e.target.value as SheetNotePin['kind'])}
                  className="sm:col-span-3 px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  <option value="note">General Note</option>
                  <option value="rfi">RFI Question</option>
                  <option value="redline">Redline Markup</option>
                  <option value="revision">Revision Flag</option>
                </select>
                <input
                  type="text"
                  value={newPinTitle}
                  onChange={(e) => setNewPinTitle(e.target.value)}
                  placeholder="Callout title..."
                  className="sm:col-span-7 px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md"
                >
                  Add Pin
                </button>
              </div>
              <textarea
                rows={2}
                value={newPinBody}
                onChange={(e) => setNewPinBody(e.target.value)}
                placeholder="Details, grid references, or action items..."
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </form>

            {state.notePins.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-200 rounded-xl p-8 text-center text-slate-400">
                No drawing notes or redline pins yet.
              </div>
            ) : (
              <div className="space-y-2">
                {state.notePins.map((pin) => {
                  const sheet = sheets.find((s) => s.id === pin.sheetId);
                  return (
                    <div
                      key={pin.id}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-[11px] font-semibold text-blue-700">
                            {pin.tag}
                          </span>
                          <span className="font-semibold text-slate-900">{pin.title}</span>
                          {sheet && (
                            <button
                              type="button"
                              onClick={() => onSelectSheet(sheet.id)}
                              className="text-[11px] font-mono-tabular text-slate-400 hover:text-blue-600 underline-offset-2 hover:underline"
                            >
                              {sheet.sheetCode}
                            </button>
                          )}
                        </div>
                        {pin.body && <p className="text-slate-600 mt-1">{pin.body}</p>}
                        <div className="text-[10px] text-slate-400 mt-1 capitalize">
                          {pin.kind} · {pin.createdAt}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={pin.status}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              notePins: prev.notePins.map((x) =>
                                x.id === pin.id
                                  ? { ...x, status: e.target.value as SheetNotePin['status'] }
                                  : x
                              ),
                            }))
                          }
                          className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-white"
                        >
                          <option value="open">Open</option>
                          <option value="rfi">RFI</option>
                          <option value="resolved">Resolved</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              notePins: prev.notePins.filter((x) => x.id !== pin.id),
                            }))
                          }
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
