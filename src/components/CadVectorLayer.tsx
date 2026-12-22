import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  adaptCadColorForDarkMode,
  CadDrawingData,
  CadNormalizedEntity,
} from '../utils/cadLoader';

interface CadVectorLayerProps {
  cadData: CadDrawingData;
  cadRevision?: number;
  sheetWidth: number;
  sheetHeight: number;
  transform: { scale: number; tx: number; ty: number };
  viewMode: 'normal' | 'dim' | 'blueprint';
  viewportRef: React.RefObject<HTMLDivElement | null>;
  hiddenLayers?: Set<string>;
  layerColorOverrides?: Record<string, string>;
  selectedEntityIndex?: number | null;
}

interface IndexedEntity {
  index: number;
  ent: CadNormalizedEntity;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  lightColor: string;
  darkColor: string;
}

export const CadVectorLayer: React.FC<CadVectorLayerProps> = ({
  cadData,
  cadRevision = 0,
  sheetWidth,
  sheetHeight,
  transform,
  viewMode,
  viewportRef,
  hiddenLayers,
  layerColorOverrides,
  selectedEntityIndex = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewSize, setViewSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setViewSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [viewportRef]);

  const indexedEntities = useMemo<IndexedEntity[]>(() => {
    const darkCache = new Map<string, string>();
    const getDark = (hex: string) => {
      let cached = darkCache.get(hex);
      if (!cached) {
        cached = adaptCadColorForDarkMode(hex);
        darkCache.set(hex, cached);
      }
      return cached;
    };

    const out: IndexedEntity[] = [];
    for (let idx = 0; idx < cadData.entities.length; idx++) {
      const ent = cadData.entities[idx];
      if (ent.kind === 'insert') continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      if (ent.kind === 'polyline') {
        for (const pt of ent.points) {
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.y > maxY) maxY = pt.y;
        }
      } else if (ent.kind === 'circle') {
        minX = ent.center.x - ent.radius;
        maxX = ent.center.x + ent.radius;
        minY = ent.center.y - ent.radius;
        maxY = ent.center.y + ent.radius;
      } else if (ent.kind === 'text') {
        const pad = Math.max(24, ent.heightPx * Math.max(4, ent.text.length * 0.75));
        minX = ent.pos.x - pad;
        maxX = ent.pos.x + pad;
        minY = ent.pos.y - pad;
        maxY = ent.pos.y + pad;
      }

      if (!Number.isFinite(minX) || !Number.isFinite(minY)) continue;
      const resolvedBaseColor =
        layerColorOverrides?.[ent.layer] || ent.color || '#0F172A';
      out.push({
        index: idx,
        ent,
        minX,
        minY,
        maxX,
        maxY,
        lightColor: resolvedBaseColor,
        darkColor: getDark(resolvedBaseColor),
      });
    }
    return out;
    // cadRevision explicitly invalidates when entities are edited in-place or replaced
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadData, cadRevision, layerColorOverrides]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || viewSize.width <= 0 || viewSize.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelW = Math.max(1, Math.round(viewSize.width * dpr));
    const pixelH = Math.max(1, Math.round(viewSize.height * dpr));

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewSize.width, viewSize.height);

    const { scale, tx, ty } = transform;
    const isDark = viewMode === 'blueprint';
    const isDim = viewMode === 'dim';

    const sheetLeft = tx;
    const sheetTop = ty;
    const sheetW = sheetWidth * scale;
    const sheetH = sheetHeight * scale;

    ctx.save();
    ctx.fillStyle = isDark ? '#09111E' : '#FFFFFF';
    ctx.fillRect(sheetLeft, sheetTop, sheetW, sheetH);
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(sheetLeft, sheetTop, sheetW, sheetH);

    ctx.beginPath();
    ctx.rect(sheetLeft, sheetTop, sheetW, sheetH);
    ctx.clip();

    ctx.globalAlpha = isDim ? 0.36 : 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const visMinX = -tx / scale - 8 / scale;
    const visMaxX = (viewSize.width - tx) / scale + 8 / scale;
    const visMinY = -ty / scale - 8 / scale;
    const visMaxY = (viewSize.height - ty) / scale + 8 / scale;

    const solidStroke =
      (scale >= 2.5 ? 1.55 : scale >= 0.75 ? 1.35 : scale >= 0.35 ? 1.15 : 0.95) +
      (isDark ? 0.1 : 0);
    const dashedStroke =
      (scale >= 2.5 ? 1.25 : scale >= 0.75 ? 1.1 : scale >= 0.35 ? 0.95 : 0.8) +
      (isDark ? 0.08 : 0);
    const simplifyInScreen = scale < 1.5;

    let activeDashed = false;
    let activeStrokeColor = '';
    let activeLineWidth = -1;
    let selectedItem: IndexedEntity | null = null;

    for (let idx = 0; idx < indexedEntities.length; idx++) {
      const item = indexedEntities[idx];
      if (hiddenLayers?.has(item.ent.layer)) continue;
      if (item.index === selectedEntityIndex) {
        selectedItem = item;
      }
      if (
        item.maxX < visMinX ||
        item.minX > visMaxX ||
        item.maxY < visMinY ||
        item.minY > visMaxY
      ) {
        continue;
      }

      const color = isDark ? item.darkColor : item.lightColor;
      const ent = item.ent;

      if (ent.kind === 'polyline') {
        const pts = ent.points;
        if (pts.length < 2) continue;

        const lw = ent.dashed ? dashedStroke : solidStroke;
        if (color !== activeStrokeColor) {
          ctx.strokeStyle = color;
          activeStrokeColor = color;
        }
        if (lw !== activeLineWidth) {
          ctx.lineWidth = lw;
          activeLineWidth = lw;
        }
        if (ent.dashed !== activeDashed) {
          ctx.setLineDash(ent.dashed ? [9, 5] : []);
          activeDashed = ent.dashed;
        }

        ctx.beginPath();
        let lastX = pts[0].x * scale + tx;
        let lastY = pts[0].y * scale + ty;
        ctx.moveTo(lastX, lastY);

        const lastIdx = pts.length - 1;
        for (let i = 1; i <= lastIdx; i++) {
          const sx = pts[i].x * scale + tx;
          const sy = pts[i].y * scale + ty;
          if (
            simplifyInScreen &&
            i < lastIdx &&
            pts.length > 4 &&
            Math.abs(sx - lastX) + Math.abs(sy - lastY) < 0.35
          ) {
            continue;
          }
          ctx.lineTo(sx, sy);
          lastX = sx;
          lastY = sy;
        }
        if (ent.closed) ctx.closePath();
        ctx.stroke();
      } else if (ent.kind === 'circle') {
        const r = ent.radius * scale;
        if (r < 0.35) continue;

        const lw = ent.dashed ? dashedStroke : solidStroke;
        if (color !== activeStrokeColor) {
          ctx.strokeStyle = color;
          activeStrokeColor = color;
        }
        if (lw !== activeLineWidth) {
          ctx.lineWidth = lw;
          activeLineWidth = lw;
        }
        if (ent.dashed !== activeDashed) {
          ctx.setLineDash(ent.dashed ? [8, 4] : []);
          activeDashed = ent.dashed;
        }

        ctx.beginPath();
        ctx.arc(ent.center.x * scale + tx, ent.center.y * scale + ty, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ent.kind === 'text') {
        const fontPx = ent.heightPx * scale;
        if (fontPx < 5.5) continue;
        const clampedFontPx = Math.min(180, fontPx);
        const vx = ent.pos.x * scale + tx;
        const vy = ent.pos.y * scale + ty;

        ctx.save();
        ctx.translate(vx, vy);
        if (ent.rotationDeg) {
          ctx.rotate((-ent.rotationDeg * Math.PI) / 180);
        }
        ctx.fillStyle = color;
        ctx.font = `600 ${clampedFontPx.toFixed(1)}px Inter, system-ui, sans-serif`;
        ctx.textBaseline = 'bottom';
        ctx.fillText(ent.text, 0, 0);
        ctx.restore();
      }
    }

    // AutoCAD selection highlight + blue grip handles
    if (selectedItem) {
      const ent = selectedItem.ent;
      ctx.globalAlpha = 1;
      ctx.setLineDash([6, 3]);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.4;

      const drawGrip = (gx: number, gy: number) => {
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0EA5E9';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.25;
        ctx.fillRect(gx - 4, gy - 4, 8, 8);
        ctx.strokeRect(gx - 4, gy - 4, 8, 8);
        ctx.restore();
      };

      if (ent.kind === 'polyline' && ent.points.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(ent.points[0].x * scale + tx, ent.points[0].y * scale + ty);
        for (let i = 1; i < ent.points.length; i++) {
          ctx.lineTo(ent.points[i].x * scale + tx, ent.points[i].y * scale + ty);
        }
        if (ent.closed) ctx.closePath();
        ctx.stroke();

        const gripStep = Math.max(1, Math.ceil(ent.points.length / 20));
        for (let i = 0; i < ent.points.length; i += gripStep) {
          drawGrip(ent.points[i].x * scale + tx, ent.points[i].y * scale + ty);
        }
      } else if (ent.kind === 'circle') {
        const cx = ent.center.x * scale + tx;
        const cy = ent.center.y * scale + ty;
        const r = Math.max(1, ent.radius * scale);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        drawGrip(cx, cy);
        drawGrip(cx + r, cy);
        drawGrip(cx - r, cy);
        drawGrip(cx, cy + r);
        drawGrip(cx, cy - r);
      } else if (ent.kind === 'text') {
        const bx = selectedItem.minX * scale + tx;
        const by = selectedItem.minY * scale + ty;
        const bw = Math.max(18, (selectedItem.maxX - selectedItem.minX) * scale);
        const bh = Math.max(14, (selectedItem.maxY - selectedItem.minY) * scale);
        ctx.strokeRect(bx, by, bw, bh);
        drawGrip(ent.pos.x * scale + tx, ent.pos.y * scale + ty);
      }
    }

    ctx.restore();
  }, [
    indexedEntities,
    sheetWidth,
    sheetHeight,
    transform,
    viewMode,
    viewSize,
    hiddenLayers,
    selectedEntityIndex,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
    />
  );
};
