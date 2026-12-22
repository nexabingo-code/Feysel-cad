import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Compass, Layers, Link2 } from 'lucide-react';
import {
  COMPONENT_PRESETS,
  isBeamComponentType,
  isRcDetailComponentType,
  ItemDimensions,
  ParsedElementSpec,
  StructuralComponentType,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  BIM_DISCIPLINE_META,
  BIM_PHASE_META,
  BimDiscipline,
  BimElementMetadata,
  BimLod,
  BimPhase,
  BuildingLevel,
} from '../types/bim';
import { resolveItemBimMetadata } from '../utils/bimEngine';
import { ComputedMetrics } from '../utils/geometry';

interface MemberPropertiesCardProps {
  item: TakeoffItem;
  classification?: TakeoffClassification;
  metrics: ComputedMetrics;
  netMasonryOpeningDeductionM2?: number;
  parsedElements: ParsedElementSpec[];
  onUpdateItemLabel: (itemId: string, label: string) => void;
  onUpdateItemMark: (itemId: string, mark: string, autoLinkSpec?: ParsedElementSpec) => void;
  onUpdateItemComponent: (itemId: string, componentType: StructuralComponentType) => void;
  onUpdateItemDimensions: (itemId: string, dims: Partial<ItemDimensions>) => void;
  onUpdateItemReinforcement: (itemId: string, summary: string) => void;
  onLinkParsedSpec: (itemId: string, spec: ParsedElementSpec) => void;
  onOpenRebarDetail?: (itemId: string) => void;
  levels?: BuildingLevel[];
  onUpdateItemBim?: (itemId: string, patch: Partial<BimElementMetadata>) => void;
}

const CONCRETE_GRADES = ['C20/25', 'C25/30', 'C30/37', 'C35/45', 'C40/50', 'N/A'];

export const MemberPropertiesCard: React.FC<MemberPropertiesCardProps> = ({
  item,
  classification,
  metrics,
  parsedElements,
  onUpdateItemLabel,
  onUpdateItemMark,
  onUpdateItemComponent,
  onUpdateItemDimensions,
  onUpdateItemReinforcement,
  onLinkParsedSpec,
  onOpenRebarDetail,
  levels = [],
  onUpdateItemBim,
}) => {
  const [showBimMeta, setShowBimMeta] = useState(false);
  const resolvedBim = resolveItemBimMetadata(item, classification, levels);
  const selType: StructuralComponentType =
    item.componentType ||
    (item.classificationId === 'cls-beams'
      ? 'beam'
      : item.classificationId === 'cls-grade-beams'
      ? 'grade-beam'
      : item.classificationId === 'cls-footings'
      ? 'footing'
      : item.classificationId === 'cls-shear-walls'
      ? 'shear-wall'
      : item.classificationId === 'cls-lift-cores'
      ? 'lift-core'
      : item.classificationId === 'cls-stairs'
      ? 'stair'
      : item.classificationId === 'cls-slabs'
      ? item.geometryType === 'linear'
        ? 'beam'
        : 'slab'
      : item.classificationId === 'cls-columns'
      ? 'column'
      : item.classificationId === 'cls-partition-walls'
      ? 'hcb-wall'
      : item.classificationId === 'cls-roof-truss'
      ? item.geometryType === 'linear'
        ? 'truss'
        : 'roofing'
      : item.classificationId === 'cls-doors'
      ? 'door'
      : item.classificationId === 'cls-windows'
      ? 'window'
      : item.classificationId === 'cls-plumbing'
      ? 'plumbing'
      : item.classificationId === 'cls-electrical'
      ? 'electrical'
      : 'room-finish');

  const dims = item.dimensions || {};
  const isOpening = selType === 'door' || selType === 'window';
  const isBeam = isBeamComponentType(selType);
  const isTrussOrRoof = selType === 'truss' || selType === 'roofing';

  const normalizedMark = (item.memberMark || '').trim().toUpperCase();
  const matchingSpec = parsedElements.find(
    (el) => el.mark.trim().toUpperCase() === normalizedMark && normalizedMark.length > 0
  );
  const isLinkedToMatch = Boolean(matchingSpec && item.linkedElementId === matchingSpec.id);

  const displayWidthMm = isOpening
    ? dims.openingWidthM && dims.openingWidthM > 0
      ? Math.round(dims.openingWidthM * 1000)
      : dims.widthMm ?? ''
    : dims.widthMm ?? '';

  const displayDepthMm = isOpening
    ? dims.openingHeightM && dims.openingHeightM > 0
      ? Math.round(dims.openingHeightM * 1000)
      : dims.depthMm ?? ''
    : dims.depthMm ?? '';

  const areaOrWallDisplay =
    selType === 'hcb-wall' || selType === 'room-finish'
      ? metrics.wallAreaM2
      : metrics.openingAreaM2 > 0
      ? -metrics.openingAreaM2
      : metrics.areaM2;

  const areaOrWallLabel =
    selType === 'hcb-wall'
      ? 'Gross Wall Area'
      : selType === 'room-finish'
      ? 'Wall Finish Area'
      : selType === 'roofing'
      ? 'Sloped Roof Area'
      : metrics.openingAreaM2 > 0
      ? 'Opening Deduct'
      : 'Footprint / Area';

  return (
    <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2.5 text-xs">
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-slate-900">Define Member Properties</h3>
          <p className="text-[11px] text-slate-500 truncate">
            {item.geometryType === 'polygon'
              ? `${item.points.length} vertices traced`
              : item.geometryType === 'linear'
              ? `${item.points.length} axis nodes`
              : 'Count stamp'}
            {' · '}
            {item.source === 'imported' ? 'Imported' : 'CAD Traced'}
          </p>
        </div>
        {matchingSpec && (
          <button
            type="button"
            onClick={() => onLinkParsedSpec(item.id, matchingSpec)}
            className={`px-2 py-1 text-[11px] font-medium rounded border flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              isLinkedToMatch
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
            }`}
            title={`Auto-populate dimensions and rebar spec from Parsed Element ${matchingSpec.mark}`}
          >
            {isLinkedToMatch ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
            <span>{isLinkedToMatch ? `Linked ${matchingSpec.mark}` : `Link ${matchingSpec.mark}`}</span>
          </button>
        )}
      </div>

      {/* Member Type, Mark & Label */}
      <div className="grid grid-cols-12 gap-1.5">
        <div className="col-span-5">
          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
            Member Type
          </label>
          <select
            value={selType}
            onChange={(e) =>
              onUpdateItemComponent(item.id, e.target.value as StructuralComponentType)
            }
            aria-label="Member Type"
            className="w-full px-1.5 py-1 text-[11px] font-medium border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
          >
            {COMPONENT_PRESETS.map((p) => (
              <option key={p.type} value={p.type}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-3">
          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
            Mark / ID
          </label>
          <input
            type="text"
            list={`parsed-marks-${item.id}`}
            value={item.memberMark ?? ''}
            placeholder="e.g. C1"
            onChange={(e) => {
              const val = e.target.value;
              const autoMatch = parsedElements.find(
                (el) => el.mark.trim().toUpperCase() === val.trim().toUpperCase()
              );
              onUpdateItemMark(item.id, val, autoMatch);
            }}
            className="w-full px-1.5 py-1 text-[11px] font-mono-tabular font-semibold uppercase border border-slate-300 rounded bg-white text-slate-900 outline-none focus:border-blue-500"
          />
          <datalist id={`parsed-marks-${item.id}`}>
            {parsedElements.map((el) => (
              <option key={el.id} value={el.mark}>
                {el.mark} · {el.materialSpec}
              </option>
            ))}
          </datalist>
        </div>

        <div className="col-span-4">
          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
            Name / Tag
          </label>
          <input
            type="text"
            value={item.label}
            onChange={(e) => onUpdateItemLabel(item.id, e.target.value)}
            className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Cross-Section (b, h, t in mm), Grade/Pitch & Timesing */}
      <div className="grid grid-cols-5 gap-1.5">
        <div>
          <label
            className="block text-[10px] text-slate-500 mb-0.5 truncate"
            title={isOpening ? 'Opening width in millimeters' : 'Width b in millimeters'}
          >
            {isOpening ? 'Open W (mm)' : 'Width b (mm)'}
          </label>
          <input
            type="number"
            step="10"
            min="0"
            placeholder={isOpening ? '900' : '300'}
            value={displayWidthMm}
            onChange={(e) => {
              const raw = e.target.value;
              const v = raw === '' ? undefined : parseFloat(raw);
              if (raw !== '' && (v === undefined || !Number.isFinite(v) || v < 0)) return;
              onUpdateItemDimensions(item.id, {
                widthMm: v,
                overrideWidthM: v !== undefined && v > 0 ? v / 1000 : undefined,
                ...(isOpening
                  ? { openingWidthM: v !== undefined && v > 0 ? v / 1000 : undefined }
                  : {}),
              });
            }}
            className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label
            className="block text-[10px] text-slate-500 mb-0.5 truncate"
            title={
              isOpening
                ? 'Opening height in millimeters'
                : selType === 'truss'
                ? 'Truss apex rise in millimeters'
                : 'Depth or Height h in millimeters'
            }
          >
            {isOpening ? 'Open H (mm)' : selType === 'truss' ? 'Rise h (mm)' : 'Depth h (mm)'}
          </label>
          <input
            type="number"
            step="10"
            min="0"
            placeholder={isOpening ? '2100' : '450'}
            value={displayDepthMm}
            onChange={(e) => {
              const raw = e.target.value;
              const v = raw === '' ? undefined : parseFloat(raw);
              if (raw !== '' && (v === undefined || !Number.isFinite(v) || v < 0)) return;
              onUpdateItemDimensions(item.id, {
                depthMm: v,
                ...(isBeam || selType === 'column' || selType === 'hcb-wall' || selType === 'room-finish' || selType === 'truss'
                  ? { memberDepthM: v !== undefined && v > 0 ? v / 1000 : undefined }
                  : {}),
                ...(selType === 'truss'
                  ? { trussRiseM: v !== undefined && v > 0 ? v / 1000 : undefined }
                  : {}),
                ...(isOpening
                  ? { openingHeightM: v !== undefined && v > 0 ? v / 1000 : undefined }
                  : {}),
              });
            }}
            className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
          />
        </div>

        {isTrussOrRoof ? (
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5 truncate" title="Roof pitch angle in degrees">
              Pitch (°)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              max="75"
              value={dims.roofPitchDeg ?? 18}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isFinite(v)) return;
                onUpdateItemDimensions(item.id, {
                  roofPitchDeg: Math.max(0, Math.min(75, v)),
                });
              }}
              className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
        ) : selType === 'window' ? (
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5 truncate" title="Window sill elevation above floor level in meters">
              Sill Elev (m)
            </label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="10"
              value={dims.sillHeightM ?? 0.9}
              onChange={(e) => {
                const raw = e.target.value;
                const v = raw === '' ? 0 : parseFloat(raw);
                if (!Number.isFinite(v) || v < 0) return;
                onUpdateItemDimensions(item.id, {
                  sillHeightM: Math.max(0, v),
                });
              }}
              className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
        ) : selType === 'door' ? (
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5 truncate" title="Flip door swing side">
              Swing
            </label>
            <button
              type="button"
              onClick={() =>
                onUpdateItemDimensions(item.id, {
                  doorFlip: !dims.doorFlip,
                })
              }
              className="w-full px-1.5 py-1 text-[11px] font-semibold border border-slate-300 rounded bg-white hover:bg-slate-50 text-slate-800"
            >
              {dims.doorFlip ? 'Flipped' : 'Normal'}
            </button>
          </div>
        ) : (
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5 truncate" title="Thickness or side t in millimeters">
              Thick t (mm)
            </label>
            <input
              type="number"
              step="10"
              min="0"
              placeholder="150"
              value={dims.thicknessMm ?? ''}
              onChange={(e) => {
                const raw = e.target.value;
                const v = raw === '' ? undefined : parseFloat(raw);
                if (raw !== '' && (v === undefined || !Number.isFinite(v) || v < 0)) return;
                onUpdateItemDimensions(item.id, {
                  thicknessMm: v,
                  ...(selType === 'slab' || selType === 'footing'
                    ? { memberDepthM: v !== undefined && v > 0 ? v / 1000 : undefined }
                    : {}),
                  ...(selType === 'hcb-wall' && (v === 100 || v === 150 || v === 200)
                    ? { hcbThicknessCm: (v / 10) as 10 | 15 | 20 }
                    : {}),
                });
              }}
              className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
        )}

        <div>
          <label className="block text-[10px] text-slate-500 mb-0.5">
            {isTrussOrRoof ? 'Spec' : 'Grade'}
          </label>
          {isTrussOrRoof ? (
            <input
              type="text"
              value={dims.concreteGrade ?? (selType === 'truss' ? 'RHS Steel' : 'EGA-400')}
              onChange={(e) =>
                onUpdateItemDimensions(item.id, { concreteGrade: e.target.value })
              }
              className="w-full px-1.5 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
            />
          ) : (
            <select
              value={dims.concreteGrade ?? 'C25/30'}
              onChange={(e) =>
                onUpdateItemDimensions(item.id, { concreteGrade: e.target.value })
              }
              className="w-full px-1 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
            >
              {CONCRETE_GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="block text-[10px] text-slate-500 mb-0.5" title="Multiplier for identical members">
            Timesing (×)
          </label>
          <input
            type="number"
            step="1"
            min="1"
            value={dims.timesing ?? 1}
            onChange={(e) =>
              onUpdateItemDimensions(item.id, {
                timesing: Math.max(1, parseInt(e.target.value, 10) || 1),
              })
            }
            className="w-full px-1.5 py-1 text-[11px] font-mono-tabular text-right border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Reinforcement Callout Spec (linked or manual) */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-medium text-slate-500 shrink-0">Rebar Spec:</span>
        <input
          type="text"
          value={item.reinforcementSummary ?? ''}
          placeholder="e.g. 8Φ16 · Φ8 c/c 150mm"
          onChange={(e) => onUpdateItemReinforcement(item.id, e.target.value)}
          className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
        />
        {isRcDetailComponentType(selType) && onOpenRebarDetail && (
          <button
            type="button"
            onClick={() => onOpenRebarDetail(item.id)}
            title="Open Eurocode 2 Rebar Detailing Studio for this member"
            className="px-2 py-1 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <Compass className="w-3 h-3" />
            <span>Detail Rebar</span>
          </button>
        )}
        {!matchingSpec && parsedElements.length > 0 && !isRcDetailComponentType(selType) && (
          <span className="text-[10px] text-slate-400 shrink-0 flex items-center gap-0.5">
            <Link2 className="w-3 h-3 text-slate-400" />
            <span>Type Mark to link</span>
          </span>
        )}
      </div>

      {/* Auto-Calculated Live Quantities Readout */}
      <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-200 font-mono-tabular">
        <div className="bg-white border border-slate-200 rounded px-2 py-1">
          <div className="text-[10px] font-sans text-slate-500">Concrete</div>
          <div className="text-xs font-semibold text-slate-900">
            {metrics.volumeM3.toFixed(2)} m³
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded px-2 py-1">
          <div className="text-[10px] font-sans text-slate-500">Formwork</div>
          <div className="text-xs font-semibold text-slate-900">
            {metrics.formworkM2.toFixed(2)} m²
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded px-2 py-1">
          <div className="text-[10px] font-sans text-slate-500 truncate">{areaOrWallLabel}</div>
          <div
            className={`text-xs font-semibold ${
              areaOrWallDisplay < 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {areaOrWallDisplay.toFixed(2)} m²
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded px-2 py-1">
          <div className="text-[10px] font-sans text-slate-500">
            {selType === 'truss' ? 'Truss Run' : isOpening ? 'Open W' : 'Linear Len'}
          </div>
          <div className="text-xs font-semibold text-slate-900">
            {metrics.perimeterM.toFixed(2)} m
          </div>
        </div>
      </div>

      {/* Collapsible BIM / IFC4 Metadata Section */}
      {onUpdateItemBim && (
        <div className="pt-1 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowBimMeta((v) => !v)}
            className="w-full flex items-center justify-between gap-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:text-slate-900"
          >
            <span className="flex items-center gap-1.5">
              {showBimMeta ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              )}
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>BIM / IFC4 Properties</span>
            </span>
            <span className="font-mono-tabular text-[10px] font-medium text-blue-700">
              {resolvedBim.ifcClass} · LOD {resolvedBim.lod}
            </span>
          </button>

          {showBimMeta && (
            <div className="mt-2 space-y-1.5 bg-white border border-slate-200 rounded p-2">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Storey / Level</label>
                  <select
                    value={resolvedBim.levelId}
                    onChange={(e) => onUpdateItemBim(item.id, { levelId: e.target.value })}
                    className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    {levels.length > 0 ? (
                      levels.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.code} — {l.name} ({l.elevationM.toFixed(1)}m)
                        </option>
                      ))
                    ) : (
                      <option value={resolvedBim.levelId}>Ground Floor (0.0m)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Discipline</label>
                  <select
                    value={resolvedBim.discipline}
                    onChange={(e) =>
                      onUpdateItemBim(item.id, { discipline: e.target.value as BimDiscipline })
                    }
                    className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    {(Object.keys(BIM_DISCIPLINE_META) as BimDiscipline[]).map((d) => (
                      <option key={d} value={d}>
                        {d} — {BIM_DISCIPLINE_META[d].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-500 mb-0.5">4D Phase</label>
                  <select
                    value={resolvedBim.phase}
                    onChange={(e) =>
                      onUpdateItemBim(item.id, { phase: e.target.value as BimPhase })
                    }
                    className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    {(Object.keys(BIM_PHASE_META) as BimPhase[]).map((p) => (
                      <option key={p} value={p}>
                        {BIM_PHASE_META[p].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">LOD</label>
                  <select
                    value={resolvedBim.lod}
                    onChange={(e) => onUpdateItemBim(item.id, { lod: e.target.value as BimLod })}
                    className="w-full px-1 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    {(['100', '200', '300', '350', '400'] as BimLod[]).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Fire Rating</label>
                  <input
                    type="text"
                    value={resolvedBim.fireRating ?? ''}
                    placeholder="e.g. REI 90"
                    onChange={(e) => onUpdateItemBim(item.id, { fireRating: e.target.value })}
                    className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Zone / Sector</label>
                  <input
                    type="text"
                    value={resolvedBim.zone ?? ''}
                    placeholder="e.g. Block A"
                    onChange={(e) => onUpdateItemBim(item.id, { zone: e.target.value })}
                    className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100 font-mono-tabular">
                <span className="truncate" title={resolvedBim.ifcGlobalId}>
                  GUID: {resolvedBim.ifcGlobalId}
                </span>
                <span className="shrink-0 ml-2">{resolvedBim.omniClass}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
