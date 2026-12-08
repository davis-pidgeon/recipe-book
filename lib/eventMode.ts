"use client";

import { useSyncExternalStore } from "react";
import { ACTIVE_EVENT, isEventActive, type AppEvent, type AppEventId } from "./events";

export const EVENT_EFFECTS_STORAGE_KEY = "recipe-book:event-effects";
const EVENT_EFFECTS_CHANGE_EVENT = "recipe-book:event-effects-change";

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const effectListeners = new Set<() => void>();
const snowPauseListeners = new Set<() => void>();
let snowPauseCount = 0;

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readEventEffectsEnabled(
  storage: StorageLike | null = defaultStorage(),
  activeEvent: AppEvent | null = ACTIVE_EVENT,
): boolean {
  if (!activeEvent) return false;
  if (!storage) return true;
  try {
    const raw = storage.getItem(EVENT_EFFECTS_STORAGE_KEY);
    if (raw === "0" || raw === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export function writeEventEffectsEnabled(
  enabled: boolean,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return enabled;
  try {
    storage.setItem(EVENT_EFFECTS_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
  return enabled;
}

function notifyEffectListeners() {
  for (const listener of effectListeners) {
    listener();
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(EVENT_EFFECTS_CHANGE_EVENT));
  }
}

export function setEventEffectsEnabled(
  enabled: boolean,
  storage: StorageLike | null = defaultStorage(),
): void {
  writeEventEffectsEnabled(enabled, storage);
  notifyEffectListeners();
}

function subscribeEventEffects(onStoreChange: () => void): () => void {
  effectListeners.add(onStoreChange);
  if (typeof window === "undefined") {
    return () => {
      effectListeners.delete(onStoreChange);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === EVENT_EFFECTS_STORAGE_KEY) {
      onStoreChange();
    }
  };
  const onCustom = () => onStoreChange();
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT_EFFECTS_CHANGE_EVENT, onCustom);
  return () => {
    effectListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT_EFFECTS_CHANGE_EVENT, onCustom);
  };
}

function getEffectsServerSnapshot(): boolean {
  return ACTIVE_EVENT !== null;
}

export function useEventEffectsEnabled(eventId?: AppEventId): boolean {
  const enabled = useSyncExternalStore(
    subscribeEventEffects,
    () => readEventEffectsEnabled(),
    getEffectsServerSnapshot,
  );
  if (!ACTIVE_EVENT) return false;
  if (eventId && !isEventActive(eventId)) return false;
  return enabled;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onStoreChange);
    return () => mq.removeEventListener("change", onStoreChange);
  }
  mq.addListener(onStoreChange);
  return () => mq.removeListener(onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
}

function notifySnowPauseListeners() {
  for (const listener of snowPauseListeners) {
    listener();
  }
}

export function getSnowOverlayPaused(): boolean {
  return snowPauseCount > 0;
}

/**
 * Ref-counted pause helper so distraction-sensitive views (e.g. CookSheet)
 * cleanly pause background snowfall while open. Returns an idempotent release fn.
 */
export function acquireSnowOverlayPause(): () => void {
  snowPauseCount += 1;
  notifySnowPauseListeners();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    snowPauseCount = Math.max(0, snowPauseCount - 1);
    notifySnowPauseListeners();
  };
}

export function resetSnowOverlayPausesForTest(): void {
  snowPauseCount = 0;
  notifySnowPauseListeners();
}

function subscribeSnowPause(onStoreChange: () => void): () => void {
  snowPauseListeners.add(onStoreChange);
  return () => {
    snowPauseListeners.delete(onStoreChange);
  };
}

export function useSnowOverlayPaused(): boolean {
  return useSyncExternalStore(
    subscribeSnowPause,
    getSnowOverlayPaused,
    () => false,
  );
}
