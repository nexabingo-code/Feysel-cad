import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Calculator,
  CornerDownLeft,
  Download,
  FileCode2,
  FileSpreadsheet,
  GitCompare,
  Layers,
  PenTool,
  Ruler,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { PlanSheet, RebarEntry, TakeoffItem, ToolMode } from '../types/takeoff';
import { UnitSystem } from '../utils/openTakeoffData';

export interface CommandPaletteAction {
  id: string;
  group: 'Workspace' | 'Tools' | 'Sheets' | 'Items' | 'Bar Marks' | 'Actions';
  label: string;
  subtitle?: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  sheets: PlanSheet[];
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  unitSystem: UnitSystem;
  onSetWorkspaceMode: (mode: 'drafting' | 'bar-schedule' | 'takeoff' | 'estimate' | 'bim' | '3d') => void;
  onSelectTool: (tool: ToolMode) => void;
  onSelectSheet: (sheetId: string) => void;
  onFocusItem: (itemId: string, sheetId: string) => void;
  onOpenSheetGallery: () => void;
  onOpenRebarStudio: () => void;
  onOpenCadExport: () => void;
  onExportIfc?: () => void;
  onExportExcel: () => void;
  onToggleUnits: () => void;
  onLoadSamplePlan: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  sheets,
  items,
  rebarEntries,
  unitSystem,
  onSetWorkspaceMode,
  onSelectTool,
  onSelectSheet,
  onFocusItem,
  onOpenSheetGallery,
  onOpenRebarStudio,
  onOpenCadExport,
  onExportIfc,
  onExportExcel,
  onToggleUnits,
  onLoadSamplePlan,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const list: CommandPaletteAction[] = [
      {
        id: 'mode-drafting',
        group: 'Workspace',
        label: 'Drafting Workspace',
        subtitle: '2D CAD drawing, grids & calibration',
        onRun: () => onSetWorkspaceMode('drafting'),
      },
      {
        id: 'mode-bbs',
        group: 'Workspace',
        label: 'Bar Schedule (BBS)',
        subtitle: 'Manual bending schedule & diameter totals',
        onRun: () => onSetWorkspaceMode('bar-schedule'),
      },
      {
        id: 'mode-takeoff',
        group: 'Workspace',
        label: 'Takeoff & BOQ',
        subtitle: 'Measurements, specs & unit rates',
        onRun: () => onSetWorkspaceMode('takeoff'),
      },
      {
        id: 'mode-estimate',
        group: 'Workspace',
        label: 'Estimate & Bidding',
        subtitle: 'Assemblies, readiness checks, proposals, addenda & RFIs',
        onRun: () => onSetWorkspaceMode('estimate'),
      },
      {
        id: 'mode-bim',
        group: 'Workspace',
        label: 'BIM Hub (Levels, Clashes & IFC)',
        subtitle: 'Multi-storey levels, clash detection, IFC schedules & 4D timeline',
        onRun: () => onSetWorkspaceMode('bim'),
      },
      {
        id: 'mode-3d',
        group: 'Workspace',
        label: '3D Structural View',
        subtitle: 'Interactive 3D structural preview',
        onRun: () => onSetWorkspaceMode('3d'),
      },
      {
        id: 'act-gallery',
        group: 'Actions',
        label: 'Sheet Gallery & Revision Compare',
        subtitle: 'Browse sheets or overlay two drawings',
        onRun: onOpenSheetGallery,
      },
      {
        id: 'act-units',
        group: 'Actions',
        label: `Switch Units to ${unitSystem === 'metric' ? 'Imperial (ft / sf / cy)' : 'Metric (m / m² / m³)'}`,
        subtitle: `Currently ${unitSystem === 'metric' ? 'Metric' : 'Imperial'}`,
        onRun: onToggleUnits,
      },
      {
        id: 'act-rebar-studio',
        group: 'Actions',
        label: 'Open Rebar Detailing Studio',
        onRun: onOpenRebarStudio,
      },
      {
        id: 'act-export-dxf',
        group: 'Actions',
        label: 'Export AutoCAD (.dxf)',
        onRun: onOpenCadExport,
      },
      ...(onExportIfc
        ? [
            {
              id: 'act-export-ifc',
              group: 'Actions' as const,
              label: 'Export OpenBIM IFC4 (.ifc)',
              subtitle: 'ISO 10303-21 STEP model for Revit / Navisworks / ArchiCAD',
              onRun: onExportIfc,
            },
          ]
        : []),
      {
        id: 'act-export-xlsx',
        group: 'Actions',
        label: 'Export Excel BOQ (.xlsx)',
        onRun: onExportExcel,
      },
      {
        id: 'act-sample',
        group: 'Actions',
        label: 'Load Sample Floor Plan',
        onRun: onLoadSamplePlan,
      },
      {
        id: 'tool-select',
        group: 'Tools',
        label: 'Select Tool',
        shortcut: 'V',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('select');
        },
      },
      {
        id: 'tool-polygon',
        group: 'Tools',
        label: 'Polygon Area',
        shortcut: 'P',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('polygon');
        },
      },
      {
        id: 'tool-rect',
        group: 'Tools',
        label: 'Rectangle Area',
        shortcut: 'R',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('rectangle');
        },
      },
      {
        id: 'tool-linear',
        group: 'Tools',
        label: 'Linear Run (Wall / Beam)',
        shortcut: 'L',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('linear');
        },
      },
      {
        id: 'tool-count',
        group: 'Tools',
        label: 'Count Stamp',
        shortcut: 'C',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('count');
        },
      },
      {
        id: 'tool-calibrate',
        group: 'Tools',
        label: 'Calibrate Scale (2-Point)',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('calibrate');
        },
      },
      {
        id: 'tool-measure',
        group: 'Tools',
        label: 'Tape Measure',
        shortcut: 'M',
        onRun: () => {
          onSetWorkspaceMode('drafting');
          onSelectTool('measure');
        },
      },
    ];

    sheets.forEach((s) => {
      list.push({
        id: `sheet-${s.id}`,
        group: 'Sheets',
        label: `${s.sheetCode} — ${s.title}`,
        subtitle: s.pixelsPerMeter ? `${s.pixelsPerMeter.toFixed(1)} px/m` : 'Uncalibrated',
        onRun: () => {
          onSelectSheet(s.id);
          onSetWorkspaceMode('drafting');
        },
      });
    });

    items.slice(0, 60).forEach((it) => {
      list.push({
        id: `item-${it.id}`,
        group: 'Items',
        label: it.memberMark ? `${it.memberMark} · ${it.label}` : it.label,
        subtitle: `${it.geometryType}${it.componentType ? ` · ${it.componentType}` : ''}`,
        onRun: () => {
          onSetWorkspaceMode('takeoff');
          onFocusItem(it.id, it.sheetId);
        },
      });
    });

    rebarEntries.slice(0, 40).forEach((r) => {
      list.push({
        id: `rebar-${r.id}`,
        group: 'Bar Marks',
        label: `${r.barMark} — ${r.member}`,
        subtitle: `Ø${r.diameterMm} · ${r.numBars} bars · ${r.shapeLengthM.toFixed(2)} m`,
        onRun: () => onSetWorkspaceMode('bar-schedule'),
      });
    });

    return list;
  }, [
    sheets,
    items,
    rebarEntries,
    unitSystem,
    onSetWorkspaceMode,
    onSelectTool,
    onSelectSheet,
    onFocusItem,
    onOpenSheetGallery,
    onOpenRebarStudio,
    onOpenCadExport,
    onExportIfc,
    onExportExcel,
    onToggleUnits,
    onLoadSamplePlan,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 18);
    return actions
      .filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.group.toLowerCase().includes(q) ||
          (a.subtitle && a.subtitle.toLowerCase().includes(q))
      )
      .slice(0, 24);
  }, [actions, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const getIcon = (action: CommandPaletteAction) => {
    if (action.id === 'mode-drafting') return <PenTool className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'mode-bbs') return <Table2 className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'mode-takeoff') return <Calculator className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'mode-estimate') return <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />;
    if (action.id === 'mode-bim') return <Layers className="w-3.5 h-3.5 text-blue-600" />;
    if (action.id === 'mode-3d') return <Box className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'act-gallery') return <GitCompare className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'act-export-dxf') return <FileCode2 className="w-3.5 h-3.5 text-slate-400" />;
    if (action.id === 'act-export-ifc') return <Layers className="w-3.5 h-3.5 text-sky-600" />;
    if (action.id === 'act-export-xlsx') return <Download className="w-3.5 h-3.5 text-slate-400" />;
    if (action.group === 'Tools') return <Ruler className="w-3.5 h-3.5 text-slate-400" />;
    return <Layers className="w-3.5 h-3.5 text-slate-400" />;
  };

  const runSelected = (action: CommandPaletteAction | undefined) => {
    if (!action) return;
    onClose();
    action.onRun();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-900/35 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-slate-100">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runSelected(filtered[selectedIndex]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Jump to sheet, tool, takeoff item, bar mark, or command..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              No matching commands, sheets, or items.
            </div>
          ) : (
            filtered.map((action, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => runSelected(action)}
                  className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-blue-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {getIcon(action)}
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{action.label}</div>
                      {action.subtitle && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {action.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-slate-400">{action.group}</span>
                    {action.shortcut && (
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-500 bg-slate-100 rounded border border-slate-200">
                        {action.shortcut}
                      </kbd>
                    )}
                    {isSelected && <CornerDownLeft className="w-3 h-3 text-blue-500" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
