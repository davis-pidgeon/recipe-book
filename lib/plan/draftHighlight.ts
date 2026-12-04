export const DRAFT_GLOW_DURATION_MS = 3500;

export function seenDraftStorageKey(weekStartKey: string): string {
  return `recipe-book:seen-draft:${weekStartKey}`;
}

export type DraftBadgeKind = "draft" | "cal";

export function draftBadgeKind(
  sourceStatus: string | null | undefined,
  weekSyncStatus: string | null | undefined,
): DraftBadgeKind | null {
  if (!sourceStatus || weekSyncStatus === "synced") return null;
  if (sourceStatus === "Eating Out / Calendar") return "cal";
  return "draft";
}

export function isNewlyDraftedSlot(opts: {
  sourceStatus: string | null | undefined;
  slotUpdatedAt: string | null | undefined;
  activeGlowDraftedAt: string | null | undefined;
  weekSyncStatus: string | null | undefined;
  toleranceMs?: number;
}): boolean {
  if (draftBadgeKind(opts.sourceStatus, opts.weekSyncStatus) === null) return false;
  if (!opts.activeGlowDraftedAt || !opts.slotUpdatedAt) return false;

  const draftedMs = Date.parse(opts.activeGlowDraftedAt);
  const slotMs = Date.parse(opts.slotUpdatedAt);
  if (Number.isNaN(draftedMs) || Number.isNaN(slotMs)) return false;

  const tolerance = opts.toleranceMs ?? 5000;
  return slotMs >= draftedMs - tolerance;
}
