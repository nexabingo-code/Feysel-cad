import React, { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Link2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  COMPONENT_PRESETS,
  ParsedElementSpec,
  PlanSheet,
  StructuralComponentType,
  TakeoffItem,
} from '../types/takeoff';

interface ElementsLibraryTabProps {
  activeSheet: PlanSheet | null;
  parsedElements: ParsedElementSpec[];
  selectedItem: TakeoffItem | null;
  onAddParsedElement: (spec: Omit<ParsedElementSpec, 'id'>) => void;
  onSeedStandardSpecs: () => void;
  onUpdateParsedElement: (id: string, patch: Partial<ParsedElementSpec>) => void;
  onDeleteParsedElement: (id: string) => void;
  onLinkToSelectedItem: (spec: ParsedElementSpec) => void;
  onAutoLinkAllByMark: () => number;
}

export const ElementsLibraryTab: React.FC<ElementsLibraryTabProps> = ({
  activeSheet,
  parsedElements,
  selectedItem,
  onAddParsedElement,
  onSeedStandardSpecs,
  onUpdateParsedElement,
  onDeleteParsedElement,
  onLinkToSelectedItem,
  onAutoLinkAllByMark,
}) => {
  const [query, setQuery] = useState('');
  const [linkStatusMsg, setLinkStatusMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!query.trim()) return parsedElements;
    const q = query.toLowerCase();
    return parsedElements.filter(
      (el) =>
        el.mark.toLowerCase().includes(q) ||
        el.materialSpec.toLowerCase().includes(q) ||
        el.reinforcement.summary.toLowerCase().includes(q) ||
        el.memberType.toLowerCase().includes(q)
    );
  }, [parsedElements, query]);

  const handleAutoLinkAll = () => {
    const count = onAutoLinkAllByMark();
    setLinkStatusMsg(
      count > 0
        ? `Linked ${count} traced element${count === 1 ? '' : 's'} by matching Member Mark.`
        : 'No traced items on the sheet matched Marks in the library.'
    );
    setTimeout(() => setLinkStatusMsg(null), 3500);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Member Specs Action Header */}
      <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Member Specs & Schedule Library
            </h3>
            <p className="text-[11px] text-slate-500">
              Define structural marks (C1, F1, FB1, D1) once and link to traced CAD members
            </p>
          </div>
          <button
            type="button"
            title="Add member spec"
            onClick={() =>
              onAddParsedElement({
                sheetId: activeSheet?.id,
                mark: `C${parsedElements.length + 1}`,
                memberType: 'column',
                widthMm: 300,
                depthMm: 3000,
                thicknessMm: 300,
                reinforcement: {
                  mainBars: '8Φ16',
                  stirrups: 'Φ8 c/c 150mm',
                  summary: '8Φ16 · Φ8 c/c 150mm',
                },
                concreteGrade: 'C25/30',
                materialSpec: 'C25/30 RC',
              })
            }
            className="px-2 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Spec</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter mark (C1, F1, FB1) or rebar..."
              className="w-full pl-8 pr-2 py-1 text-xs border border-slate-200 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={onSeedStandardSpecs}
            className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap shrink-0"
            title="Populate typical Eurocode 2 column, footing, beam, slab, and opening marks"
          >
            <BookOpenCheck className="w-3 h-3" />
            <span>EC2 Templates</span>
          </button>
          {parsedElements.length > 0 && (
            <button
              type="button"
              onClick={handleAutoLinkAll}
              className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap shrink-0"
              title="Match all traced plan items with specs sharing the same Member Mark"
            >
              <Link2 className="w-3 h-3" />
              <span>Auto-Link</span>
            </button>
          )}
        </div>

        {linkStatusMsg && (
          <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
            {linkStatusMsg}
          </div>
        )}
      </div>

      {/* Specs List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-xs font-medium text-slate-600">
              {parsedElements.length === 0
                ? 'No member specifications defined yet.'
                : 'No member specs match your filter.'}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Click Add Spec to define a column, footing, beam, slab, or opening mark from your drawing schedule, or load standard Eurocode 2 templates.
            </p>
            {parsedElements.length === 0 && (
              <button
                type="button"
                onClick={onSeedStandardSpecs}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5"
              >
                <BookOpenCheck className="w-3.5 h-3.5 text-blue-600" />
                <span>Load Typical EC2 Specs</span>
              </button>
            )}
          </div>
        ) : (
          filtered.map((spec) => (
            <div key={spec.id} className="p-3 bg-white hover:bg-slate-50/70 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={spec.mark}
                    onChange={(e) => onUpdateParsedElement(spec.id, { mark: e.target.value })}
                    aria-label="Member Mark"
                    className="w-16 px-1.5 py-0.5 text-xs font-mono-tabular font-bold uppercase border border-slate-300 rounded bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                  />
                  <select
                    value={spec.memberType}
                    onChange={(e) =>
                      onUpdateParsedElement(spec.id, {
                        memberType: e.target.value as StructuralComponentType,
                      })
                    }
                    className="px-1.5 py-0.5 text-[11px] border border-slate-200 rounded bg-white text-slate-700 outline-none"
                  >
                    {COMPONENT_PRESETS.map((p) => (
                      <option key={p.type} value={p.type}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {selectedItem && (
                    <button
                      type="button"
                      onClick={() => onLinkToSelectedItem(spec)}
                      className="px-2 py-0.5 text-[11px] font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded flex items-center gap-1 whitespace-nowrap"
                      title={`Apply ${spec.mark} specs to selected item "${selectedItem.label}"`}
                    >
                      <Link2 className="w-3 h-3" />
                      <span>Link</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteParsedElement(spec.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove element spec"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Dimensions (mm) + Material Spec */}
              <div className="grid grid-cols-4 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-400">b (mm)</label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={spec.widthMm ?? ''}
                    onChange={(e) =>
                      onUpdateParsedElement(spec.id, {
                        widthMm: e.target.value === '' ? undefined : parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular text-right border border-slate-200 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">h (mm)</label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={spec.depthMm ?? ''}
                    onChange={(e) =>
                      onUpdateParsedElement(spec.id, {
                        depthMm: e.target.value === '' ? undefined : parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular text-right border border-slate-200 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">t (mm)</label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={spec.thicknessMm ?? ''}
                    onChange={(e) =>
                      onUpdateParsedElement(spec.id, {
                        thicknessMm:
                          e.target.value === '' ? undefined : parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular text-right border border-slate-200 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Material</label>
                  <input
                    type="text"
                    value={spec.materialSpec}
                    onChange={(e) =>
                      onUpdateParsedElement(spec.id, { materialSpec: e.target.value })
                    }
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </div>
              </div>

              {/* Reinforcement Callouts */}
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-400">Main / Mesh Rebar</label>
                  <input
                    type="text"
                    value={spec.reinforcement.mainBars || spec.reinforcement.mesh || ''}
                    placeholder="e.g. 8Φ16"
                    onChange={(e) => {
                      const main = e.target.value;
                      const stir = spec.reinforcement.stirrups || '';
                      onUpdateParsedElement(spec.id, {
                        reinforcement: {
                          ...spec.reinforcement,
                          mainBars: main,
                          summary: [main, stir].filter(Boolean).join(' · '),
                        },
                      });
                    }}
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Stirrups / Links</label>
                  <input
                    type="text"
                    value={spec.reinforcement.stirrups || ''}
                    placeholder="e.g. Φ8 c/c 150mm"
                    onChange={(e) => {
                      const stir = e.target.value;
                      const main = spec.reinforcement.mainBars || spec.reinforcement.mesh || '';
                      onUpdateParsedElement(spec.id, {
                        reinforcement: {
                          ...spec.reinforcement,
                          stirrups: stir,
                          summary: [main, stir].filter(Boolean).join(' · '),
                        },
                      });
                    }}
                    className="w-full px-1.5 py-0.5 text-[11px] font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
