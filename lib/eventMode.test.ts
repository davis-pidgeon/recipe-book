import { beforeEach, describe, expect, it } from "vitest";
import {
  EVENT_EFFECTS_STORAGE_KEY,
  acquireSnowOverlayPause,
  getSnowOverlayPaused,
  readEventEffectsEnabled,
  resetSnowOverlayPausesForTest,
  setEventEffectsEnabled,
  writeEventEffectsEnabled,
  type StorageLike,
} from "./eventMode";
import { ACTIVE_EVENT } from "./events";

function makeMemoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe("eventMode state helpers", () => {
  beforeEach(() => {
    resetSnowOverlayPausesForTest();
  });

  it("defaults to enabled while an event is active and persists off/on changes", () => {
    const storage = makeMemoryStorage();
    expect(readEventEffectsEnabled(storage, ACTIVE_EVENT)).toBe(true);

    setEventEffectsEnabled(false, storage);
    expect(storage.map.get(EVENT_EFFECTS_STORAGE_KEY)).toBe("0");
    expect(readEventEffectsEnabled(storage, ACTIVE_EVENT)).toBe(false);

    writeEventEffectsEnabled(true, storage);
    expect(storage.map.get(EVENT_EFFECTS_STORAGE_KEY)).toBe("1");
    expect(readEventEffectsEnabled(storage, ACTIVE_EVENT)).toBe(true);
  });

  it("stays disabled when ACTIVE_EVENT is null regardless of stored value", () => {
    const storage = makeMemoryStorage();
    storage.setItem(EVENT_EFFECTS_STORAGE_KEY, "1");
    expect(readEventEffectsEnabled(storage, null)).toBe(false);
  });

  it("ref-counts snowfall pauses with idempotent release functions", () => {
    expect(getSnowOverlayPaused()).toBe(false);

    const releaseA = acquireSnowOverlayPause();
    const releaseB = acquireSnowOverlayPause();
    expect(getSnowOverlayPaused()).toBe(true);

    releaseA();
    releaseA(); // double-release must not undercount releaseB
    expect(getSnowOverlayPaused()).toBe(true);

    releaseB();
    expect(getSnowOverlayPaused()).toBe(false);
  });
});
