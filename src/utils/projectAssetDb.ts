import { PlanSheet } from '../types/takeoff';
import { CadDrawingData, getCachedCadDrawing } from './cadLoader';
import { getCachedPdfPageGeometry, PdfPageGeometry } from './pdfGridExtractor';

const DB_NAME = 'feysel_cad_assets_db';
const DB_VERSION = 1;
const STORE_NAME = 'sheet_assets';

export interface StoredSheetAssets {
  key: string;
  projectId: string;
  sheetId: string;
  imageDataUrl?: string;
  thumbnailUrl?: string;
  cadData?: CadDrawingData | null;
  pdfGeom?: PdfPageGeometry | null;
  updatedAt: string;
}

export function makeSheetAssetKey(projectId: string, sheetId: string): string {
  return `${projectId}::${sheetId}`;
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_project', 'projectId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProjectAssetsToDb(
  projectId: string,
  sheets: PlanSheet[]
): Promise<boolean> {
  const db = await openAssetDb();
  if (!db) return false;

  const existingAssets = await loadProjectAssetsFromDb(projectId);
  const keepKeys = new Set(sheets.map((s) => makeSheetAssetKey(projectId, s.id)));
  const now = new Date().toISOString();

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      for (const oldKey of existingAssets.keys()) {
        if (!keepKeys.has(oldKey)) {
          store.delete(oldKey);
        }
      }

      for (const sheet of sheets) {
        const key = makeSheetAssetKey(projectId, sheet.id);
        const prev = existingAssets.get(key);
        const imageDataUrl =
          sheet.imageDataUrl && !sheet.imageDataUrl.startsWith('idb:')
            ? sheet.imageDataUrl
            : prev?.imageDataUrl || '';
        const thumbnailUrl =
          sheet.thumbnailUrl && !sheet.thumbnailUrl.startsWith('idb:')
            ? sheet.thumbnailUrl
            : prev?.thumbnailUrl || '';
        const cadData = getCachedCadDrawing(sheet.id) ?? prev?.cadData ?? null;
        const pdfGeom = getCachedPdfPageGeometry(sheet.id) ?? prev?.pdfGeom ?? null;

        const record: StoredSheetAssets = {
          key,
          projectId,
          sheetId: sheet.id,
          imageDataUrl,
          thumbnailUrl,
          cadData,
          pdfGeom,
          updatedAt: now,
        };
        store.put(record);
      }

      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadProjectAssetsFromDb(
  projectId: string
): Promise<Map<string, StoredSheetAssets>> {
  const result = new Map<string, StoredSheetAssets>();
  const db = await openAssetDb();
  if (!db) return result;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_project');
      const req = index.getAll(projectId);

      req.onsuccess = () => {
        const rows = (req.result || []) as StoredSheetAssets[];
        for (const row of rows) {
          result.set(row.key, row);
        }
        db.close();
        resolve(result);
      };
      req.onerror = () => {
        db.close();
        resolve(result);
      };
    } catch {
      db.close();
      resolve(result);
    }
  });
}

export async function deleteProjectAssetsFromDb(projectId: string): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_project');
      const req = index.getAllKeys(projectId);
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const k of keys) {
          store.delete(k);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
