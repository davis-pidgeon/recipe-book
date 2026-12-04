import { describe, expect, it } from "vitest";
import {
  draftBadgeKind,
  isNewlyDraftedSlot,
  seenDraftStorageKey,
} from "./draftHighlight";

describe("draftHighlight helpers", () => {
  it("builds per-week localStorage keys", () => {
    expect(seenDraftStorageKey("2026-12-04")).toBe("recipe-book:seen-draft:2026-12-04");
  });

  it("returns null badge for manual slots or synced weeks", () => {
    expect(draftBadgeKind(null, "draft")).toBeNull();
    expect(draftBadgeKind(undefined, "draft")).toBeNull();
    expect(draftBadgeKind("Home Cooked", "synced")).toBeNull();
    expect(draftBadgeKind("Eating Out / Calendar", "synced")).toBeNull();
  });

  it("distinguishes calendar vs drafted meal badges while unsynced", () => {
    expect(draftBadgeKind("Home Cooked", "draft")).toBe("draft");
    expect(draftBadgeKind("Batch Prep", "approved")).toBe("draft");
    expect(draftBadgeKind("Quick Staple", null)).toBe("draft");
    expect(draftBadgeKind("Eating Out / Calendar", "draft")).toBe("cal");
  });

  it("identifies newly drafted slots within transaction tolerance", () => {
    const draftedAt = "2026-12-04T21:00:05.000Z";
    expect(
      isNewlyDraftedSlot({
        sourceStatus: "Home Cooked",
        slotUpdatedAt: "2026-12-04T21:00:04.200Z",
        activeGlowDraftedAt: draftedAt,
        weekSyncStatus: "draft",
      }),
    ).toBe(true);

    expect(
      isNewlyDraftedSlot({
        sourceStatus: "Home Cooked",
        slotUpdatedAt: "2026-12-04T20:55:00.000Z",
        activeGlowDraftedAt: draftedAt,
        weekSyncStatus: "draft",
      }),
    ).toBe(false);

    expect(
      isNewlyDraftedSlot({
        sourceStatus: null,
        slotUpdatedAt: "2026-12-04T21:00:05.000Z",
        activeGlowDraftedAt: draftedAt,
        weekSyncStatus: "draft",
      }),
    ).toBe(false);

    expect(
      isNewlyDraftedSlot({
        sourceStatus: "Home Cooked",
        slotUpdatedAt: "2026-12-04T21:00:05.000Z",
        activeGlowDraftedAt: null,
        weekSyncStatus: "draft",
      }),
    ).toBe(false);
  });
});
