import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeSectionProperties,
  EtabsLibraryState,
  MaterialCategory,
  MemberElementKind,
  memberKindLabel,
  MemberSection,
  MemberShape,
  StructuralMaterial,
} from '../types/etabs';
import { HcbThicknessCm } from '../types/takeoff';

export type EtabsDefineTab = 'materials' | 'sections';

interface EtabsDefineModalProps {
  isOpen: boolean;
  initialTab: EtabsDefineTab;
  initialSectionId?: string | null;
  library: EtabsLibraryState;
  onChangeLibrary: (next: EtabsLibraryState) => void;
  onUseAndDrawSection: (section: MemberSection) => void;
  onClose: () => void;
}

const ELEMENT_FILTER_OPTIONS: Array<{ id: 'all' | 'column' | 'beam' | 'slab' | 'wall' | 'footing'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'column', label: 'Column' },
  { id: 'beam', label: 'Beam' },
  { id: 'slab', label: 'Slab' },
  { id: 'wall', label: 'Wall' },
  { id: 'footing', label: 'Footing' },
];

const MATERIAL_COLORS = ['#64748B', '#475569', '#2563EB', '#DC2626', '#EA580C', '#0F766E', '#0284C7', '#7C3AED'];

function matchesFilter(
  kind: MemberElementKind,
  filter: 'all' | 'column' | 'beam' | 'slab' | 'wall' | 'footing'
): boolean {
  if (filter === 'all') return true;
  if (filter === 'beam') {
    return (
      kind === 'beam' ||
      kind === 'grade-beam' ||
      kind === 'intermediate-beam' ||
      kind === 'top-tie-beam'
    );
  }
  return kind === filter;
}

function SectionPreviewSvg({
  section,
  material,
}: {
  section: MemberSection;
  material: StructuralMaterial | undefined;
}) {
  const stroke = section.color || '#38BDF8';
  const fill = material?.color ? `${material.color}40` : 'rgba(56, 189, 248, 0.16)';

  if (section.elementKind === 'column' && section.shape === 'circular') {
    const r = 46;
    const cx = 84;
    const cy = 62;
    const coverR = 37;
    const bars = Array.from({ length: 8 }, (_, idx) => {
      const angle = (idx * Math.PI * 2) / 8;
      return { x: cx + Math.cos(angle) * coverR, y: cy + Math.sin(angle) * coverR };
    });
    return (
      <svg viewBox="0 0 168 128" className="w-full h-32">
        <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth="2.5" />
        <circle cx={cx} cy={cy} r={coverR} fill="none" stroke="#94A3B8" strokeWidth="1.2" strokeDasharray="3 2" />
        {bars.map((b, i) => (
          <circle key={i} cx={b.x} cy={b.y} r={3.2} fill="#F87171" />
        ))}
        <text x={cx} y={122} textAnchor="middle" fill="#CBD5E1" fontSize="10" className="font-mono-tabular">
          Ø{section.widthMm} mm
        </text>
      </svg>
    );
  }

  if (section.elementKind === 'slab') {
    const thickPx = Math.max(20, Math.min(54, (section.thicknessMm / 250) * 52));
    const y0 = 62 - thickPx / 2;
    return (
      <svg viewBox="0 0 168 128" className="w-full h-32">
        <rect x="20" y={y0} width="128" height={thickPx} fill={fill} stroke={stroke} strokeWidth="2.2" />
        <line x1="26" y1={y0 + thickPx - 8} x2="142" y2={y0 + thickPx - 8} stroke="#F87171" strokeWidth="2" />
        <line x1="26" y1={y0 + 8} x2="142" y2={y0 + 8} stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 3" />
        <text x="84" y="120" textAnchor="middle" fill="#CBD5E1" fontSize="10" className="font-mono-tabular">
          t = {section.thicknessMm} mm
        </text>
      </svg>
    );
  }

  if (section.elementKind === 'wall') {
    const wPx = Math.max(18, Math.min(48, (section.thicknessMm / 250) * 44));
    const x0 = 84 - wPx / 2;
    return (
      <svg viewBox="0 0 168 128" className="w-full h-32">
        <rect x={x0} y="16" width={wPx} height="86" fill={fill} stroke={stroke} strokeWidth="2.2" />
        <line x1={x0} y1="44" x2={x0 + wPx} y2="44" stroke="#94A3B8" strokeWidth="1" opacity="0.6" />
        <line x1={x0} y1="72" x2={x0 + wPx} y2="72" stroke="#94A3B8" strokeWidth="1" opacity="0.6" />
        <text x="84" y="120" textAnchor="middle" fill="#CBD5E1" fontSize="10" className="font-mono-tabular">
          {section.thicknessMm} mm × {(section.depthMm / 1000).toFixed(2)} m
        </text>
      </svg>
    );
  }

  if (section.elementKind === 'footing') {
    return (
      <svg viewBox="0 0 168 128" className="w-full h-32">
        <rect x="26" y="64" width="116" height="32" rx="1" fill={fill} stroke={stroke} strokeWidth="2.2" />
        <rect x="70" y="24" width="28" height="40" fill="rgba(148,163,184,0.22)" stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="34" y1="88" x2="134" y2="88" stroke="#F87171" strokeWidth="2.2" />
        <text x="84" y="114" textAnchor="middle" fill="#CBD5E1" fontSize="9.5" className="font-mono-tabular">
          {section.widthMm}×{section.depthMm} · t={section.thicknessMm} mm
        </text>
      </svg>
    );
  }

  // Rectangular column or beam
  const b = Math.max(50, section.widthMm);
  const h = Math.max(50, section.elementKind === 'column' ? section.thicknessMm : section.depthMm);
  const scale = Math.min(92 / b, 76 / h);
  const rw = Math.max(26, b * scale);
  const rh = Math.max(26, h * scale);
  const rx = 84 - rw / 2;
  const ry = 56 - rh / 2;
  const inset = 7;

  return (
    <svg viewBox="0 0 168 128" className="w-full h-32">
      <rect x={rx} y={ry} width={rw} height={rh} fill={fill} stroke={stroke} strokeWidth="2.5" />
      <rect
        x={rx + inset}
        y={ry + inset}
        width={Math.max(8, rw - inset * 2)}
        height={Math.max(8, rh - inset * 2)}
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1.2"
      />
      {[
        [rx + inset + 1, ry + inset + 1],
        [rx + rw - inset - 1, ry + inset + 1],
        [rx + inset + 1, ry + rh - inset - 1],
        [rx + rw - inset - 1, ry + rh - inset - 1],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={3} fill="#F87171" />
      ))}
      <text x="84" y="120" textAnchor="middle" fill="#CBD5E1" fontSize="10" className="font-mono-tabular">
        {b} × {h} mm
      </text>
    </svg>
  );
}

export const EtabsDefineModal: React.FC<EtabsDefineModalProps> = ({
  isOpen,
  initialTab,
  initialSectionId,
  library,
  onChangeLibrary,
  onUseAndDrawSection,
  onClose,
}) => {
  const [tab, setTab] = useState<EtabsDefineTab>(initialTab);
  const [sectionFilter, setSectionFilter] = useState<'all' | 'column' | 'beam' | 'slab' | 'wall' | 'footing'>('all');
  const [selectedMatId, setSelectedMatId] = useState<string>(library.materials[0]?.id || '');
  const [selectedSecId, setSelectedSecId] = useState<string>(
    initialSectionId || library.sections[0]?.id || ''
  );

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    if (initialSectionId && library.sections.some((s) => s.id === initialSectionId)) {
      setSelectedSecId(initialSectionId);
    } else if (!library.sections.some((s) => s.id === selectedSecId)) {
      setSelectedSecId(library.sections[0]?.id || '');
    }
    if (!library.materials.some((m) => m.id === selectedMatId)) {
      setSelectedMatId(library.materials[0]?.id || '');
    }
  }, [isOpen, initialTab, initialSectionId, library.materials, library.sections, selectedMatId, selectedSecId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredSections = useMemo(
    () => library.sections.filter((s) => matchesFilter(s.elementKind, sectionFilter)),
    [library.sections, sectionFilter]
  );

  const selectedMaterial = useMemo(
    () => library.materials.find((m) => m.id === selectedMatId) || library.materials[0],
    [library.materials, selectedMatId]
  );

  const selectedSection = useMemo(
    () => library.sections.find((s) => s.id === selectedSecId) || library.sections[0],
    [library.sections, selectedSecId]
  );

  const selectedSectionMaterial = useMemo(
    () =>
      selectedSection
        ? library.materials.find((m) => m.id === selectedSection.materialId) || library.materials[0]
        : undefined,
    [library.materials, selectedSection]
  );

  const sectionProps = useMemo(
    () =>
      selectedSection
        ? computeSectionProperties(selectedSection, selectedSectionMaterial)
        : null,
    [selectedSection, selectedSectionMaterial]
  );

  if (!isOpen) return null;

  const updateMaterial = (id: string, patch: Partial<StructuralMaterial>) => {
    onChangeLibrary({
      ...library,
      materials: library.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  };

  const addMaterial = () => {
    const newMat: StructuralMaterial = {
      id: `mat-${Date.now()}`,
      name: `C${25 + library.materials.length * 5}`,
      category: 'concrete',
      unitWeightKnM3: 25,
      elasticModulusGpa: 31,
      strengthMpa: 25,
      poissonRatio: 0.2,
      color: MATERIAL_COLORS[library.materials.length % MATERIAL_COLORS.length],
    };
    onChangeLibrary({ ...library, materials: [...library.materials, newMat] });
    setSelectedMatId(newMat.id);
  };

  const duplicateMaterial = (mat: StructuralMaterial) => {
    const copy: StructuralMaterial = {
      ...mat,
      id: `mat-${Date.now()}`,
      name: `${mat.name} Copy`,
    };
    onChangeLibrary({ ...library, materials: [...library.materials, copy] });
    setSelectedMatId(copy.id);
  };

  const deleteMaterial = (id: string) => {
    if (library.materials.length <= 1) return;
    const remaining = library.materials.filter((m) => m.id !== id);
    const fallbackId = remaining[0].id;
    onChangeLibrary({
      materials: remaining,
      sections: library.sections.map((s) =>
        s.materialId === id ? { ...s, materialId: fallbackId } : s
      ),
    });
    setSelectedMatId(fallbackId);
  };

  const updateSection = (id: string, patch: Partial<MemberSection>) => {
    onChangeLibrary({
      ...library,
      sections: library.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const addSection = (kind: MemberElementKind = sectionFilter === 'all' ? 'column' : sectionFilter === 'beam' ? 'beam' : sectionFilter) => {
    const defaultMat =
      kind === 'wall'
        ? library.materials.find((m) => m.category === 'masonry') || library.materials[0]
        : library.materials.find((m) => m.category === 'concrete') || library.materials[0];

    const newSec: MemberSection =
      kind === 'column'
        ? {
            id: `sec-${Date.now()}`,
            name: `C${library.sections.length + 1} 350×350`,
            markPrefix: 'C',
            elementKind: 'column',
            materialId: defaultMat.id,
            shape: 'rectangular',
            widthMm: 350,
            depthMm: 3000,
            thicknessMm: 350,
            coverMm: 30,
            rebarSummary: '8Ø16, Ø8@150 links',
            color: '#DC2626',
          }
        : kind === 'slab'
        ? {
            id: `sec-${Date.now()}`,
            name: `S${180} Slab`,
            markPrefix: 'S',
            elementKind: 'slab',
            materialId: defaultMat.id,
            shape: 'slab',
            widthMm: 1000,
            depthMm: 180,
            thicknessMm: 180,
            coverMm: 25,
            rebarSummary: 'Ø10@180 B/W',
            color: '#2563EB',
          }
        : kind === 'wall'
        ? {
            id: `sec-${Date.now()}`,
            name: 'W200 Wall',
            markPrefix: 'W',
            elementKind: 'wall',
            materialId: defaultMat.id,
            shape: 'wall',
            widthMm: 200,
            depthMm: 2800,
            thicknessMm: 200,
            hcbThicknessCm: 20,
            coverMm: 0,
            rebarSummary: '20 cm HCB masonry',
            color: '#EA580C',
          }
        : kind === 'footing'
        ? {
            id: `sec-${Date.now()}`,
            name: `F${library.sections.length + 1} 1800×1800×500`,
            markPrefix: 'F',
            elementKind: 'footing',
            materialId: defaultMat.id,
            shape: 'pad-footing',
            widthMm: 1800,
            depthMm: 1800,
            thicknessMm: 500,
            coverMm: 50,
            rebarSummary: 'Ø14@150 B/W',
            color: '#0F766E',
          }
        : {
            id: `sec-${Date.now()}`,
            name: `B${library.sections.length + 1} 300×500`,
            markPrefix: kind === 'grade-beam' ? 'GB' : kind === 'top-tie-beam' ? 'TTB' : kind === 'intermediate-beam' ? 'IB' : 'B',
            elementKind: kind,
            materialId: defaultMat.id,
            shape: 'rectangular',
            widthMm: 300,
            depthMm: 500,
            thicknessMm: 300,
            coverMm: 30,
            rebarSummary: '3Ø16 Top, 4Ø16 Bot, Ø8@150',
            color: '#2563EB',
          };

    onChangeLibrary({ ...library, sections: [...library.sections, newSec] });
    setSelectedSecId(newSec.id);
  };

  const duplicateSection = (sec: MemberSection) => {
    const copy: MemberSection = {
      ...sec,
      id: `sec-${Date.now()}`,
      name: `${sec.name} Copy`,
    };
    onChangeLibrary({ ...library, sections: [...library.sections, copy] });
    setSelectedSecId(copy.id);
  };

  const deleteSection = (id: string) => {
    if (library.sections.length <= 1) return;
    const remaining = library.sections.filter((s) => s.id !== id);
    onChangeLibrary({ ...library, sections: remaining });
    setSelectedSecId(remaining[0].id);
  };

  const inputCls =
    'w-full px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#343B46] rounded text-slate-100 outline-none focus:border-[#3B82F6] transition-colors font-mono-tabular';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[86vh] bg-[#1C2026] border border-[#323842] rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Top Modal Header */}
        <div className="px-5 py-3 bg-[#181B20] border-b border-[#2D333C] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <Layers className="w-4 h-4 text-sky-400" />
              <h2 className="font-display text-sm font-semibold text-white whitespace-nowrap">
                Define Properties
              </h2>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-[#121519] rounded-md border border-[#2A3038]">
              <button
                type="button"
                onClick={() => setTab('materials')}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  tab === 'materials'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Materials ({library.materials.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('sections')}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  tab === 'sections'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Member Sections ({library.sections.length})
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Define Properties"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-[#2A3038] rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {tab === 'materials' ? (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Material List */}
            <div className="w-64 shrink-0 border-r border-[#2D333C] bg-[#171A1F] flex flex-col">
              <div className="p-3 border-b border-[#2A3038]">
                <button
                  type="button"
                  onClick={addMaterial}
                  className="w-full px-3 py-1.5 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Material</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                {library.materials.map((mat) => {
                  const active = mat.id === selectedMaterial?.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => setSelectedMatId(mat.id)}
                      className={`w-full px-3 py-2 rounded text-left flex items-center gap-2.5 transition-colors ${
                        active
                          ? 'bg-[#273244] text-white border border-[#3B82F6]/60'
                          : 'text-slate-300 hover:bg-[#22272F] border border-transparent'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-white/15"
                        style={{ backgroundColor: mat.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{mat.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono-tabular">
                          {mat.category} · {mat.strengthMpa} MPa
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Material Editor */}
            <div className="flex-1 overflow-y-auto p-6">
              {selectedMaterial ? (
                <div className="space-y-5 max-w-xl">
                  <div className="flex items-start justify-between gap-4 border-b border-[#2D333C] pb-4">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-white">
                        {selectedMaterial.name}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Structural material definition used by member sections, self-weight &amp; takeoff specs.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => duplicateMaterial(selectedMaterial)}
                        className="px-2.5 py-1.5 text-xs bg-[#252A32] hover:bg-[#2E3540] text-slate-200 border border-[#363E4A] rounded flex items-center gap-1"
                        title="Duplicate material"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        disabled={library.materials.length <= 1}
                        onClick={() => deleteMaterial(selectedMaterial.id)}
                        className="px-2.5 py-1.5 text-xs bg-[#252A32] hover:bg-red-500/20 text-slate-300 hover:text-red-300 border border-[#363E4A] rounded flex items-center gap-1 disabled:opacity-35"
                        title="Delete material"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Material Name</span>
                      <input
                        type="text"
                        value={selectedMaterial.name}
                        onChange={(e) => updateMaterial(selectedMaterial.id, { name: e.target.value })}
                        className={inputCls}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Material Type</span>
                      <select
                        value={selectedMaterial.category}
                        onChange={(e) =>
                          updateMaterial(selectedMaterial.id, {
                            category: e.target.value as MaterialCategory,
                          })
                        }
                        className={inputCls}
                      >
                        <option value="concrete">Concrete</option>
                        <option value="rebar">Rebar Steel</option>
                        <option value="masonry">Masonry / HCB</option>
                        <option value="steel">Structural Steel</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">
                        Unit Weight γ (kN/m³)
                      </span>
                      <input
                        type="number"
                        step={0.5}
                        min={1}
                        value={selectedMaterial.unitWeightKnM3}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaterial(selectedMaterial.id, { unitWeightKnM3: Math.max(0.1, v) });
                          }
                        }}
                        className={inputCls}
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">
                        Elastic Modulus E (GPa)
                      </span>
                      <input
                        type="number"
                        step={0.5}
                        min={0.5}
                        value={selectedMaterial.elasticModulusGpa}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaterial(selectedMaterial.id, { elasticModulusGpa: Math.max(0.5, v) });
                          }
                        }}
                        className={inputCls}
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">
                        Strength {selectedMaterial.category === 'concrete' || selectedMaterial.category === 'masonry' ? 'fck' : 'fy'} (MPa)
                      </span>
                      <input
                        type="number"
                        step={1}
                        min={1}
                        value={selectedMaterial.strengthMpa}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaterial(selectedMaterial.id, { strengthMpa: Math.max(1, v) });
                          }
                        }}
                        className={inputCls}
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Poisson&apos;s Ratio (ν)</span>
                      <input
                        type="number"
                        step={0.01}
                        min={0.05}
                        max={0.49}
                        value={selectedMaterial.poissonRatio}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaterial(selectedMaterial.id, {
                              poissonRatio: Math.max(0.05, Math.min(0.49, v)),
                            });
                          }
                        }}
                        className={inputCls}
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-slate-400 block">Display Color</span>
                    <div className="flex items-center gap-2">
                      {MATERIAL_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateMaterial(selectedMaterial.id, { color: hex })}
                          className={`w-6 h-6 rounded border transition-transform ${
                            selectedMaterial.color === hex
                              ? 'border-white scale-110'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Set color ${hex}`}
                        />
                      ))}
                    </div>
                  </div>

                  <label className="space-y-1 block">
                    <span className="text-[11px] text-slate-400">Standard / Spec Notes</span>
                    <textarea
                      rows={2}
                      value={selectedMaterial.notes || ''}
                      onChange={(e) => updateMaterial(selectedMaterial.id, { notes: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#343B46] rounded text-slate-100 outline-none focus:border-[#3B82F6] resize-none"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Section List */}
            <div className="w-72 shrink-0 border-r border-[#2D333C] bg-[#171A1F] flex flex-col">
              <div className="p-2.5 border-b border-[#2A3038] space-y-2">
                <button
                  type="button"
                  onClick={() => addSection()}
                  className="w-full px-3 py-1.5 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Member Section</span>
                </button>
                <div className="flex flex-wrap gap-1">
                  {ELEMENT_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSectionFilter(opt.id)}
                      className={`px-2 py-1 text-[10px] font-medium rounded whitespace-nowrap transition-colors ${
                        sectionFilter === opt.id
                          ? 'bg-[#2E3848] text-sky-300 border border-[#3B82F6]/50'
                          : 'bg-[#1D2128] text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                {filteredSections.map((sec) => {
                  const active = sec.id === selectedSection?.id;
                  const mat = library.materials.find((m) => m.id === sec.materialId);
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSelectedSecId(sec.id)}
                      className={`w-full px-3 py-2 rounded text-left flex items-center gap-2.5 transition-colors ${
                        active
                          ? 'bg-[#273244] text-white border border-[#3B82F6]/60'
                          : 'text-slate-300 hover:bg-[#22272F] border border-transparent'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-white/15"
                        style={{ backgroundColor: sec.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{sec.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono-tabular truncate">
                          {memberKindLabel(sec.elementKind)} · {mat?.name || '—'}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredSections.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-8 px-3">
                    No sections in this group yet. Click &quot;New Member Section&quot; above.
                  </p>
                )}
              </div>
            </div>

            {/* Section Editor */}
            <div className="flex-1 overflow-y-auto p-6">
              {selectedSection ? (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-4 border-b border-[#2D333C] pb-4">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-white">
                        {selectedSection.name}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {memberKindLabel(selectedSection.elementKind)} · {selectedSectionMaterial?.name || '—'} · Prefix {selectedSection.markPrefix}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => duplicateSection(selectedSection)}
                        className="px-2.5 py-1.5 text-xs bg-[#252A32] hover:bg-[#2E3540] text-slate-200 border border-[#363E4A] rounded flex items-center gap-1"
                        title="Duplicate member section"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        disabled={library.sections.length <= 1}
                        onClick={() => deleteSection(selectedSection.id)}
                        className="px-2.5 py-1.5 text-xs bg-[#252A32] hover:bg-red-500/20 text-slate-300 hover:text-red-300 border border-[#363E4A] rounded flex items-center gap-1 disabled:opacity-35"
                        title="Delete member section"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUseAndDrawSection(selectedSection)}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <span>Use &amp; Draw</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Preview + Live Engineering Section Properties */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-[#14171C] border border-[#2A3038] rounded-lg p-3">
                    <div className="md:col-span-5 flex items-center justify-center">
                      <SectionPreviewSvg
                        section={selectedSection}
                        material={selectedSectionMaterial}
                      />
                    </div>
                    {sectionProps && (
                      <div className="md:col-span-7 grid grid-cols-2 gap-x-6 gap-y-3 px-2 border-t md:border-t-0 md:border-l border-[#262C35] pt-3 md:pt-0">
                        <div>
                          <div className="text-[10px] text-slate-400">Section Area (A)</div>
                          <div className="text-sm font-mono-tabular font-semibold text-white">
                            {sectionProps.areaCm2.toFixed(0)} cm²
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Self-Weight</div>
                          <div className="text-sm font-mono-tabular font-semibold text-sky-400">
                            {sectionProps.selfWeightLabel}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Inertia Ixx</div>
                          <div className="text-xs font-mono-tabular text-slate-200">
                            {Math.round(sectionProps.ixxCm4).toLocaleString()} cm⁴
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Inertia Iyy</div>
                          <div className="text-xs font-mono-tabular text-slate-200">
                            {Math.round(sectionProps.iyyCm4).toLocaleString()} cm⁴
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section Parameters */}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5">
                    <label className="space-y-1 col-span-2 md:col-span-1">
                      <span className="text-[11px] text-slate-400">Section Name</span>
                      <input
                        type="text"
                        value={selectedSection.name}
                        onChange={(e) => updateSection(selectedSection.id, { name: e.target.value })}
                        className={inputCls}
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Element Type</span>
                      <select
                        value={selectedSection.elementKind}
                        onChange={(e) => {
                          const kind = e.target.value as MemberElementKind;
                          const shape: MemberShape =
                            kind === 'slab'
                              ? 'slab'
                              : kind === 'wall'
                              ? 'wall'
                              : kind === 'footing'
                              ? 'pad-footing'
                              : 'rectangular';
                          updateSection(selectedSection.id, { elementKind: kind, shape });
                        }}
                        className={inputCls}
                      >
                        <option value="column">Column</option>
                        <option value="grade-beam">Grade Beam</option>
                        <option value="beam">Floor Beam</option>
                        <option value="intermediate-beam">Intermediate Beam</option>
                        <option value="top-tie-beam">Top Tie Beam</option>
                        <option value="slab">Slab</option>
                        <option value="wall">HCB Wall</option>
                        <option value="footing">Pad Footing</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Assigned Material</span>
                      <select
                        value={selectedSection.materialId}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { materialId: e.target.value })
                        }
                        className={inputCls}
                      >
                        {library.materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.strengthMpa} MPa)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Mark Prefix</span>
                      <input
                        type="text"
                        value={selectedSection.markPrefix}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { markPrefix: e.target.value.slice(0, 6) || 'M' })
                        }
                        className={inputCls}
                      />
                    </label>

                    {selectedSection.elementKind === 'column' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Column Shape</span>
                        <select
                          value={selectedSection.shape}
                          onChange={(e) =>
                            updateSection(selectedSection.id, { shape: e.target.value as MemberShape })
                          }
                          className={inputCls}
                        >
                          <option value="rectangular">Rectangular</option>
                          <option value="circular">Circular</option>
                        </select>
                      </label>
                    )}

                    {selectedSection.elementKind !== 'slab' && selectedSection.elementKind !== 'wall' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">
                          {selectedSection.shape === 'circular' ? 'Diameter Ø (mm)' : 'Width b (mm)'}
                        </span>
                        <input
                          type="number"
                          step={25}
                          min={50}
                          value={selectedSection.widthMm}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              updateSection(selectedSection.id, { widthMm: Math.max(50, v) });
                            }
                          }}
                          className={inputCls}
                        />
                      </label>
                    )}

                    {selectedSection.elementKind === 'column' && selectedSection.shape !== 'circular' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Side t (mm)</span>
                        <input
                          type="number"
                          step={25}
                          min={50}
                          value={selectedSection.thicknessMm}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              updateSection(selectedSection.id, { thicknessMm: Math.max(50, v) });
                            }
                          }}
                          className={inputCls}
                        />
                      </label>
                    )}

                    {(selectedSection.elementKind === 'slab' || selectedSection.elementKind === 'footing') && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Thickness t (mm)</span>
                        <input
                          type="number"
                          step={25}
                          min={50}
                          value={selectedSection.thicknessMm}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              updateSection(selectedSection.id, { thicknessMm: Math.max(50, v) });
                            }
                          }}
                          className={inputCls}
                        />
                      </label>
                    )}

                    {selectedSection.elementKind === 'wall' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Wall Thickness (cm)</span>
                        <select
                          value={selectedSection.hcbThicknessCm ?? 20}
                          onChange={(e) => {
                            const cm = Number(e.target.value) as HcbThicknessCm;
                            updateSection(selectedSection.id, {
                              hcbThicknessCm: cm,
                              thicknessMm: cm * 10,
                              widthMm: cm * 10,
                            });
                          }}
                          className={inputCls}
                        >
                          <option value={20}>20 cm (200 mm)</option>
                          <option value={15}>15 cm (150 mm)</option>
                          <option value={10}>10 cm (100 mm)</option>
                        </select>
                      </label>
                    )}

                    {selectedSection.elementKind !== 'slab' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">
                          {selectedSection.elementKind === 'column' || selectedSection.elementKind === 'wall'
                            ? 'Story Height H (mm)'
                            : selectedSection.elementKind === 'footing'
                            ? 'Length L (mm)'
                            : 'Depth h (mm)'}
                        </span>
                        <input
                          type="number"
                          step={50}
                          min={100}
                          value={selectedSection.depthMm}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              updateSection(selectedSection.id, { depthMm: Math.max(100, v) });
                            }
                          }}
                          className={inputCls}
                        />
                      </label>
                    )}

                    {selectedSection.elementKind !== 'wall' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Cover c (mm)</span>
                        <input
                          type="number"
                          step={5}
                          min={15}
                          max={100}
                          value={selectedSection.coverMm}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              updateSection(selectedSection.id, { coverMm: Math.max(15, Math.min(100, v)) });
                            }
                          }}
                          className={inputCls}
                        />
                      </label>
                    )}

                    <label className="space-y-1 col-span-2 md:col-span-2">
                      <span className="text-[11px] text-slate-400">Reinforcement / Spec Note</span>
                      <input
                        type="text"
                        value={selectedSection.rebarSummary}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { rebarSummary: e.target.value })
                        }
                        className={inputCls}
                      />
                    </label>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#181B20] border-t border-[#2D333C] flex items-center justify-between text-[11px] text-slate-400 shrink-0">
          <span>Changes are saved automatically and applied to newly drawn ETABS elements.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#2A3038] hover:bg-[#343C46] text-white rounded transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
