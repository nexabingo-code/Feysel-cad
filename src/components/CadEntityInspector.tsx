import React, { useState } from 'react';
import {
  Copy,
  FlipHorizontal,
  FlipVertical,
  Maximize,
  Move,
  RotateCw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import { CadNormalizedEntity } from '../utils/cadLoader';
import { CAD_QUICK_COLORS, CadEntityMetrics } from '../utils/cadEdit';

interface CadEntityInspectorProps {
  entity: CadNormalizedEntity;
  metrics: CadEntityMetrics | null;
  availableLayers: string[];
  onChangeLayer: (layer: string) => void;
  onChangeColor: (color: string) => void;
  onChangeText: (text: string) => void;
  onMove: (dxM: number, dyM: number) => void;
  onRotate: (angleDeg: number) => void;
  onScale: (factor: number) => void;
  onMirror: (axis: 'horizontal' | 'vertical') => void;
  onOffset: (distM: number) => void;
  onCopy: () => void;
  onExplode: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export const CadEntityInspector: React.FC<CadEntityInspectorProps> = ({
  entity,
  metrics,
  availableLayers,
  onChangeLayer,
  onChangeColor,
  onChangeText,
  onMove,
  onRotate,
  onScale,
  onMirror,
  onOffset,
  onCopy,
  onExplode,
  onDelete,
  onClose,
}) => {
  const [dxVal, setDxVal] = useState('0.5');
  const [dyVal, setDyVal] = useState('0');
  const [rotVal, setRotVal] = useState('90');
  const [scaleVal, setScaleVal] = useState('1.5');
  const [offsetVal, setOffsetVal] = useState('0.2');

  const canExplode = entity.kind === 'polyline' && entity.points.length > 2;
  const canOffset = entity.kind === 'polyline' || entity.kind === 'circle';

  return (
    <div
      className="absolute bottom-3 left-3 z-30 w-80 bg-[#1B1F26]/95 backdrop-blur-sm border border-[#38BDF8]/50 rounded-lg shadow-2xl overflow-hidden text-[11px] text-slate-200"
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-1.5 bg-[#12263A] border-b border-[#254A6D] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-sky-400" />
          <span className="font-semibold text-white uppercase tracking-wide">
            CAD {entity.kind}
          </span>
          {metrics?.closed && (
            <span className="text-[10px] text-sky-300 font-mono-tabular">Closed</span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 text-slate-400 hover:text-white rounded"
          aria-label="Close CAD entity inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2.5 space-y-2.5">
        {/* Metrics Readout */}
        {metrics && (
          <div className="grid grid-cols-3 gap-1.5 bg-[#13161B] rounded border border-[#2B323D] p-1.5 font-mono-tabular text-[10px]">
            <div>
              <div className="text-slate-500">Length</div>
              <div className="text-slate-100 font-semibold">
                {metrics.lengthM !== undefined ? `${metrics.lengthM.toFixed(2)}m` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">
                {metrics.radiusM !== undefined ? 'Radius' : 'Area'}
              </div>
              <div className="text-slate-100 font-semibold">
                {metrics.radiusM !== undefined
                  ? `${metrics.radiusM.toFixed(2)}m`
                  : metrics.areaM2 !== undefined
                  ? `${metrics.areaM2.toFixed(2)}m²`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Verts</div>
              <div className="text-slate-100 font-semibold">
                {metrics.vertexCount ?? 1}
              </div>
            </div>
          </div>
        )}

        {/* Layer & Color */}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-400">Layer</span>
            <select
              value={entity.layer}
              onChange={(e) => onChangeLayer(e.target.value)}
              className="w-full px-1.5 py-1 bg-[#12151A] border border-[#343C48] rounded text-slate-100 text-[11px] font-mono-tabular outline-none focus:border-sky-500"
            >
              {availableLayers.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-0.5">
            <span className="text-[10px] text-slate-400 block">Color</span>
            <div className="flex items-center gap-1 flex-wrap pt-0.5">
              {CAD_QUICK_COLORS.slice(0, 7).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onChangeColor(hex)}
                  className={`w-4 h-4 rounded-sm border ${
                    entity.color?.toLowerCase() === hex.toLowerCase()
                      ? 'border-white scale-110'
                      : 'border-white/25'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Editable Text Content */}
        {entity.kind === 'text' && (
          <label className="block space-y-0.5">
            <span className="text-[10px] text-slate-400">Text Content</span>
            <input
              type="text"
              value={entity.text}
              onChange={(e) => onChangeText(e.target.value)}
              className="w-full px-2 py-1 bg-[#12151A] border border-[#343C48] rounded text-white text-[11px] outline-none focus:border-sky-500"
            />
          </label>
        )}

        {/* Quick Modify Controls */}
        <div className="border-t border-[#2A313C] pt-2 space-y-1.5">
          <div className="flex items-center gap-1">
            <input
              type="number"
              step="0.1"
              value={dxVal}
              onChange={(e) => setDxVal(e.target.value)}
              className="w-14 px-1 py-0.5 bg-[#12151A] border border-[#343C48] rounded text-center font-mono-tabular text-[10px]"
              title="Move ΔX (m)"
            />
            <input
              type="number"
              step="0.1"
              value={dyVal}
              onChange={(e) => setDyVal(e.target.value)}
              className="w-14 px-1 py-0.5 bg-[#12151A] border border-[#343C48] rounded text-center font-mono-tabular text-[10px]"
              title="Move ΔY (m)"
            />
            <button
              type="button"
              onClick={() => onMove(parseFloat(dxVal) || 0, parseFloat(dyVal) || 0)}
              className="flex-1 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded flex items-center justify-center gap-1 text-[10px] font-medium"
            >
              <Move className="w-3 h-3 text-sky-400" />
              <span>Move (m)</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <input
              type="number"
              step="15"
              value={rotVal}
              onChange={(e) => setRotVal(e.target.value)}
              className="w-12 px-1 py-0.5 bg-[#12151A] border border-[#343C48] rounded text-center font-mono-tabular text-[10px]"
              title="Rotate angle (deg)"
            />
            <button
              type="button"
              onClick={() => onRotate(parseFloat(rotVal) || 90)}
              className="flex-1 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded flex items-center justify-center gap-1 text-[10px] font-medium"
            >
              <RotateCw className="w-3 h-3 text-sky-400" />
              <span>Rot°</span>
            </button>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={scaleVal}
              onChange={(e) => setScaleVal(e.target.value)}
              className="w-12 px-1 py-0.5 bg-[#12151A] border border-[#343C48] rounded text-center font-mono-tabular text-[10px]"
              title="Scale factor"
            />
            <button
              type="button"
              onClick={() => onScale(parseFloat(scaleVal) || 1)}
              className="flex-1 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded flex items-center justify-center gap-1 text-[10px] font-medium"
            >
              <Maximize className="w-3 h-3 text-sky-400" />
              <span>Scale</span>
            </button>
          </div>

          {canOffset && (
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="0.1"
                value={offsetVal}
                onChange={(e) => setOffsetVal(e.target.value)}
                className="w-16 px-1 py-0.5 bg-[#12151A] border border-[#343C48] rounded text-center font-mono-tabular text-[10px]"
                title="Offset distance (m)"
              />
              <button
                type="button"
                onClick={() => onOffset(parseFloat(offsetVal) || 0.2)}
                className="flex-1 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded text-[10px] font-medium"
              >
                Offset (m)
              </button>
            </div>
          )}

          {/* Action Icon Strip */}
          <div className="flex items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={onCopy}
              title="Copy / Duplicate"
              className="flex-1 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded flex items-center justify-center gap-1 text-[10px]"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={() => onMirror('horizontal')}
              title="Mirror Left/Right"
              className="px-2 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMirror('vertical')}
              title="Mirror Top/Bottom"
              className="px-2 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded"
            >
              <FlipVertical className="w-3.5 h-3.5" />
            </button>
            {canExplode && (
              <button
                type="button"
                onClick={onExplode}
                title="Explode polyline into individual lines"
                className="px-2 py-1 bg-[#262E3A] hover:bg-[#313B4B] rounded text-amber-300"
              >
                <Scissors className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onDelete}
              title="Delete CAD entity (Del)"
              className="px-2 py-1 bg-red-500/20 hover:bg-red-500/35 text-red-300 rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
