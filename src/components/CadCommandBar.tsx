import React, { useMemo, useRef, useState } from 'react';
import { ChevronUp, GripVertical, Wrench, X } from 'lucide-react';

export interface CadCommandDef {
  cmd: string;
  aliases: string[];
  desc: string;
}

export const CAD_COMMANDS: CadCommandDef[] = [
  { cmd: 'LINE', aliases: ['L'], desc: 'Draw CAD line segment' },
  { cmd: 'PLINE', aliases: ['PL'], desc: 'Draw polyline / beam / wall' },
  { cmd: 'RECT', aliases: ['REC', 'BOX'], desc: 'Draw rectangle' },
  { cmd: 'CIRCLE', aliases: ['C'], desc: 'Draw circle' },
  { cmd: 'ARC', aliases: ['A'], desc: 'Draw 3-point CAD arc' },
  { cmd: 'TEXT', aliases: ['T', 'MT', 'MTEXT'], desc: 'Place CAD text note' },
  { cmd: 'AREA', aliases: ['P', 'POLY'], desc: 'Draw polygon area' },
  { cmd: 'MOVE', aliases: ['M'], desc: 'Move selected object by Δx, Δy' },
  { cmd: 'COPY', aliases: ['CO', 'CP'], desc: 'Duplicate selected object' },
  { cmd: 'ROTATE', aliases: ['RO'], desc: 'Rotate selected object' },
  { cmd: 'SCALE', aliases: ['SC'], desc: 'Scale selected object' },
  { cmd: 'MIRROR', aliases: ['MI'], desc: 'Mirror selected object' },
  { cmd: 'OFFSET', aliases: ['O'], desc: 'Offset selected CAD polyline/circle' },
  { cmd: 'EXPLODE', aliases: ['X'], desc: 'Explode polyline into lines' },
  { cmd: 'ERASE', aliases: ['E', 'DEL', 'DELETE'], desc: 'Delete selected object' },
  { cmd: 'LAYER', aliases: ['LA', 'LAY'], desc: 'Toggle CAD Layer Manager' },
  { cmd: 'DIST', aliases: ['DI', 'MEASURE'], desc: 'Measure distance (Tape)' },
  { cmd: 'ZOOM', aliases: ['Z', 'ZE', 'EXTENTS'], desc: 'Zoom extents / fit sheet' },
  { cmd: 'OPEN', aliases: ['OPENFILE'], desc: 'Open CAD (.dwg / .dxf) file' },
  { cmd: 'NEWCAD', aliases: ['NEW'], desc: 'New blank CAD drawing' },
  { cmd: 'SAVE', aliases: ['QSAVE'], desc: 'Save project on computer' },
  { cmd: 'SAVEAS', aliases: ['BACKUP'], desc: 'Save project copy on computer' },
  { cmd: 'EXPORT', aliases: ['DXF'], desc: 'Export drawing to AutoCAD .DXF' },
  { cmd: 'UNDO', aliases: ['U'], desc: 'Undo last action' },
  { cmd: 'REDO', aliases: ['RE'], desc: 'Redo last action' },
  { cmd: 'GRID', aliases: ['G'], desc: 'Toggle reference grid' },
];

interface CadCommandBarProps {
  lastMessage: string;
  onExecuteCommand: (rawCmd: string, arg?: string) => boolean;
}

export const CadCommandBar: React.FC<CadCommandBarProps> = ({
  lastMessage,
  onExecuteCommand,
}) => {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [showHistoryPopup, setShowHistoryPopup] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    const q = value.trim().split(/\s+/)[0]?.toUpperCase() || '';
    if (!q || !focused) return [];
    return CAD_COMMANDS.filter(
      (c) =>
        c.cmd.startsWith(q) ||
        c.aliases.some((a) => a.startsWith(q)) ||
        c.desc.toUpperCase().includes(q)
    ).slice(0, 7);
  }, [value, focused]);

  const run = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toUpperCase();
    const arg = parts.slice(1).join(' ');
    onExecuteCommand(cmd, arg || undefined);
    setHistory((prev) => [trimmed, ...prev.filter((h) => h !== trimmed)].slice(0, 20));
    setHistoryIdx(-1);
    setValue('');
  };

  return (
    <div
      className="pointer-events-auto relative w-full max-w-[660px] mx-auto select-none"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Command Autocomplete Popup */}
      {suggestions.length > 0 && (
        <div className="absolute left-7 bottom-full mb-1 w-72 bg-[#232A34] border border-[#455163] rounded shadow-2xl overflow-hidden z-50">
          {suggestions.map((s) => (
            <button
              key={s.cmd}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                run(s.cmd);
              }}
              className="w-full px-2.5 py-1.5 text-left hover:bg-[#314155] flex items-center justify-between gap-2 text-[11px] transition-colors"
            >
              <span className="font-mono-tabular font-semibold text-sky-300">
                {s.cmd}
                {s.aliases.length > 0 && (
                  <span className="text-slate-400 font-normal ml-1">({s.aliases[0]})</span>
                )}
              </span>
              <span className="text-slate-300 truncate text-[10px]">{s.desc}</span>
            </button>
          ))}
        </div>
      )}

      {/* Expandable History Drawer */}
      {showHistoryPopup && suggestions.length === 0 && (
        <div className="absolute left-0 right-0 bottom-full mb-1 bg-[#222933]/96 border border-[#455163] rounded shadow-2xl overflow-hidden z-50 backdrop-blur-xs">
          <div className="px-2.5 py-1 bg-[#1B212A] border-b border-[#343D4B] flex items-center justify-between text-[10px] text-slate-300">
            <span className="font-semibold tracking-wide">Command History</span>
            <button
              type="button"
              onClick={() => setShowHistoryPopup(false)}
              className="text-slate-400 hover:text-white"
              aria-label="Close command history"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="max-h-32 overflow-y-auto px-2.5 py-1.5 space-y-1 font-mono-tabular text-[11px]">
            {lastMessage && (
              <div className="text-sky-300 truncate">{lastMessage}</div>
            )}
            {history.length === 0 ? (
              <div className="text-slate-400 text-[10px]">
                No commands run yet. Try L, PL, REC, C, A, T, LA, Z, SAVE, or DXF.
              </div>
            ) : (
              history.map((item, idx) => (
                <button
                  key={`${item}-${idx}`}
                  type="button"
                  onClick={() => run(item)}
                  className="block w-full text-left text-slate-200 hover:text-white hover:bg-[#2F3947] px-1.5 py-0.5 rounded transition-colors"
                >
                  &gt; {item}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Authentic AutoCAD Floating Command Line Bar */}
      <div className="h-[27px] bg-[#E9ECEF] border border-[#5C6673] rounded-[3px] shadow-[0_4px_16px_rgba(0,0,0,0.45)] flex items-stretch overflow-hidden text-[11px]">
        {/* Left Grip / Close Handle */}
        <div
          className="px-1 bg-[#2D3540] border-r border-[#475261] flex items-center text-[#9AA5B4]"
          title="Command Line"
        >
          <GripVertical className="w-3 h-3" />
        </div>

        {/* Wrench / Command List Button */}
        <button
          type="button"
          onClick={() => setShowHistoryPopup((v) => !v)}
          title="Show command history & shortcuts"
          className="px-1.5 bg-[#DFE4EA] hover:bg-[#CBD3DD] border-r border-[#B8C2CE] text-[#334155] flex items-center transition-colors shrink-0"
        >
          <Wrench className="w-3 h-3" />
        </button>

        {/* Main White/Light Input Well */}
        <div className="flex-1 min-w-0 bg-white flex items-center px-2 gap-2">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onFocus={() => setFocused(true)}
            onBlur={() => window.setTimeout(() => setFocused(false), 140)}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                run(value);
              } else if (e.key === 'ArrowUp' && history.length > 0) {
                e.preventDefault();
                const nextIdx = Math.min(history.length - 1, historyIdx + 1);
                setHistoryIdx(nextIdx);
                setValue(history[nextIdx]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const nextIdx = historyIdx - 1;
                if (nextIdx < 0) {
                  setHistoryIdx(-1);
                  setValue('');
                } else {
                  setHistoryIdx(nextIdx);
                  setValue(history[nextIdx]);
                }
              } else if (e.key === 'Escape') {
                setValue('');
                setShowHistoryPopup(false);
                inputRef.current?.blur();
              }
            }}
            placeholder="Type a command"
            aria-label="CAD Command Line"
            className="flex-1 min-w-0 bg-transparent text-[#0F172A] placeholder:text-[#64748B] font-mono-tabular text-[11px] outline-none"
          />

          {lastMessage && !value && (
            <span className="text-[10px] font-mono-tabular text-[#475569] truncate max-w-[230px] hidden sm:inline">
              {lastMessage}
            </span>
          )}

          {value && (
            <button
              type="button"
              onClick={() => setValue('')}
              className="text-[#64748B] hover:text-[#0F172A]"
              aria-label="Clear command input"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Right History Expand Chevron */}
        <button
          type="button"
          onClick={() => setShowHistoryPopup((v) => !v)}
          title={showHistoryPopup ? 'Hide command history' : 'Expand command history'}
          aria-label="Toggle command history"
          className="px-1.5 bg-[#DFE4EA] hover:bg-[#CBD3DD] border-l border-[#B8C2CE] text-[#334155] flex items-center transition-colors shrink-0"
        >
          <ChevronUp
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              showHistoryPopup ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </div>
  );
};
