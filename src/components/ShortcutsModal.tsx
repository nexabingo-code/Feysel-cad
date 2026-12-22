import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string; desc: string }>;
}> = [
  {
    title: 'Project & History',
    items: [
      { keys: 'Ctrl + S / Cmd + S', desc: 'Save project to browser storage / cloud' },
      { keys: 'Ctrl + Z / Cmd + Z', desc: 'Undo takeoff, grid, rebar, or spec action' },
      { keys: 'Ctrl + Y / Ctrl + Shift + Z', desc: 'Redo undone action' },
      { keys: '[  /  ]', desc: 'Toggle left Sheets sidebar / right BOQ panel' },
      { keys: '?', desc: 'Open or close keyboard shortcuts guide' },
    ],
  },
  {
    title: '2D CAD Tracing & Navigation',
    items: [
      { keys: 'Scroll Wheel', desc: 'Zoom cursor-centered (up to 4000%)' },
      { keys: 'Middle-Drag / Space + Drag', desc: 'Pan across drawing sheet' },
      { keys: 'Double-Click / Enter', desc: 'Complete active Polygon or Polyline' },
      { keys: 'Right-Click / Backspace', desc: 'Undo last placed vertex while drawing' },
      { keys: 'Esc', desc: 'Cancel active tool draw & return to Select' },
      { keys: 'Right-Click Grid Line', desc: 'Open grid axis menu (Rename, Edit C/C, Insert, Delete)' },
      { keys: 'Del / Backspace', desc: 'Delete selected traced item or selected grid line' },
    ],
  },
  {
    title: 'Core Manual Workflows',
    items: [
      { keys: '1. Drafting', desc: 'Manual 2D CAD tracing, grid editing, snapping & scale calibration' },
      { keys: '2. Bar Schedule', desc: 'Manual Bar Bending Schedule (marks, shape codes, legs, weights)' },
      { keys: '3. Takeoff', desc: 'Manual member quantities, BOQ rates, .DXF & Excel export' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold tracking-tight">
              FEYSEL CAD Shortcuts & Workflow Reference
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {group.title}
              </h3>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50/40">
                {group.items.map((row) => (
                  <div
                    key={row.keys}
                    className="px-3 py-2 flex items-center justify-between gap-4"
                  >
                    <span className="text-slate-700">{row.desc}</span>
                    <kbd className="px-2 py-0.5 text-[11px] font-mono-tabular font-semibold bg-white border border-slate-300 rounded text-slate-800 whitespace-nowrap shrink-0">
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
