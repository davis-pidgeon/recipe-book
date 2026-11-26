export const OFFLINE_QUEUE_KEY = "rb_offline_grocery_queue";
export const OFFLINE_QUEUE_EVENT = "rb-offline-queue-changed";

export type OfflineGroceryEntry =
  | {
      kind: "line";
      weekStartKey: string;
      lineKey: string;
      checked: boolean;
      updatedAt: number;
    }
  | {
      kind: "manual";
      id: string;
      checked: boolean;
      updatedAt: number;
    };

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function entryKey(entry: OfflineGroceryEntry): string {
  return entry.kind === "line"
    ? `line:${entry.weekStartKey}:${entry.lineKey}`
    : `manual:${entry.id}`;
}

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

export function readGroceryQueue(storage: StorageLike | null = getDefaultStorage()): OfflineGroceryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeGroceryQueue(
  entries: OfflineGroceryEntry[],
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    if (entries.length === 0) {
      storage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(entries));
    }
    notifyQueueChanged();
  } catch {
    // Ignore storage quota/availability errors in private mode
  }
}

export type OfflineGroceryInput =
  | {
      kind: "line";
      weekStartKey: string;
      lineKey: string;
      checked: boolean;
      updatedAt?: number;
    }
  | {
      kind: "manual";
      id: string;
      checked: boolean;
      updatedAt?: number;
    };

export function enqueueGroceryToggle(
  entry: OfflineGroceryInput,
  storage: StorageLike | null = getDefaultStorage(),
): OfflineGroceryEntry[] {
  const fullEntry = {
    ...entry,
    updatedAt: entry.updatedAt ?? Date.now(),
  } as OfflineGroceryEntry;
  const targetKey = entryKey(fullEntry);
  const current = readGroceryQueue(storage).filter((item) => entryKey(item) !== targetKey);
  const next = [...current, fullEntry];
  writeGroceryQueue(next, storage);
  return next;
}

export function getQueuedLineToggle(
  weekStartKey: string,
  lineKey: string,
  storage: StorageLike | null = getDefaultStorage(),
): boolean | undefined {
  const found = readGroceryQueue(storage).find(
    (entry) =>
      entry.kind === "line" &&
      entry.weekStartKey === weekStartKey &&
      entry.lineKey === lineKey,
  );
  return found?.checked;
}

export function getQueuedManualToggle(
  id: string,
  storage: StorageLike | null = getDefaultStorage(),
): boolean | undefined {
  const found = readGroceryQueue(storage).find(
    (entry) => entry.kind === "manual" && entry.id === id,
  );
  return found?.checked;
}

export async function defaultToggleSender(entry: OfflineGroceryEntry): Promise<boolean> {
  const res = await fetch("/api/grocery/toggle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
  return res.ok;
}

export async function flushGroceryQueue(
  sender: (entry: OfflineGroceryEntry) => Promise<boolean> = defaultToggleSender,
  storage: StorageLike | null = getDefaultStorage(),
): Promise<{ synced: number; remaining: number }> {
  const queue = readGroceryQueue(storage);
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OfflineGroceryEntry[] = [];
  let synced = 0;

  for (const entry of queue) {
    try {
      const ok = await sender(entry);
      if (ok) {
        synced += 1;
      } else {
        remaining.push(entry);
      }
    } catch {
      remaining.push(entry);
    }
  }

  writeGroceryQueue(remaining, storage);
  return { synced, remaining: remaining.length };
}
