import {
  isRcDetailComponentType,
  PlanSheet,
  RebarDetailConfig,
  RebarEntry,
  TakeoffClassification,
  TakeoffItem,
} from '../types/takeoff';
import {
  computeMemberRebarDetail,
  detailedLineToRebarEntry,
  resolveItemComponentType,
} from './rebarDetailing';
import { CONTINUOUS_GB_MEMBER_ID } from './continuousGradeBeam';

/**
 * Remove any duplicate RebarEntry rows sharing the same id, preserving order.
 */
export function deduplicateRebarEntriesById(entries: RebarEntry[]): RebarEntry[] {
  const seen = new Set<string>();
  const out: RebarEntry[] = [];
  for (const e of entries) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

/**
 * Remove orphaned RebarEntry rows whose linked TakeoffItem no longer exists.
 * Preserves manual rows (no memberItemId) and Continuous Grade Beam rows.
 */
export function pruneOrphanedRebarEntries(
  entries: RebarEntry[],
  remainingItemIds: Set<string>,
  remainingSheetIds?: Set<string>
): RebarEntry[] {
  return entries.filter((r) => {
    if (remainingSheetIds && r.sheetId && !remainingSheetIds.has(r.sheetId)) {
      return false;
    }
    if (!r.memberItemId || r.memberItemId === CONTINUOUS_GB_MEMBER_ID) {
      return true;
    }
    return remainingItemIds.has(r.memberItemId);
  });
}

/**
 * Returns the set of sheetIds where the unified Continuous Grade Beam
 * is currently synced into the BBS.
 */
export function getContinuousGbSheetIds(entries: RebarEntry[]): Set<string> {
  const set = new Set<string>();
  for (const r of entries) {
    if (r.memberItemId === CONTINUOUS_GB_MEMBER_ID) {
      set.add(r.sheetId || '__global__');
    }
  }
  return set;
}

/**
 * Enforce strict mutual exclusion per sheet between:
 *  - unified Continuous Grade Beam entries (`memberItemId === CONTINUOUS_GB_MEMBER_ID`), and
 *  - individual `grade-beam` member entries on that same sheet.
 *
 * When `preferMode === 'continuous'`, any individual grade-beam rows on sheets
 * that have a Continuous Grade Beam are dropped.
 * When `preferMode === 'individual'`, Continuous Grade Beam rows on `targetSheetIds`
 * are dropped.
 */
export function enforceGradeBeamExclusivity(
  entries: RebarEntry[],
  items: TakeoffItem[],
  classifications: TakeoffClassification[],
  preferMode: 'continuous' | 'individual',
  targetSheetIds?: Set<string>
): RebarEntry[] {
  const clsMap = new Map(classifications.map((c) => [c.id, c]));
  const itemMap = new Map(items.map((it) => [it.id, it]));

  const isGradeBeamEntry = (r: RebarEntry): boolean => {
    if (!r.memberItemId || r.memberItemId === CONTINUOUS_GB_MEMBER_ID) return false;
    const it = itemMap.get(r.memberItemId);
    if (!it) return false;
    return resolveItemComponentType(it, clsMap.get(it.classificationId)) === 'grade-beam';
  };

  if (preferMode === 'continuous') {
    const cgbSheets = targetSheetIds ?? getContinuousGbSheetIds(entries);
    if (cgbSheets.size === 0) return entries;
    const hasGlobal = cgbSheets.has('__global__');
    return entries.filter((r) => {
      if (!isGradeBeamEntry(r)) return true;
      const it = itemMap.get(r.memberItemId!);
      const shId = r.sheetId || it?.sheetId || '';
      if (hasGlobal || cgbSheets.has(shId)) return false;
      return true;
    });
  }

  // preferMode === 'individual'
  const sheetsToClear =
    targetSheetIds ??
    new Set(
      entries
        .filter(isGradeBeamEntry)
        .map((r) => r.sheetId || itemMap.get(r.memberItemId!)?.sheetId || '')
    );
  if (sheetsToClear.size === 0) return entries;
  return entries.filter((r) => {
    if (r.memberItemId !== CONTINUOUS_GB_MEMBER_ID) return true;
    const shId = r.sheetId || '';
    if (sheetsToClear.has(shId) || sheetsToClear.has('__global__')) return false;
    return true;
  });
}

/**
 * Recompute linked RebarEntry rows (and member reinforcementSummary / rebarDetail)
 * for any changed TakeoffItems that already have linked rebar rows.
 *
 * - If an item was switched from RC to non-RC, its stale rebar rows are removed.
 * - If an item is a grade-beam on a sheet covered by Continuous Grade Beam,
 *   no duplicate individual grade-beam rows are emitted.
 * - If an item has NO linked rebar rows yet, it is left untouched (no unwanted noise).
 */
export function syncLinkedRebarForItems(params: {
  items: TakeoffItem[];
  rebarEntries: RebarEntry[];
  sheets: PlanSheet[];
  classifications: TakeoffClassification[];
  changedItemIds: string[];
  resetDetailForIds?: Set<string>;
}): { items: TakeoffItem[]; rebarEntries: RebarEntry[]; changed: boolean } {
  const {
    items,
    rebarEntries,
    sheets,
    classifications,
    changedItemIds,
    resetDetailForIds,
  } = params;

  if (changedItemIds.length === 0 || rebarEntries.length === 0) {
    return { items, rebarEntries, changed: false };
  }

  const changedSet = new Set(changedItemIds);
  const linkedItemIds = new Set<string>();
  for (const r of rebarEntries) {
    if (r.memberItemId && changedSet.has(r.memberItemId)) {
      linkedItemIds.add(r.memberItemId);
    }
  }

  if (linkedItemIds.size === 0) {
    return { items, rebarEntries, changed: false };
  }

  const clsMap = new Map(classifications.map((c) => [c.id, c]));
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));
  const cgbSheets = getContinuousGbSheetIds(rebarEntries);
  const hasGlobalCgb = cgbSheets.has('__global__');

  const summaryById = new Map<string, string | undefined>();
  const detailById = new Map<string, RebarDetailConfig | undefined>();
  const newEntriesById = new Map<string, RebarEntry[]>();
  const stamp = Date.now();
  let seq = 0;

  for (const it of items) {
    if (!linkedItemIds.has(it.id)) continue;
    const cls = clsMap.get(it.classificationId);
    const compType = resolveItemComponentType(it, cls);

    if (!isRcDetailComponentType(compType)) {
      // Converted to non-RC (e.g. HCB wall, door, finishing): drop stale steel
      newEntriesById.set(it.id, []);
      summaryById.set(it.id, undefined);
      detailById.set(it.id, undefined);
      continue;
    }

    if (compType === 'grade-beam' && (hasGlobalCgb || cgbSheets.has(it.sheetId))) {
      // Covered by Continuous Grade Beam on this sheet: drop individual duplicates
      newEntriesById.set(it.id, []);
      continue;
    }

    const sh = sheetMap.get(it.sheetId);
    const workingItem: TakeoffItem =
      resetDetailForIds && resetDetailForIds.has(it.id)
        ? { ...it, dimensions: { ...it.dimensions, rebarDetail: undefined } }
        : it;

    const out = computeMemberRebarDetail(workingItem, cls, sh?.pixelsPerMeter ?? null);
    summaryById.set(it.id, out.summaryText);
    detailById.set(it.id, out.detail);
    newEntriesById.set(
      it.id,
      out.lines.map((line) => ({
        ...detailedLineToRebarEntry(line),
        id: `rebar-${stamp}-${seq++}-${Math.random().toString(36).slice(2, 6)}`,
      }))
    );
  }

  const nextItems = items.map((it) => {
    if (!linkedItemIds.has(it.id)) return it;
    const hasSummaryUpdate = summaryById.has(it.id);
    const hasDetailUpdate = detailById.has(it.id);
    if (!hasSummaryUpdate && !hasDetailUpdate) return it;
    return {
      ...it,
      reinforcementSummary: hasSummaryUpdate ? summaryById.get(it.id) : it.reinforcementSummary,
      dimensions: hasDetailUpdate
        ? { ...it.dimensions, rebarDetail: detailById.get(it.id) }
        : it.dimensions,
    };
  });

  const retained = rebarEntries.filter(
    (r) => !r.memberItemId || !newEntriesById.has(r.memberItemId)
  );
  const appended: RebarEntry[] = [];
  for (const list of newEntriesById.values()) {
    appended.push(...list);
  }

  return {
    items: nextItems,
    rebarEntries: deduplicateRebarEntriesById([...retained, ...appended]),
    changed: true,
  };
}

/**
 * Update just the human-readable member label inside linked RebarEntry rows
 * when a user renames a member mark or label, preserving manual bar edits.
 */
export function renameLinkedRebarMemberLabel(
  entries: RebarEntry[],
  item: TakeoffItem,
  newLabel: string
): RebarEntry[] {
  const clean = newLabel.trim();
  if (!clean) return entries;
  let touched = false;
  const next = entries.map((r) => {
    if (r.memberItemId !== item.id) return r;
    const oldPart = (item.memberMark || item.label || '').trim();
    if (oldPart && r.member.startsWith(oldPart)) {
      const updated = `${clean}${r.member.slice(oldPart.length)}`;
      if (updated !== r.member) {
        touched = true;
        return { ...r, member: updated };
      }
    }
    return r;
  });
  return touched ? next : entries;
}
