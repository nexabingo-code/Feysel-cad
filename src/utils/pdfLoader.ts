import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PlanSheet, StructuralGridConfig } from '../types/takeoff';
import { isCadFileName, loadCadFile } from './cadLoader';
import {
  buildGridConfigFromDetectedAxes,
  cachePdfPageGeometry,
  extractAxesFromPdfGeometry,
  extractPdfPageGeometry,
} from './pdfGridExtractor';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function makeThumbnailFromCanvas(sourceCanvas: HTMLCanvasElement, targetWidth = 240): string {
  const ratio = sourceCanvas.height / sourceCanvas.width;
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = targetWidth;
  thumbCanvas.height = Math.max(1, Math.round(targetWidth * ratio));
  const ctx = thumbCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    ctx.drawImage(sourceCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  return thumbCanvas.toDataURL('image/png');
}

export async function loadPlanFiles(files: FileList | File[]): Promise<PlanSheet[]> {
  const results: PlanSheet[] = [];
  const fileArray = Array.from(files);

  for (const file of fileArray) {
    if (isCadFileName(file.name)) {
      const cadSheets = await loadCadFile(file);
      results.push(...cadSheets);
      continue;
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      const buffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        // Render at high architectural resolution (target ~2000px longest side, max scale 2.5)
        const maxDim = Math.max(baseViewport.width, baseViewport.height);
        const renderScale = Math.min(2.5, Math.max(1.2, 2000 / maxDim));
        const viewport = page.getViewport({ scale: renderScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const [geom] = await Promise.all([
          extractPdfPageGeometry(page, viewport),
          page.render({
            canvasContext: ctx,
            viewport,
            canvas,
          }).promise,
        ]);

        const sheetId = `sheet-${Date.now()}-${pageNum}-${Math.random().toString(36).slice(2, 7)}`;
        cachePdfPageGeometry(sheetId, geom);

        // Auto-detect structural grid axes from PDF vector/text when high-confidence grid exists
        let autoGrid: StructuralGridConfig | undefined;
        let autoPpm: number | null = null;
        if (geom.segments.length >= 8) {
          const detected = extractAxesFromPdfGeometry(geom, {
            sensitivity: 'balanced',
            minSpanRatio: 0.38,
            minGapPx: 42,
            preferDashed: true,
            swapXYLabels: false,
            yUpward: false,
          });
          if (detected.xAxes.length >= 2 && detected.yAxes.length >= 2) {
            const ppm = detected.suggestedPixelsPerMeter ?? 72;
            const built = buildGridConfigFromDetectedAxes(detected, ppm, { yUpward: false });
            if (built) {
              autoGrid = built.grid;
              if (detected.suggestedPixelsPerMeter) {
                autoPpm = detected.suggestedPixelsPerMeter;
              }
            }
          }
        }

        const imageDataUrl = canvas.toDataURL('image/png');
        const thumbnailUrl = makeThumbnailFromCanvas(canvas, 240);

        results.push({
          id: sheetId,
          fileName: file.name,
          pageNumber: pageNum,
          sheetCode: `P-${String(pageNum).padStart(2, '0')}`,
          title: `${file.name.replace(/\.pdf$/i, '')} (Page ${pageNum})`,
          discipline: 'Architectural / Structural',
          labelStatus: 'done',
          imageDataUrl,
          thumbnailUrl,
          width: canvas.width,
          height: canvas.height,
          pixelsPerMeter: autoPpm,
          structuralGrid: autoGrid,
        });
      }
    } else if (file.type.startsWith('image/')) {
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Invalid image ${file.name}`));
        el.src = imageDataUrl;
      });

      // Normalize to canvas so oversized photos are bounded to 2200px max edge for snappy canvas/AI
      const maxEdge = Math.max(img.naturalWidth, img.naturalHeight);
      const scale = maxEdge > 2200 ? 2200 / maxEdge : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const normalizedDataUrl = canvas.toDataURL('image/png');
      const thumbnailUrl = makeThumbnailFromCanvas(canvas, 240);

      results.push({
        id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        pageNumber: 1,
        sheetCode: 'A1.01',
        title: file.name.replace(/\.[^.]+$/, ''),
        discipline: 'Architectural / Structural',
        labelStatus: 'done',
        imageDataUrl: normalizedDataUrl,
        thumbnailUrl,
        width: canvas.width,
        height: canvas.height,
        pixelsPerMeter: null,
      });
    }
  }

  return results;
}
