import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Compass,
  Layers,
  PanelRightClose,
  Plus,
  Search,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  BoqRateConfig,
  HcbThicknessCm,
  ItemDimensions,
  ParsedElementSpec,
  PlanSheet,
  RebarEntry,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import type { BimElementMetadata, BuildingLevel } from '../types/bim';
import {
  computeEurocodeBoq,
  computeItemMetrics,
  computeRebarRows,
} from '../utils/geometry';
import { MemberPropertiesCard } from './MemberPropertiesCard';
import { ElementsLibraryTab } from './ElementsLibraryTab';

interface RightPanelProps {
  sheets: PlanSheet[];
  activeSheet: PlanSheet | null;
  classifications: TakeoffClassification[];
  items: TakeoffItem[];
  selectedItemId: string | null;
  onSelectAndFocusItem: (itemId: string, sheetId: string) => void;
  onUpdateItemLabel: (itemId: string, label: string) => void;
  onUpdateItemMark: (itemId: string, mark: string, autoLinkSpec?: ParsedElementSpec) => void;
  onUpdateItemComponent: (itemId: string, componentType: StructuralComponentType) => void;
  onUpdateItemDimensions: (itemId: string, dims: Partial<ItemDimensions>) => void;
  onUpdateItemReinforcement: (itemId: string, summary: string) => void;
  onDeleteItem: (itemId: string) => void;
  onUpdateWallHeight: (classificationId: string, heightMeters: number) => void;
  onUpdateHcbThickness: (classificationId: string, thickness: HcbThicknessCm) => void;
  parsedElements: ParsedElementSpec[];
  onAddParsedElement: (spec: Omit<ParsedElementSpec, 'id'>) => void;
  onSeedStandardSpecs: () => void;
  onUpdateParsedElement: (id: string, patch: Partial<ParsedElementSpec>) => void;
  onDeleteParsedElement: (id: string) => void;
  onLinkParsedSpecToItem: (itemId: string, spec: ParsedElementSpec) => void;
  onAutoLinkAllByMark: () => number;
  rebarEntries: RebarEntry[];
  onAddRebarEntry: (entry: Omit<RebarEntry, 'id'>) => void;
  onUpdateRebarEntry: (id: string, patch: Partial<RebarEntry>) => void;
  onDeleteRebarEntry: (id: string) => void;
  rates: BoqRateConfig;
  onUpdateRate: (key: keyof BoqRateConfig, value: number) => void;
  onOpenRebarDetail?: (itemId?: string | null) => void;
  onAutoDetailAllRc?: (scope?: 'sheet' | 'all') => number;
  onOpenBarSchedule?: () => void;
  onOpenPaymentWorkbook?: (tab: 'boq' | 'takeoff' | 'bbs') => void;
  onCollapse?: () => void;
  levels?: BuildingLevel[];
  onUpdateItemBim?: (itemId: string, patch: Partial<BimElementMetadata>) => void;
}

const REBAR_DIAMETERS = [8, 10, 12, 14, 16, 20, 24, 25, 32];

export const RightPanel: React.FC<RightPanelProps> = ({
  sheets,
  activeSheet,
  classifications,
  items,
  selectedItemId,
  onSelectAndFocusItem,
  onUpdateItemLabel,
  onUpdateItemMark,
  onUpdateItemComponent,
  onUpdateItemDimensions,
  onUpdateItemReinforcement,
  onDeleteItem,
  onUpdateWallHeight,
  onUpdateHcbThickness,
  parsedElements,
  onAddParsedElement,
  onSeedStandardSpecs,
  onUpdateParsedElement,
  onDeleteParsedElement,
  onLinkParsedSpecToItem,
  onAutoLinkAllByMark,
  rebarEntries,
  onAddRebarEntry,
  onUpdateRebarEntry,
  onDeleteRebarEntry,
  rates,
  onUpdateRate,
  onOpenRebarDetail,
  onAutoDetailAllRc,
  onOpenBarSchedule,
  onOpenPaymentWorkbook,
  onCollapse,
  levels,
  onUpdateItemBim,
}) => {
  const [activeTab, setActiveTab] = useState<'quantities' | 'elements' | 'boq'>('quantities');
  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  const sheetMap = useMemo(() => new Map(sheets.map((s) => [s.id, s])), [sheets]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (scope === 'sheet' && activeSheet && item.sheetId !== activeSheet.id) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.label.toLowerCase().includes(q) ||
          (item.memberMark && item.memberMark.toLowerCase().includes(q)) ||
          (item.category && item.category.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [items, scope, activeSheet, searchQuery]);

  const groupedData = useMemo(() => {
    let grandArea = 0;
    let grandPerimeter = 0;
    let grandWallArea = 0;
    let grandCount = 0;

    const groups = classifications.map((cls) => {
      const clsItems = filteredItems.filter((it) => it.classificationId === cls.id);
      let subArea = 0;
      let subPerimeter = 0;
      let subWallArea = 0;

      const rows = clsItems.map((item) => {
        const sheet = sheetMap.get(item.sheetId);
        const metrics = computeItemMetrics(
          item,
          sheet?.pixelsPerMeter ?? null,
          cls.wallHeightMeters,
          cls.defaultMemberDepthM
        );
        subArea += metrics.areaM2;
        subPerimeter += metrics.perimeterM;
        subWallArea += metrics.wallAreaM2;
        return { item, sheet, metrics };
      });

      grandArea += subArea;
      grandPerimeter += subPerimeter;
      grandWallArea += subWallArea;
      grandCount += clsItems.length;

      return {
        classification: cls,
        rows,
        subArea,
        subPerimeter,
        subWallArea,
        count: clsItems.length,
      };
    });

    return { groups, grandArea, grandPerimeter, grandWallArea, grandCount };
  }, [classifications, filteredItems, sheetMap]);

  const scopedItems = useMemo(() => {
    if (scope === 'sheet' && activeSheet) {
      return items.filter((i) => i.sheetId === activeSheet.id);
    }
    return items;
  }, [items, scope, activeSheet]);

  const scopedItemIdSet = useMemo(() => new Set(scopedItems.map((i) => i.id)), [scopedItems]);

  const scopedRebarEntries = useMemo(() => {
    if (scope === 'all' || !activeSheet) return rebarEntries;
    return rebarEntries.filter((r) => {
      if (r.sheetId) return r.sheetId === activeSheet.id;
      if (r.memberItemId) return scopedItemIdSet.has(r.memberItemId);
      return sheets.length <= 1;
    });
  }, [rebarEntries, scope, activeSheet, scopedItemIdSet, sheets.length]);

  const eurocodeBoq = useMemo(
    () => computeEurocodeBoq(sheets, classifications, scopedItems, scopedRebarEntries, rates),
    [sheets, classifications, scopedItems, scopedRebarEntries, rates]
  );

  const computedRebar = useMemo(() => computeRebarRows(scopedRebarEntries), [scopedRebarEntries]);
  const totalRebarKg = useMemo(
    () => computedRebar.reduce((acc, r) => acc + r.totalWeightKg, 0),
    [computedRebar]
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const clsMap = useMemo(() => new Map(classifications.map((c) => [c.id, c])), [classifications]);

  const selectedItemMetrics = useMemo(() => {
    if (!selectedItem) return null;
    const sheet = sheetMap.get(selectedItem.sheetId);
    const cls = clsMap.get(selectedItem.classificationId);
    return computeItemMetrics(
      selectedItem,
      sheet?.pixelsPerMeter ?? null,
      cls?.wallHeightMeters ?? 2.8,
      cls?.defaultMemberDepthM ?? 0.15
    );
  }, [selectedItem, sheetMap, clsMap]);

  const toggleGroup = (clsId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [clsId]: !prev[clsId] }));
  };

  return (
    <aside className="w-[376px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-hidden">
      {/* Segmented Tab Switcher + Collapse */}
      <div className="px-2.5 py-2 border-b border-slate-200 bg-white flex items-center gap-2">
        <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('quantities')}
            className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'quantities'
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span>Takeoff</span>
            <span className="font-mono-tabular text-[10px] text-slate-400">
              {groupedData.grandCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('elements')}
            className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'elements'
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Specs</span>
            <span className="font-mono-tabular text-[10px] text-slate-400">
              {parsedElements.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('boq')}
            className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'boq'
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>BOQ</span>
          </button>
        </div>

        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Hide right panel (])"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors shrink-0"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {activeTab === 'quantities' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Filter Bar */}
          <div className="p-2.5 border-b border-slate-200 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter mark, room, slab, beam..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center bg-slate-100 p-0.5 rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setScope('sheet')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  scope === 'sheet'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sheet
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  scope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
            </div>
            {onOpenPaymentWorkbook && (
              <button
                type="button"
                onClick={() => onOpenPaymentWorkbook('takeoff')}
                title="Open Payment Request Take-Off Sheet format"
                className="px-2 py-1.5 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md whitespace-nowrap shrink-0"
              >
                Sheet
              </button>
            )}
          </div>

          {/* Define Member Properties Inspector Card */}
          {selectedItem && selectedItemMetrics && (
            <MemberPropertiesCard
              item={selectedItem}
              classification={clsMap.get(selectedItem.classificationId)}
              metrics={selectedItemMetrics}
              parsedElements={parsedElements}
              onUpdateItemLabel={onUpdateItemLabel}
              onUpdateItemMark={onUpdateItemMark}
              onUpdateItemComponent={onUpdateItemComponent}
              onUpdateItemDimensions={onUpdateItemDimensions}
              onUpdateItemReinforcement={onUpdateItemReinforcement}
              onLinkParsedSpec={onLinkParsedSpecToItem}
              onOpenRebarDetail={onOpenRebarDetail}
              levels={levels}
              onUpdateItemBim={onUpdateItemBim}
            />
          )}

          {/* Uncalibrated Notice */}
          {activeSheet && !activeSheet.pixelsPerMeter && (
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900">
              Active sheet is uncalibrated. Use <span className="font-semibold">Calibrate</span> on the CAD toolbar to convert pixels into m², m, and m³.
            </div>
          )}

          {/* Grouped Takeoff Quantities Table */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
            {groupedData.grandCount === 0 && items.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs font-medium text-slate-600">
                  No traced measurements on this sheet yet.
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Use Polygon, Rectangle, Circle, Linear, or Count Stamp tools in the CAD toolbar to trace drawings and assign member properties.
                </p>
              </div>
            ) : (
              groupedData.groups.map(
                ({ classification, rows, subArea, subPerimeter, subWallArea, count }) => {
                  if (count === 0 && searchQuery.trim()) return null;
                  const isCollapsed = !!collapsedGroups[classification.id];

                  return (
                    <div key={classification.id} className="bg-white">
                      <div className="px-3 py-2 bg-slate-50/90 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleGroup(classification.id)}
                          className="flex items-center gap-1.5 min-w-0 text-left"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: classification.color }}
                          />
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {classification.name}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                            ({count})
                          </span>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {classification.boqDivision === 'Masonry & Blockwork' && (
                            <select
                              value={classification.hcbThicknessCm ?? 20}
                              onChange={(e) =>
                                onUpdateHcbThickness(
                                  classification.id,
                                  Number(e.target.value) as HcbThicknessCm
                                )
                              }
                              title="HCB Block Thickness"
                              className="text-[11px] font-mono-tabular border border-slate-300 rounded px-1 py-0.5 bg-white text-slate-700"
                            >
                              <option value={20}>20cm</option>
                              <option value={15}>15cm</option>
                              <option value={10}>10cm</option>
                            </select>
                          )}
                          <label className="text-[11px] text-slate-500">H(m):</label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={classification.wallHeightMeters}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdateWallHeight(
                                classification.id,
                                Number.isFinite(val) && val >= 0 ? val : 0
                              );
                            }}
                            className="w-13 px-1.5 py-0.5 text-xs font-mono-tabular text-right border border-slate-300 rounded bg-white text-slate-800 focus:border-blue-500 outline-none"
                          />
                        </div>
                      </div>

                      {count > 0 && (
                        <div className="px-3 py-1.5 bg-slate-50/40 border-t border-slate-100 grid grid-cols-4 gap-1 text-[11px] font-mono-tabular text-slate-600">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Area</span>
                            <span className="font-semibold text-slate-800">{subArea.toFixed(2)} m²</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Perim/Len</span>
                            <span className="font-semibold text-slate-800">{subPerimeter.toFixed(2)} m</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Wall Area</span>
                            <span className="font-semibold text-slate-800">{subWallArea.toFixed(2)} m²</span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-400 block text-[10px]">Count</span>
                            <span className="font-semibold text-slate-800">{count}</span>
                          </div>
                        </div>
                      )}

                      {!isCollapsed && rows.length > 0 && (
                        <div className="border-t border-slate-100">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-slate-100 text-[10px] text-slate-400 font-medium">
                                <th className="py-1 pl-3 pr-1">Item</th>
                                <th className="py-1 px-1 text-right">Area</th>
                                <th className="py-1 px-1 text-right">Perim</th>
                                <th className="py-1 px-1 text-right">Wall / Vol</th>
                                <th className="py-1 pl-1 pr-2 w-6"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {rows.map(({ item, metrics }) => {
                                const isSelected = item.id === selectedItemId;
                                return (
                                  <tr
                                    key={item.id}
                                    onClick={() => onSelectAndFocusItem(item.id, item.sheetId)}
                                    className={`group cursor-pointer transition-colors ${
                                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                    }`}
                                  >
                                    <td className="py-1.5 pl-3 pr-1 max-w-[146px]">
                                      {editingItemId === item.id ? (
                                        <input
                                          type="text"
                                          autoFocus
                                          value={draftLabel}
                                          onClick={(e) => e.stopPropagation()}
                                          onChange={(e) => setDraftLabel(e.target.value)}
                                          onBlur={() => {
                                            if (draftLabel.trim()) {
                                              onUpdateItemLabel(item.id, draftLabel.trim());
                                            }
                                            setEditingItemId(null);
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              if (draftLabel.trim()) {
                                                onUpdateItemLabel(item.id, draftLabel.trim());
                                              }
                                              setEditingItemId(null);
                                            } else if (e.key === 'Escape') {
                                              setEditingItemId(null);
                                            }
                                          }}
                                          className="w-full px-1 py-0.5 text-xs border border-blue-400 rounded bg-white outline-none"
                                        />
                                      ) : (
                                        <div
                                          onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            setEditingItemId(item.id);
                                            setDraftLabel(item.label);
                                          }}
                                          title="Click to locate · Double-click to rename"
                                          className="truncate font-medium text-slate-800"
                                        >
                                          {item.label}
                                        </div>
                                      )}
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {item.memberMark ? `${item.memberMark} · ` : ''}
                                        {metrics.timesing > 1 ? `×${metrics.timesing} · ` : ''}
                                        {item.geometryType === 'polygon'
                                          ? `${item.points.length} pts${item.category ? ` · ${item.category}` : ''}`
                                          : item.category || item.geometryType}
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-1 text-right font-mono-tabular text-[11px] text-slate-700">
                                      {metrics.areaM2 > 0
                                        ? metrics.areaM2.toFixed(2)
                                        : metrics.openingAreaM2 > 0
                                        ? `-${metrics.openingAreaM2.toFixed(2)}`
                                        : '—'}
                                    </td>
                                    <td className="py-1.5 px-1 text-right font-mono-tabular text-[11px] text-slate-700">
                                      {metrics.perimeterM > 0
                                        ? metrics.perimeterM.toFixed(2)
                                        : '—'}
                                    </td>
                                    <td className="py-1.5 px-1 text-right font-mono-tabular text-[11px] text-slate-700">
                                      {metrics.volumeM3 > 0
                                        ? `${metrics.volumeM3.toFixed(2)}m³`
                                        : metrics.wallAreaM2 > 0
                                        ? metrics.wallAreaM2.toFixed(2)
                                        : '—'}
                                    </td>
                                    <td className="py-1.5 pl-1 pr-2 text-right">
                                      <button
                                        type="button"
                                        title="Delete measurement"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onDeleteItem(item.id);
                                        }}
                                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-600 transition-opacity"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                }
              )
            )}
          </div>

          {/* Grand Total Footer */}
          <div className="p-3 border-t border-slate-200 bg-slate-50 shrink-0">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
              <span className="font-semibold text-slate-700">
                {scope === 'sheet' ? 'Active Sheet Totals' : 'All Sheets Totals'}
              </span>
              <span className="font-mono-tabular">{groupedData.grandCount} items</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
              <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                <div className="text-[10px] text-slate-400 font-sans">Floor Area</div>
                <div className="font-semibold text-slate-900">
                  {groupedData.grandArea.toFixed(2)} m²
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                <div className="text-[10px] text-slate-400 font-sans">Linear / Perim</div>
                <div className="font-semibold text-slate-900">
                  {groupedData.grandPerimeter.toFixed(2)} m
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                <div className="text-[10px] text-slate-400 font-sans">Gross Wall</div>
                <div className="font-semibold text-slate-900">
                  {groupedData.grandWallArea.toFixed(2)} m²
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'elements' && (
        <ElementsLibraryTab
          activeSheet={activeSheet}
          parsedElements={parsedElements}
          selectedItem={selectedItem}
          onAddParsedElement={onAddParsedElement}
          onSeedStandardSpecs={onSeedStandardSpecs}
          onUpdateParsedElement={onUpdateParsedElement}
          onDeleteParsedElement={onDeleteParsedElement}
          onLinkToSelectedItem={(spec) => {
            if (selectedItem) {
              onLinkParsedSpecToItem(selectedItem.id, spec);
            }
          }}
          onAutoLinkAllByMark={onAutoLinkAllByMark}
        />
      )}

      {activeTab === 'boq' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
            {/* Structural & Masonry Summary Strip */}
            <div className="p-3 bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Ethiopian / Eurocode 2 Structural &amp; BOQ
                </span>
                {onOpenPaymentWorkbook ? (
                  <button
                    type="button"
                    onClick={() => onOpenPaymentWorkbook('boq')}
                    className="px-2 py-1 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded whitespace-nowrap"
                  >
                    BOQ Sheet
                  </button>
                ) : (
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {scope === 'sheet' ? 'Active Sheet' : 'Project Total'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular">
                <div className="bg-white border border-slate-200 rounded-md p-2">
                  <div className="text-[10px] font-sans text-slate-500">Concrete / Formwork</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {eurocodeBoq.totalConcreteM3.toFixed(2)} m³ · {eurocodeBoq.totalFormworkM2.toFixed(1)} m²
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-2">
                  <div className="text-[10px] font-sans text-slate-500">Rebar Steel (d²/162)</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {totalRebarKg.toFixed(1)} kg ({(totalRebarKg / 1000).toFixed(3)} t)
                  </div>
                </div>
              </div>

              {/* HCB Masonry Deduction Breakdown */}
              <div className="bg-white border border-slate-200 rounded-md p-2 text-[11px]">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Gross HCB Wall Area</span>
                  <span className="font-mono-tabular">{eurocodeBoq.grossMasonryAreaM2.toFixed(2)} m²</span>
                </div>
                <div className="flex items-center justify-between text-amber-700 mt-0.5">
                  <span>Less: Door & Window Openings</span>
                  <span className="font-mono-tabular">-{eurocodeBoq.deductedOpeningsAreaM2.toFixed(2)} m²</span>
                </div>
                <div className="flex items-center justify-between font-semibold text-slate-900 border-t border-slate-100 mt-1 pt-1">
                  <span>Net HCB Blockwork Area</span>
                  <span className="font-mono-tabular">{eurocodeBoq.netMasonryAreaM2.toFixed(2)} m²</span>
                </div>
              </div>

              {(eurocodeBoq.totalTrussLengthM > 0 || eurocodeBoq.totalRoofingAreaM2 > 0) && (
                <div className="bg-white border border-slate-200 rounded-md p-2 text-[11px] flex items-center justify-between">
                  <span className="text-slate-600">Truss & Roofing</span>
                  <span className="font-mono-tabular font-semibold text-teal-700">
                    {eurocodeBoq.totalTrussLengthM.toFixed(1)} m truss · {eurocodeBoq.totalRoofingAreaM2.toFixed(1)} m² roof
                  </span>
                </div>
              )}
            </div>

            {/* Reinforcement Steel / Bar Bending Schedule */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">
                    Bar Bending Schedule (BBS)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Unit Weight = d² / 162 kg/m (Ø8–Ø32)
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0 flex-wrap">
                  {onAutoDetailAllRc && (
                    <button
                      type="button"
                      onClick={() => onAutoDetailAllRc(scope)}
                      title="Auto-calculate EC2 reinforcement for all traced RC members"
                      className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <Wand2 className="w-3 h-3 text-slate-500" />
                      <span>Auto-Detail</span>
                    </button>
                  )}
                  {onOpenBarSchedule && (
                    <button
                      type="button"
                      onClick={onOpenBarSchedule}
                      title="Open Full Manual Bar Schedule Workspace"
                      className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <Table2 className="w-3 h-3 text-slate-500" />
                      <span>Full BBS</span>
                    </button>
                  )}
                  {onOpenRebarDetail && (
                    <button
                      type="button"
                      onClick={() => onOpenRebarDetail(selectedItemId)}
                      title="Open interactive Rebar Detailing Studio"
                      className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <Compass className="w-3 h-3 text-slate-500" />
                      <span>Studio</span>
                    </button>
                  )}
                  <button
                    type="button"
                    title="Add bar entry"
                    onClick={() =>
                      onAddRebarEntry({
                        sheetId: activeSheet?.id,
                        member: 'Beam B1',
                        barMark: `M${rebarEntries.length + 1}`,
                        diameterMm: 14,
                        shapeCode: '00',
                        shapeLengthM: 4.5,
                        numBars: 6,
                      })
                    }
                    className="px-2 py-1 text-[11px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Bar</span>
                  </button>
                </div>
              </div>

              {computedRebar.length === 0 ? (
                <div className="py-3 px-2 text-center border border-dashed border-slate-200 rounded-md text-[11px] text-slate-400">
                  No rebar entries yet. Click <span className="font-semibold text-slate-600">Add Bar</span> to add reinforcement rows to the Bar Bending Schedule.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-1 px-1.5">Member</th>
                        <th className="py-1 px-1">Dia</th>
                        <th className="py-1 px-1 text-right">Len(m)</th>
                        <th className="py-1 px-1 text-right">No.</th>
                        <th className="py-1 px-1.5 text-right">Kg</th>
                        <th className="py-1 w-5"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {computedRebar.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="py-1 px-1.5">
                            <input
                              type="text"
                              value={row.member}
                              onChange={(e) =>
                                onUpdateRebarEntry(row.id, { member: e.target.value })
                              }
                              className="w-20 bg-transparent text-slate-800 font-medium outline-none focus:bg-white focus:ring-1 focus:ring-blue-400 rounded px-0.5"
                            />
                          </td>
                          <td className="py-1 px-1">
                            <select
                              value={row.diameterMm}
                              onChange={(e) =>
                                onUpdateRebarEntry(row.id, {
                                  diameterMm: Number(e.target.value),
                                })
                              }
                              className="font-mono-tabular bg-transparent text-slate-700 outline-none"
                            >
                              {REBAR_DIAMETERS.map((d) => (
                                <option key={d} value={d}>
                                  Ø{d}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              step="0.1"
                              min="0.05"
                              value={row.shapeLengthM}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (Number.isFinite(val)) {
                                  onUpdateRebarEntry(row.id, {
                                    shapeLengthM: Math.max(0.05, val),
                                  });
                                }
                              }}
                              className="w-11 text-right font-mono-tabular bg-transparent outline-none focus:bg-white focus:ring-1 focus:ring-blue-400 rounded"
                            />
                          </td>
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              step="1"
                              min="1"
                              value={row.numBars}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (Number.isFinite(val)) {
                                  onUpdateRebarEntry(row.id, {
                                    numBars: Math.max(1, val),
                                  });
                                }
                              }}
                              className="w-10 text-right font-mono-tabular bg-transparent outline-none focus:bg-white focus:ring-1 focus:ring-blue-400 rounded"
                            />
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono-tabular font-semibold text-slate-800">
                            {row.totalWeightKg.toFixed(1)}
                          </td>
                          <td className="py-1 pr-1 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteRebarEntry(row.id)}
                              className="text-slate-400 hover:text-red-600 p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Summary BOQ Rates & Amounts (ETB) */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800">
                  Summary BOQ (ETB)
                </h3>
                <span className="text-[11px] text-slate-400">Editable Unit Rates</span>
              </div>

              {eurocodeBoq.summaryLines.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  Calibrate scale and trace elements or add rebar entries to generate BOQ lines.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-1.5 px-2">Item</th>
                        <th className="py-1.5 px-1 text-right">Qty</th>
                        <th className="py-1.5 px-1 text-right">Rate (ETB)</th>
                        <th className="py-1.5 px-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {eurocodeBoq.summaryLines.map((line) => (
                        <tr key={line.itemNo} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 max-w-[165px]">
                            <div className="font-medium text-slate-800 truncate" title={line.description}>
                              {line.itemNo} {line.description}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {line.division}
                            </div>
                          </td>
                          <td className="py-1.5 px-1 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            {line.quantity.toFixed(1)} {line.unit}
                          </td>
                          <td className="py-1.5 px-1 text-right">
                            {line.rateKey ? (
                              <input
                                type="number"
                                min="0"
                                step="50"
                                value={line.unitRateEtb}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  if (Number.isFinite(val)) {
                                    onUpdateRate(line.rateKey!, Math.max(0, val));
                                  } else if (e.target.value === '') {
                                    onUpdateRate(line.rateKey!, 0);
                                  }
                                }}
                                className="w-16 text-right font-mono-tabular border border-slate-200 rounded px-1 py-0.5 bg-white text-slate-800 focus:border-blue-500 outline-none"
                              />
                            ) : (
                              <span className="font-mono-tabular">{line.unitRateEtb}</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                            {Math.round(line.totalAmountEtb).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Grand Total ETB Footer */}
          <div className="px-3 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
            <div>
              <div className="text-[11px] font-medium text-slate-600">Estimated BOQ Total</div>
              <div className="text-[10px] text-slate-400">
                Excel export includes live formulas
              </div>
            </div>
            <div className="text-sm font-mono-tabular font-bold text-slate-900">
              {Math.round(eurocodeBoq.grandTotalEtb).toLocaleString()} ETB
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
