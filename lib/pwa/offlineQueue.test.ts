import { describe, expect, it } from "vitest";
import {
  enqueueGroceryToggle,
  flushGroceryQueue,
  getQueuedLineToggle,
  getQueuedManualToggle,
  readGroceryQueue,
  type OfflineGroceryEntry,
  type StorageLike,
} from "./offlineQueue";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("offline grocery check-off queue", () => {
  it("deduplicates repeated toggles for the same line and manual item", () => {
    const storage = makeMemoryStorage();

    enqueueGroceryToggle(
      { kind: "line", weekStartKey: "2026-11-20", lineKey: "milk", checked: true },
      storage,
    );
    enqueueGroceryToggle(
      { kind: "line", weekStartKey: "2026-11-20", lineKey: "milk", checked: false },
      storage,
    );
    enqueueGroceryToggle({ kind: "manual", id: "m1", checked: true }, storage);

    const queue = readGroceryQueue(storage);
    expect(queue).toHaveLength(2);
    expect(getQueuedLineToggle("2026-11-20", "milk", storage)).toBe(false);
    expect(getQueuedManualToggle("m1", storage)).toBe(true);
  });

  it("flushes succeeded items and preserves failed ones", async () => {
    const storage = makeMemoryStorage();
    enqueueGroceryToggle(
      { kind: "line", weekStartKey: "2026-11-20", lineKey: "eggs", checked: true },
      storage,
    );
    enqueueGroceryToggle({ kind: "manual", id: "m2", checked: true }, storage);

    const seen: OfflineGroceryEntry[] = [];
    const result = await flushGroceryQueue(async (entry) => {
      seen.push(entry);
      return entry.kind === "line";
    }, storage);

    expect(seen).toHaveLength(2);
    expect(result).toEqual({ synced: 1, remaining: 1 });
    expect(readGroceryQueue(storage)).toHaveLength(1);
    expect(getQueuedManualToggle("m2", storage)).toBe(true);
    expect(getQueuedLineToggle("2026-11-20", "eggs", storage)).toBeUndefined();
  });
});
