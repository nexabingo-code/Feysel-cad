import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Layers,
  Lock,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { CAD_QUICK_COLORS, CadLayerInfo } from '../utils/cadEdit';

interface CadLayerPanelProps {
  layers: CadLayerInfo[];
  activeLayer: string;
  onSelectActiveLayer: (name: string) => void;
  onToggleHidden: (name: string) => void;
  onToggleLocked: (name: string) => void;
  onIsolateLayer: (name: string) => void;
  onShowAllLayers: () => void;
  onChangeLayerColor: (name: string, color: string) => void;
  onAddLayer: (name: string, color: string) => void;
  onDeleteLayer: (name: string) => void;
  onClose: () => void;
}

export const CadLayerPanel: React.FC<CadLayerPanelProps> = ({
  layers,
  activeLayer,
  onSelectActiveLayer,
  onToggleHidden,
  onToggleLocked,
  onIsolateLayer,
  onShowAllLayers,
  onChangeLayerColor,
  onAddLayer,
  onDeleteLayer,
  onClose,
}) => {
  const [newLayerName, setNewLayerName] = useState('');
  const [newLayerColor, setNewLayerColor] = useState('#38BDF8');
  const [colorPickerLayer, setColorPickerLayer] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  const filtered = filterText.trim()
    ? layers.filter((l) => l.name.toLowerCase().includes(filterText.trim().toLowerCase()))
    : layers;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newLayerName.trim();
    if (!cleaned) return;
    onAddLayer(cleaned, newLayerColor);
    setNewLayerName('');
  };

  return (
    <div
      className="absolute top-3 right-3 z-30 w-80 max-h-[76%] bg-[#1C2026]/95 backdrop-blur-sm border border-[#363E4A] rounded-lg shadow-2xl flex flex-col overflow-hidden text-xs text-slate-200"
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-2 bg-[#16191E] border-b border-[#2D333C] flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          <span>CAD Layer Properties</span>
          <span className="font-mono-tabular text-[10px] text-slate-400">
            ({layers.length})
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onShowAllLayers}
            className="px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-[#2A313C] rounded"
            title="Show all CAD layers"
          >
            Show All
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CAD layer manager"
            className="p-1 text-slate-400 hover:text-white hover:bg-[#2A313C] rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter + Add Layer */}
      <div className="p-2.5 border-b border-[#2D333C] space-y-2 bg-[#191D23]">
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter layers..."
          className="w-full px-2 py-1 text-[11px] bg-[#12151A] border border-[#333B46] rounded text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
        />
        <form onSubmit={handleAdd} className="flex items-center gap-1.5">
          <input
            type="color"
            value={newLayerColor}
            onChange={(e) => setNewLayerColor(e.target.value)}
            title="New layer color"
            className="w-6 h-6 p-0 border border-[#3B4350] rounded bg-transparent cursor-pointer shrink-0"
          />
          <input
            type="text"
            value={newLayerName}
            onChange={(e) => setNewLayerName(e.target.value)}
            placeholder="New layer (e.g. A-FURN)"
            className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-[#12151A] border border-[#333B46] rounded text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={!newLayerName.trim()}
            className="px-2 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white rounded text-[11px] font-medium flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* Layer Rows */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#252B34]">
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-slate-500">
            No CAD layers yet. Open a DWG/DXF or add a layer above.
          </div>
        ) : (
          filtered.map((layer) => {
            const isActive = layer.name === activeLayer;
            return (
              <div key={layer.name} className="relative">
                <div
                  className={`px-2.5 py-1.5 flex items-center gap-1.5 hover:bg-[#242A33] transition-colors ${
                    isActive ? 'bg-[#1D2D44]/80' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleHidden(layer.name)}
                    title={layer.hidden ? 'Show layer' : 'Hide layer'}
                    className={`p-1 rounded ${
                      layer.hidden
                        ? 'text-slate-600 hover:text-slate-300'
                        : 'text-sky-400 hover:bg-[#2D3542]'
                    }`}
                  >
                    {layer.hidden ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleLocked(layer.name)}
                    title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                    className={`p-1 rounded ${
                      layer.locked
                        ? 'text-amber-400 hover:bg-[#2D3542]'
                        : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {layer.locked ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Unlock className="w-3 h-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setColorPickerLayer((cur) => (cur === layer.name ? null : layer.name))
                    }
                    title="Change layer color"
                    className="w-3.5 h-3.5 rounded-sm border border-white/30 shrink-0"
                    style={{ backgroundColor: layer.color }}
                  />

                  <button
                    type="button"
                    onClick={() => onSelectActiveLayer(layer.name)}
                    onDoubleClick={() => onIsolateLayer(layer.name)}
                    title="Click to set active layer · Double-click to isolate"
                    className="flex-1 min-w-0 text-left px-1 truncate"
                  >
                    <span
                      className={`text-[11px] font-mono-tabular ${
                        isActive ? 'text-sky-300 font-semibold' : layer.hidden ? 'text-slate-500 line-through' : 'text-slate-200'
                      }`}
                    >
                      {layer.name}
                    </span>
                  </button>

                  <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0 pr-1">
                    {layer.count}
                  </span>

                  {layer.name !== '0' && (
                    <button
                      type="button"
                      onClick={() => onDeleteLayer(layer.name)}
                      title="Delete layer and its entities"
                      className="p-1 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {colorPickerLayer === layer.name && (
                  <div className="px-3 py-2 bg-[#14171C] border-t border-[#2D333C] flex items-center gap-1.5 flex-wrap">
                    {CAD_QUICK_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          onChangeLayerColor(layer.name, hex);
                          setColorPickerLayer(null);
                        }}
                        className="w-4 h-4 rounded-sm border border-white/30 hover:scale-110 transition-transform"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="px-3 py-1.5 bg-[#16191E] border-t border-[#2D333C] text-[10px] text-slate-400 flex items-center justify-between">
        <span>Active: <strong className="text-sky-300 font-mono-tabular">{activeLayer}</strong></span>
        <span>Dbl-click to isolate</span>
      </div>
    </div>
  );
};
