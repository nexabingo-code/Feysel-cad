import {
  BoqRateConfig,
  DEFAULT_BOQ_RATES,
  isRcDetailComponentType,
  ParsedElementSpec,
  PlanSheet,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import { EurocodeBoqCalculation } from './geometry';

export type UnitSystem = 'metric' | 'imperial';

export type HatchPattern = 'solid' | 'diagonal' | 'cross' | 'dots' | 'grid';

export interface EstimateAssembly {
  id: string;
  costCode: string;
  name: string;
  trade: string;
  unit: string;
  materialRateEtb: number;
  laborRateEtb: number;
  wastePercent: number;
  linkedRateKey?: keyof BoqRateConfig;
  notes?: string;
}

export type AddendumPhase = 'bidding' | 'post-award';
export type MoneyState =
  | 'unpriced'
  | 'pricing_requested'
  | 'directed_unpriced'
  | 'agreed'
  | 'no_cost_impact';

export interface AddendumRecord {
  id: string;
  number: number;
  title: string;
  phase: AddendumPhase;
  receivedDate: string;
  summary: string;
  sheetRefs: string;
  read: boolean;
  priced: boolean;
  subsNotified: boolean;
  acknowledged: boolean;
  moneyState: MoneyState;
  costDeltaEtb: number;
}

export interface ChangeOrderRecord {
  id: string;
  code: string;
  title: string;
  reason: string;
  date: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  costDeltaEtb: number;
  daysImpact: number;
}

export interface SheetNotePin {
  id: string;
  sheetId?: string;
  tag: string;
  title: string;
  body: string;
  kind: 'note' | 'rfi' | 'redline' | 'revision';
  status: 'open' | 'rfi' | 'resolved';
  createdAt: string;
}

export interface RfiRecord {
  id: string;
  number: number;
  subject: string;
  sheetRef: string;
  question: string;
  suggestedAction: string;
  status: 'draft' | 'sent' | 'answered';
  createdAt: string;
}

export interface ProposalConfig {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  clientName: string;
  clientAttention: string;
  projectLocation: string;
  bidDueDate: string;
  validityDays: number;
  overheadPercent: number;
  profitPercent: number;
  contingencyPercent: number;
  taxPercent: number;
  scopeSummary: string;
  inclusions: string;
  exclusions: string;
  paymentTerms: string;
}

export interface BidReadinessCheck {
  id: string;
  severity: 'blocking' | 'warning';
  label: string;
  detail: string;
  count?: number;
  actionLabel: string;
  target:
    | { kind: 'sheet'; sheetId: string }
    | { kind: 'mode'; mode: 'drafting' | 'bar-schedule' | 'takeoff' | '3d' | 'estimate' }
    | { kind: 'estimate-tab'; tab: 'assemblies' | 'readiness' | 'proposal' | 'addenda' | 'notes' }
    | { kind: 'rebar' }
    | { kind: 'sample' };
}

export interface OpenTakeoffWorkspaceState {
  unitSystem: UnitSystem;
  assemblies: EstimateAssembly[];
  addenda: AddendumRecord[];
  changeOrders: ChangeOrderRecord[];
  notePins: SheetNotePin[];
  rfis: RfiRecord[];
  proposal: ProposalConfig;
  ackedReadinessIds: string[];
}

export const DEFAULT_ASSEMBLIES: EstimateAssembly[] = [
  {
    id: 'asm-conc-c25',
    costCode: '03 30 00',
    name: 'Reinforced Concrete C25/30',
    trade: 'Concrete',
    unit: 'm³',
    materialRateEtb: 11200,
    laborRateEtb: 3300,
    wastePercent: 5,
    linkedRateKey: 'concreteRateEtb',
    notes: 'Cast-in-place structural concrete incl. vibrating & curing',
  },
  {
    id: 'asm-formwork',
    costCode: '03 11 00',
    name: 'Sawn Timber / Plywood Formwork',
    trade: 'Formwork',
    unit: 'm²',
    materialRateEtb: 750,
    laborRateEtb: 500,
    wastePercent: 10,
    linkedRateKey: 'formworkRateEtb',
    notes: 'Incl. props, bracing, stripping & release oil',
  },
  {
    id: 'asm-rebar',
    costCode: '03 21 00',
    name: 'Deformed Steel Rebar (B500B)',
    trade: 'Reinforcement',
    unit: 'kg',
    materialRateEtb: 138,
    laborRateEtb: 27,
    wastePercent: 7,
    linkedRateKey: 'rebarRateEtb',
    notes: 'Cutting, bending, placing & binding wire',
  },
  {
    id: 'asm-hcb-20',
    costCode: '04 22 00',
    name: 'HCB Masonry Wall (20cm)',
    trade: 'Masonry',
    unit: 'm²',
    materialRateEtb: 1380,
    laborRateEtb: 470,
    wastePercent: 5,
    linkedRateKey: 'hcb20RateEtb',
    notes: 'Class B hollow blocks bedded in 1:3 cement-sand mortar',
  },
  {
    id: 'asm-hcb-15',
    costCode: '04 22 15',
    name: 'HCB Masonry Wall (15cm)',
    trade: 'Masonry',
    unit: 'm²',
    materialRateEtb: 1140,
    laborRateEtb: 410,
    wastePercent: 5,
    linkedRateKey: 'hcb15RateEtb',
  },
  {
    id: 'asm-hcb-10',
    costCode: '04 22 10',
    name: 'HCB Partition Wall (10cm)',
    trade: 'Masonry',
    unit: 'm²',
    materialRateEtb: 910,
    laborRateEtb: 340,
    wastePercent: 5,
    linkedRateKey: 'hcb10RateEtb',
  },
  {
    id: 'asm-truss',
    costCode: '05 12 00',
    name: 'RHS Steel / Timber Roof Truss',
    trade: 'Roofing',
    unit: 'm',
    materialRateEtb: 2150,
    laborRateEtb: 700,
    wastePercent: 5,
    linkedRateKey: 'trussRateEtb',
  },
  {
    id: 'asm-roofing',
    costCode: '07 41 00',
    name: 'EGA-400 Prepainted Roofing Sheet',
    trade: 'Roofing',
    unit: 'm²',
    materialRateEtb: 1120,
    laborRateEtb: 330,
    wastePercent: 8,
    linkedRateKey: 'roofingRateEtb',
  },
  {
    id: 'asm-plaster',
    costCode: '09 24 00',
    name: 'Cement Plastering (3 Coats)',
    trade: 'Finishes',
    unit: 'm²',
    materialRateEtb: 390,
    laborRateEtb: 260,
    wastePercent: 5,
    linkedRateKey: 'plasteringRateEtb',
  },
  {
    id: 'asm-tiling',
    costCode: '09 30 00',
    name: 'Ceramic / Porcelain Floor Tiling',
    trade: 'Finishes',
    unit: 'm²',
    materialRateEtb: 2150,
    laborRateEtb: 650,
    wastePercent: 10,
    linkedRateKey: 'tilingRateEtb',
  },
  {
    id: 'asm-skirting',
    costCode: '09 30 13',
    name: 'Floor Tile Skirting (10cm)',
    trade: 'Finishes',
    unit: 'm',
    materialRateEtb: 330,
    laborRateEtb: 150,
    wastePercent: 8,
    linkedRateKey: 'skirtingRateEtb',
  },
  {
    id: 'asm-paint',
    costCode: '09 91 00',
    name: 'Interior Emulsion Paint (3 Coats)',
    trade: 'Finishes',
    unit: 'm²',
    materialRateEtb: 240,
    laborRateEtb: 180,
    wastePercent: 5,
    linkedRateKey: 'paintingRateEtb',
  },
];

export const DEFAULT_PROPOSAL: ProposalConfig = {
  companyName: 'FEYSEL Engineering & Construction',
  companyAddress: 'Addis Ababa, Ethiopia',
  companyPhone: '+251 11 000 0000',
  companyEmail: 'bids@feyselcad.local',
  clientName: 'Client / Project Owner',
  clientAttention: 'Project Manager',
  projectLocation: 'Project Site',
  bidDueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  validityDays: 30,
  overheadPercent: 10,
  profitPercent: 12,
  contingencyPercent: 5,
  taxPercent: 15,
  scopeSummary:
    'Supply of labor, materials, equipment, and supervision for structural concrete, reinforcement steel, masonry blockwork, roofing, and architectural finishes measured from the issued drawing set.',
  inclusions:
    '• Setting out and quality control testing\n• All temporary formwork, shoring, and scaffolding\n• Cutting, bending, and placing of reinforcement steel per Bar Bending Schedule\n• Site cleanup upon completion of work packages',
  exclusions:
    '• Rock excavation and dewatering below water table\n• External municipal utility hookups and permit fees\n• Owner-furnished fixtures and specialty equipment\n• Price escalation beyond proposal validity period',
  paymentTerms:
    '30% advance upon contract signing; monthly interim certificates payable within 14 calendar days; 5% retention released after defects liability period.',
};

export const DEFAULT_OPENTAKEOFF_STATE: OpenTakeoffWorkspaceState = {
  unitSystem: 'metric',
  assemblies: DEFAULT_ASSEMBLIES,
  addenda: [],
  changeOrders: [],
  notePins: [],
  rfis: [],
  proposal: DEFAULT_PROPOSAL,
  ackedReadinessIds: [],
};

const STORAGE_KEY = 'feysel_cad_opentakeoff_state_v1';

export function loadOpenTakeoffState(): OpenTakeoffWorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_OPENTAKEOFF_STATE;
    const parsed = JSON.parse(raw) as Partial<OpenTakeoffWorkspaceState>;
    return {
      unitSystem: parsed.unitSystem === 'imperial' ? 'imperial' : 'metric',
      assemblies:
        Array.isArray(parsed.assemblies) && parsed.assemblies.length > 0
          ? parsed.assemblies
          : DEFAULT_ASSEMBLIES,
      addenda: Array.isArray(parsed.addenda) ? parsed.addenda : [],
      changeOrders: Array.isArray(parsed.changeOrders) ? parsed.changeOrders : [],
      notePins: Array.isArray(parsed.notePins) ? parsed.notePins : [],
      rfis: Array.isArray(parsed.rfis) ? parsed.rfis : [],
      proposal: { ...DEFAULT_PROPOSAL, ...(parsed.proposal || {}) },
      ackedReadinessIds: Array.isArray(parsed.ackedReadinessIds)
        ? parsed.ackedReadinessIds
        : [],
    };
  } catch {
    return DEFAULT_OPENTAKEOFF_STATE;
  }
}

export function saveOpenTakeoffState(state: OpenTakeoffWorkspaceState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota failures
  }
}

export function syncAssembliesWithRates(
  assemblies: EstimateAssembly[],
  rates: BoqRateConfig
): EstimateAssembly[] {
  return assemblies.map((asm) => {
    if (!asm.linkedRateKey) return asm;
    const currentTotal = asm.materialRateEtb + asm.laborRateEtb;
    const boqRate = rates[asm.linkedRateKey] ?? DEFAULT_BOQ_RATES[asm.linkedRateKey];
    if (Math.abs(currentTotal - boqRate) < 0.01) return asm;
    const ratio = currentTotal > 0 ? asm.materialRateEtb / currentTotal : 0.75;
    const materialRateEtb = Math.round(boqRate * ratio);
    return {
      ...asm,
      materialRateEtb,
      laborRateEtb: Math.max(0, Math.round(boqRate - materialRateEtb)),
    };
  });
}

// --- Unit conversion helpers (Metric <-> Imperial) ---
export const M_TO_FT = 3.28084;
export const M2_TO_SF = 10.7639;
export const M3_TO_CY = 1.30795;
export const KG_TO_LB = 2.20462;

export function formatLengthUnit(meters: number, system: UnitSystem, digits = 2): string {
  if (system === 'imperial') return `${(meters * M_TO_FT).toFixed(digits)} ft`;
  return `${meters.toFixed(digits)} m`;
}

export function formatAreaUnit(m2: number, system: UnitSystem, digits = 2): string {
  if (system === 'imperial') return `${(m2 * M2_TO_SF).toFixed(digits)} sf`;
  return `${m2.toFixed(digits)} m²`;
}

export function formatVolumeUnit(m3: number, system: UnitSystem, digits = 2): string {
  if (system === 'imperial') return `${(m3 * M3_TO_CY).toFixed(digits)} cy`;
  return `${m3.toFixed(digits)} m³`;
}

export function formatWeightUnit(kg: number, system: UnitSystem, digits = 1): string {
  if (system === 'imperial') return `${(kg * KG_TO_LB).toFixed(digits)} lb`;
  return `${kg.toFixed(digits)} kg`;
}

export function formatMoney(amount: number): string {
  return `${Math.round(amount).toLocaleString()} ETB`;
}

// --- Automated Bid Readiness Audit (inspired by OpenTakeoff ReadinessPanel.jsx) ---
export function computeBidReadinessChecks(params: {
  sheets: PlanSheet[];
  items: TakeoffItem[];
  parsedElements: ParsedElementSpec[];
  rebarEntries: RebarEntry[];
  classifications: TakeoffClassification[];
  boq: EurocodeBoqCalculation;
  addenda: AddendumRecord[];
  notePins: SheetNotePin[];
}): BidReadinessCheck[] {
  const { sheets, items, parsedElements, rebarEntries, boq, addenda, notePins } = params;
  const checks: BidReadinessCheck[] = [];

  if (sheets.length === 0) {
    checks.push({
      id: 'no-sheets',
      severity: 'blocking',
      label: 'No drawing sheets loaded',
      detail: 'Upload a CAD/PDF drawing or load the sample plan to start measuring.',
      actionLabel: 'Load Sample',
      target: { kind: 'sample' },
    });
    return checks;
  }

  const uncalibrated = sheets.filter((s) => !s.pixelsPerMeter || s.pixelsPerMeter <= 0);
  if (uncalibrated.length > 0) {
    checks.push({
      id: 'uncalibrated-sheets',
      severity: 'blocking',
      label: 'Uncalibrated drawing sheets',
      detail: uncalibrated.map((s) => s.sheetCode || s.title).join(', '),
      count: uncalibrated.length,
      actionLabel: 'Calibrate',
      target: { kind: 'sheet', sheetId: uncalibrated[0].id },
    });
  }

  if (items.length === 0) {
    checks.push({
      id: 'no-items',
      severity: 'blocking',
      label: 'No traced takeoff items yet',
      detail: 'Measure polygons, walls, beams, or counts on the drawing canvas.',
      actionLabel: 'Go to Drafting',
      target: { kind: 'mode', mode: 'drafting' },
    });
  }

  const unackedAddenda = addenda.filter(
    (a) => a.phase === 'bidding' && !a.acknowledged
  );
  if (unackedAddenda.length > 0) {
    checks.push({
      id: 'unacked-addenda',
      severity: 'blocking',
      label: 'Unacknowledged bidding addenda',
      detail: unackedAddenda.map((a) => `Add. #${a.number}`).join(', '),
      count: unackedAddenda.length,
      actionLabel: 'Review Addenda',
      target: { kind: 'estimate-tab', tab: 'addenda' },
    });
  }

  const unpricedAddenda = addenda.filter(
    (a) => a.phase === 'bidding' && !a.priced && a.moneyState !== 'no_cost_impact'
  );
  if (unpricedAddenda.length > 0) {
    checks.push({
      id: 'unpriced-addenda',
      severity: 'warning',
      label: 'Addenda not yet priced',
      detail: unpricedAddenda.map((a) => `Add. #${a.number}: ${a.title}`).join(' · '),
      count: unpricedAddenda.length,
      actionLabel: 'Open Addenda',
      target: { kind: 'estimate-tab', tab: 'addenda' },
    });
  }

  const zeroRateLines = boq.summaryLines.filter(
    (line) => line.quantity > 0 && line.unitRateEtb <= 0
  );
  if (zeroRateLines.length > 0) {
    checks.push({
      id: 'zero-rate-boq',
      severity: 'warning',
      label: 'BOQ lines with zero unit rate',
      detail: zeroRateLines.map((l) => l.description).slice(0, 3).join(', '),
      count: zeroRateLines.length,
      actionLabel: 'Edit Rates',
      target: { kind: 'estimate-tab', tab: 'assemblies' },
    });
  }

  const rcItems = items.filter((it) => isRcDetailComponentType(it.componentType));
  if (rcItems.length > 0 && rebarEntries.length === 0) {
    checks.push({
      id: 'missing-rebar',
      severity: 'warning',
      label: 'RC members missing Bar Schedule rows',
      detail: `${rcItems.length} traced RC member${rcItems.length === 1 ? '' : 's'} with no BBS entries yet.`,
      count: rcItems.length,
      actionLabel: 'Open BBS',
      target: { kind: 'mode', mode: 'bar-schedule' },
    });
  }

  const unlinkedMarks = items.filter(
    (it) =>
      it.memberMark &&
      it.memberMark.trim().length > 0 &&
      !it.linkedElementId &&
      parsedElements.some(
        (el) => el.mark.trim().toUpperCase() === it.memberMark!.trim().toUpperCase()
      )
  );
  if (unlinkedMarks.length > 0) {
    checks.push({
      id: 'unlinked-specs',
      severity: 'warning',
      label: 'Member marks match unlinked Specs',
      detail: `${unlinkedMarks.length} item${unlinkedMarks.length === 1 ? '' : 's'} can be linked to schedule specs.`,
      count: unlinkedMarks.length,
      actionLabel: 'Open Takeoff',
      target: { kind: 'mode', mode: 'takeoff' },
    });
  }

  const openRfiPins = notePins.filter((p) => p.status === 'rfi');
  if (openRfiPins.length > 0) {
    checks.push({
      id: 'open-rfi-pins',
      severity: 'warning',
      label: 'Open RFI callouts on drawings',
      detail: openRfiPins.map((p) => `${p.tag} ${p.title}`).slice(0, 3).join(', '),
      count: openRfiPins.length,
      actionLabel: 'View Notes',
      target: { kind: 'estimate-tab', tab: 'notes' },
    });
  }

  return checks;
}

export interface ProposalPricingBreakdown {
  baseBoqEtb: number;
  addendaDeltaEtb: number;
  approvedChangesEtb: number;
  directCostEtb: number;
  overheadEtb: number;
  profitEtb: number;
  contingencyEtb: number;
  subtotalBeforeTaxEtb: number;
  taxEtb: number;
  grandTotalEtb: number;
}

export function computeProposalBreakdown(
  baseBoqEtb: number,
  proposal: ProposalConfig,
  addenda: AddendumRecord[],
  changeOrders: ChangeOrderRecord[]
): ProposalPricingBreakdown {
  const addendaDeltaEtb = addenda
    .filter((a) => a.moneyState !== 'no_cost_impact')
    .reduce((sum, a) => sum + (Number.isFinite(a.costDeltaEtb) ? a.costDeltaEtb : 0), 0);

  const approvedChangesEtb = changeOrders
    .filter((c) => c.status === 'approved')
    .reduce((sum, c) => sum + (Number.isFinite(c.costDeltaEtb) ? c.costDeltaEtb : 0), 0);

  const directCostEtb = baseBoqEtb + addendaDeltaEtb + approvedChangesEtb;
  const overheadEtb = directCostEtb * (proposal.overheadPercent / 100);
  const profitEtb = (directCostEtb + overheadEtb) * (proposal.profitPercent / 100);
  const contingencyEtb = directCostEtb * (proposal.contingencyPercent / 100);
  const subtotalBeforeTaxEtb = directCostEtb + overheadEtb + profitEtb + contingencyEtb;
  const taxEtb = subtotalBeforeTaxEtb * (proposal.taxPercent / 100);
  const grandTotalEtb = subtotalBeforeTaxEtb + taxEtb;

  return {
    baseBoqEtb,
    addendaDeltaEtb,
    approvedChangesEtb,
    directCostEtb,
    overheadEtb,
    profitEtb,
    contingencyEtb,
    subtotalBeforeTaxEtb,
    taxEtb,
    grandTotalEtb,
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadPrintableProposalHtml(params: {
  projectName: string;
  proposal: ProposalConfig;
  boq: EurocodeBoqCalculation;
  breakdown: ProposalPricingBreakdown;
  addenda: AddendumRecord[];
}): void {
  const { projectName, proposal, boq, breakdown, addenda } = params;
  const rowsHtml = boq.summaryLines
    .map(
      (line) => `
        <tr>
          <td>${escapeHtml(line.itemNo)}</td>
          <td>${escapeHtml(line.description)}<div class="sub">${escapeHtml(line.division)}</div></td>
          <td class="num">${line.quantity.toFixed(2)} ${escapeHtml(line.unit)}</td>
          <td class="num">${Math.round(line.unitRateEtb).toLocaleString()}</td>
          <td class="num"><strong>${Math.round(line.totalAmountEtb).toLocaleString()}</strong></td>
        </tr>`
    )
    .join('');

  const addendaHtml =
    addenda.length > 0
      ? `<h3>Acknowledged Addenda</h3><ul>${addenda
          .map(
            (a) =>
              `<li>Addendum #${a.number} (${escapeHtml(a.receivedDate)}) — ${escapeHtml(
                a.title
              )} [${a.acknowledged ? 'Acknowledged' : 'Pending'}]</li>`
          )
          .join('')}</ul>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Bid Proposal — ${escapeHtml(projectName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 40px auto; max-width: 840px; padding: 0 24px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { margin: 0 0 4px 0; font-size: 22px; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin: 24px 0 8px; }
    h3 { font-size: 13px; margin: 16px 0 6px; color: #1e293b; }
    .meta { font-size: 12px; color: #475569; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 6px; text-align: left; }
    th { background: #f8fafc; font-weight: 600; color: #475569; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .sub { font-size: 10px; color: #64748b; }
    .totals { width: 320px; margin-left: auto; margin-top: 16px; font-size: 12px; }
    .totals tr.grand td { border-top: 2px solid #0f172a; font-size: 14px; font-weight: 700; padding-top: 10px; }
    pre { white-space: pre-wrap; font-family: inherit; font-size: 12px; background: #f8fafc; padding: 10px 12px; border-radius: 6px; border: 1px solid #e2e8f0; margin: 0; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(proposal.companyName)}</h1>
      <div class="meta">${escapeHtml(proposal.companyAddress)} · ${escapeHtml(proposal.companyPhone)} · ${escapeHtml(proposal.companyEmail)}</div>
    </div>
    <div style="text-align:right">
      <div style="font-weight:700;color:#2563eb;font-size:13px;">COMMERCIAL PROPOSAL</div>
      <div class="meta">Project: ${escapeHtml(projectName)}</div>
      <div class="meta">Bid Due: ${escapeHtml(proposal.bidDueDate)} · Valid ${proposal.validityDays} days</div>
    </div>
  </header>

  <div class="grid">
    <div>
      <h2>Prepared For</h2>
      <div><strong>${escapeHtml(proposal.clientName)}</strong></div>
      <div class="meta">Attn: ${escapeHtml(proposal.clientAttention)}</div>
      <div class="meta">Location: ${escapeHtml(proposal.projectLocation)}</div>
    </div>
    <div>
      <h2>Scope Summary</h2>
      <div style="font-size:12px;color:#334155;">${escapeHtml(proposal.scopeSummary)}</div>
    </div>
  </div>

  <h2>Bill of Quantities Summary</h2>
  <table>
    <thead>
      <tr><th>No.</th><th>Description</th><th class="num">Qty</th><th class="num">Rate (ETB)</th><th class="num">Amount (ETB)</th></tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="5">No priced BOQ items yet.</td></tr>'}</tbody>
  </table>

  <table class="totals">
    <tr><td>Direct Construction Cost</td><td class="num">${Math.round(breakdown.directCostEtb).toLocaleString()} ETB</td></tr>
    <tr><td>Overhead (${proposal.overheadPercent}%)</td><td class="num">${Math.round(breakdown.overheadEtb).toLocaleString()} ETB</td></tr>
    <tr><td>Profit (${proposal.profitPercent}%)</td><td class="num">${Math.round(breakdown.profitEtb).toLocaleString()} ETB</td></tr>
    <tr><td>Contingency (${proposal.contingencyPercent}%)</td><td class="num">${Math.round(breakdown.contingencyEtb).toLocaleString()} ETB</td></tr>
    <tr><td>VAT / Tax (${proposal.taxPercent}%)</td><td class="num">${Math.round(breakdown.taxEtb).toLocaleString()} ETB</td></tr>
    <tr class="grand"><td>Total Bid Price</td><td class="num">${Math.round(breakdown.grandTotalEtb).toLocaleString()} ETB</td></tr>
  </table>

  ${addendaHtml}

  <div class="grid" style="margin-top:24px;">
    <div><h3>Inclusions</h3><pre>${escapeHtml(proposal.inclusions)}</pre></div>
    <div><h3>Exclusions</h3><pre>${escapeHtml(proposal.exclusions)}</pre></div>
  </div>

  <h3>Payment Terms</h3>
  <pre>${escapeHtml(proposal.paymentTerms)}</pre>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, '_')}_Proposal.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
