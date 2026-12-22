import React, { useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileUp,
  Layers,
  LayoutGrid,
  Loader2,
  PanelLeftClose,
  Plus,
  Trash2,
  FileSpreadsheet,
} from 'lucide-react';
import { BoqDivision, PlanSheet, TakeoffClassification, TakeoffItem } from '../types/takeoff';
import { computeItemMetrics } from '../utils/geometry';

interface LeftSidebarProps {
  sheets: PlanSheet[];
  activeSheetId: string | null;
  onSelectSheet: (sheetId: string) => void;
  onDeleteSheet: (sheetId: string) => void;
  onUpdateSheetTitle: (sheetId: string, title: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadSamplePlan: () => void;
  isLoadingFiles: boolean;
  classifications: TakeoffClassification[];
  activeClassificationId: string;
  onSelectClassification: (id: string) => void;
  onToggleClassificationVisibility: (id: string) => void;
  onAddClassification: (
    name: string,
    color: string,
    measureType: 'area' | 'linear' | 'count',
    boqDivision: BoqDivision
  ) => void;
  items: TakeoffItem[];
  activeSheet: PlanSheet | null;
  onCollapse?: () => void;
  onOpenGallery?: () => void;
}

const PRESET_COLORS = [
  '#2563EB',
  '#EA580C',
  '#0D9488',
  '#7C3AED',
  '#0284C7',
  '#D97706',
  '#DB2777',
  '#16A34A',
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  sheets,
  activeSheetId,
  onSelectSheet,
  onDeleteSheet,
  onUpdateSheetTitle,
  onUploadFiles,
  onLoadSamplePlan,
  isLoadingFiles,
  classifications,
  activeClassificationId,
  onSelectClassification,
  onToggleClassificationVisibility,
  onAddClassification,
  items,
  activeSheet,
  onCollapse,
  onOpenGallery,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [showNewCls, setShowNewCls] = useState(false);
  const [newClsName, setNewClsName] = useState('');
  const [newClsColor, setNewClsColor] = useState(PRESET_COLORS[6]);
  const [newClsType, setNewClsType] = useState<'area' | 'linear' | 'count'>('area');
  const [newClsDivision, setNewClsDivision] = useState<BoqDivision>('Finishing');

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const handleCreateClassification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClsName.trim()) return;
    onAddClassification(newClsName.trim(), newClsColor, newClsType, newClsDivision);
    setNewClsName('');
    setShowNewCls(false);
  };

  const activeSheetItems = activeSheet
    ? items.filter((it) => it.sheetId === activeSheet.id)
    : [];

  return (
    <aside className="w-[252px] shrink-0 bg-white border-r border-slate-200 flex flex-col h-full select-none overflow-hidden">
      {/* Upload & Sample Section */}
      <div className="p-3 border-b border-slate-200 space-y-2">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`border border-dashed rounded-lg px-3 py-3 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-50/70'
              : 'border-slate-300/90 hover:border-blue-400 hover:bg-blue-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.dwg,.dxf,.bin,.feysel,.json,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-800">
            {isLoadingFiles ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            ) : (
              <FileUp className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span>{isLoadingFiles ? 'Loading...' : 'Upload Drawing'}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            CAD, PDF, image or .feysel
          </p>
        </div>

        <button
          type="button"
          onClick={onLoadSamplePlan}
          className="w-full py-1.5 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
          <span>Load Sample Plan</span>
        </button>
      </div>

      {/* Sheets List */}
      <div className="flex-1 min-h-0 flex flex-col border-b border-slate-200">
        <div className="px-3 py-2 flex items-center justify-between border-b border-slate-100 bg-white">
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Sheets
            </span>
            <span className="text-[11px] font-mono-tabular text-slate-400">{sheets.length}</span>
          </div>
          <div className="flex items-center gap-0.5">
            {onOpenGallery && (
              <button
                type="button"
                onClick={onOpenGallery}
                title="Sheet Gallery & Revision Compare"
                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            )}
            {onCollapse && (
              <button
                type="button"
                onClick={onCollapse}
                title="Hide left sidebar ([)"
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {sheets.length === 0 ? (
            <div className="py-8 px-3 text-center text-xs text-slate-400">
              Upload a CAD file (.DWG, .DXF, .BIN), multi-page PDF, .feysel project, or load the sample plan to start measuring.
            </div>
          ) : (
            sheets.map((sheet) => {
              const isActive = sheet.id === activeSheetId;
              const sheetItemCount = items.filter((i) => i.sheetId === sheet.id).length;

              return (
                <div
                  key={sheet.id}
                  onClick={() => onSelectSheet(sheet.id)}
                  className={`group rounded-lg border p-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'border-blue-400/80 bg-blue-50/40 ring-1 ring-blue-500/15'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-14 h-11 rounded border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                      <img
                        src={sheet.thumbnailUrl}
                        alt={sheet.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-mono-tabular font-semibold text-blue-700 truncate">
                          {sheet.sheetCode}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Remove sheet"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSheet(sheet.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-600 rounded transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {editingSheetId === sheet.id ? (
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => {
                            if (draftTitle.trim()) onUpdateSheetTitle(sheet.id, draftTitle.trim());
                            setEditingSheetId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (draftTitle.trim()) onUpdateSheetTitle(sheet.id, draftTitle.trim());
                              setEditingSheetId(null);
                            } else if (e.key === 'Escape') {
                              setEditingSheetId(null);
                            }
                          }}
                          className="mt-0.5 w-full text-xs px-1 py-0.5 border border-blue-400 rounded bg-white text-slate-900 outline-none"
                        />
                      ) : (
                        <p
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingSheetId(sheet.id);
                            setDraftTitle(sheet.title);
                          }}
                          title="Double-click to rename sheet"
                          className="text-xs font-medium text-slate-800 truncate mt-0.5"
                        >
                          {sheet.title}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                        <span>P.{sheet.pageNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {sheet.pixelsPerMeter
                            ? `${sheet.pixelsPerMeter.toFixed(1)} px/m`
                            : 'Uncalibrated'}
                        </span>
                        {sheetItemCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-slate-700">
                              {sheetItemCount}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* CAD Layers & Takeoff Classifications */}
      <div className="h-[46%] min-h-[210px] flex flex-col">
        <div className="px-3 py-2 flex items-center justify-between border-b border-slate-100 bg-white">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Layers
          </span>
          <button
            type="button"
            onClick={() => setShowNewCls((v) => !v)}
            title="Add classification"
            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {showNewCls && (
          <form
            onSubmit={handleCreateClassification}
            className="p-2.5 border-b border-slate-200 bg-slate-50 space-y-2"
          >
            <input
              type="text"
              placeholder="Classification name..."
              value={newClsName}
              onChange={(e) => setNewClsName(e.target.value)}
              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900 outline-none focus:border-blue-500"
            />
            <select
              value={newClsDivision}
              onChange={(e) => setNewClsDivision(e.target.value as BoqDivision)}
              className="w-full text-xs border border-slate-300 rounded px-1.5 py-1 bg-white text-slate-700"
            >
              <option value="Substructure / Superstructure Concrete">Concrete (m³)</option>
              <option value="Formwork">Formwork (m²)</option>
              <option value="Reinforcement Steel">Reinforcement Steel (kg)</option>
              <option value="Masonry & Blockwork">Masonry & Blockwork (m²)</option>
              <option value="Truss & Roofing">Truss & Roofing (m / m²)</option>
              <option value="Finishing">Finishing (m² / m)</option>
              <option value="MEP & Openings">MEP & Openings</option>
            </select>
            <div className="flex items-center justify-between gap-2">
              <select
                value={newClsType}
                onChange={(e) => setNewClsType(e.target.value as 'area' | 'linear' | 'count')}
                className="text-xs border border-slate-300 rounded px-1.5 py-1 bg-white text-slate-700"
              >
                <option value="area">Area (m²)</option>
                <option value="linear">Linear (m)</option>
                <option value="count">Count (ea)</option>
              </select>
              <div className="flex items-center gap-1">
                {PRESET_COLORS.slice(0, 5).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewClsColor(c)}
                    className={`w-4 h-4 rounded-sm border ${
                      newClsColor === c ? 'border-slate-900 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowNewCls(false)}
                className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 text-[11px] font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {classifications.map((cls) => {
            const isSelected = cls.id === activeClassificationId;
            const clsItems = activeSheetItems.filter((i) => i.classificationId === cls.id);

            let totalMetricText = '0';
            if (clsItems.length > 0 && activeSheet) {
              if (cls.defaultMeasureType === 'area') {
                const sumArea = clsItems.reduce(
                  (acc, it) =>
                    acc +
                    computeItemMetrics(it, activeSheet.pixelsPerMeter, cls.wallHeightMeters)
                      .areaM2,
                  0
                );
                totalMetricText = activeSheet.pixelsPerMeter
                  ? `${sumArea.toFixed(1)} m²`
                  : `${clsItems.length} poly`;
              } else if (cls.defaultMeasureType === 'linear') {
                const sumLen = clsItems.reduce(
                  (acc, it) =>
                    acc +
                    computeItemMetrics(it, activeSheet.pixelsPerMeter, cls.wallHeightMeters)
                      .perimeterM,
                  0
                );
                totalMetricText = activeSheet.pixelsPerMeter
                  ? `${sumLen.toFixed(1)} m`
                  : `${clsItems.length} run`;
              } else {
                totalMetricText = `${clsItems.length} ea`;
              }
            }

            return (
              <div
                key={cls.id}
                onClick={() => onSelectClassification(cls.id)}
                className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0 border border-black/10"
                    style={{ backgroundColor: cls.color }}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-xs truncate ${
                        isSelected ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                      }`}
                    >
                      {cls.name}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[150px]">
                      <span className="capitalize">{cls.defaultMeasureType}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{cls.boqDivision.split(' / ')[0]}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono-tabular text-slate-600">
                    {totalMetricText}
                  </span>
                  <button
                    type="button"
                    title={cls.visible ? 'Hide layer' : 'Show layer'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleClassificationVisibility(cls.id);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
                  >
                    {cls.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
