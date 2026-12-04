"use client";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { DAY_LABELS, isWeekend, mergeSlotsForDay } from "@/lib/plan/slots";
import {
  draftBadgeKind,
  isNewlyDraftedSlot,
  seenDraftStorageKey,
} from "@/lib/plan/draftHighlight";
import SlotCell from "./SlotCell";
import AddSlotButton from "./AddSlotButton";
import RecipePickerSheet, { type RecipeOption } from "./RecipePickerSheet";
import CookSheet from "./CookSheet";
import { removeCustomSlot } from "@/lib/plan/actions";

const glowListeners = new Set<() => void>();
const activeSessionGlows = new Map<string, string>();
const expiredGlowKeys = new Set<string>();
const pendingExpireTimers = new Map<string, number>();

function subscribeGlowState(onStoreChange: () => void): () => void {
  glowListeners.add(onStoreChange);
  return () => {
    glowListeners.delete(onStoreChange);
  };
}

function notifyGlowState() {
  for (const listener of glowListeners) {
    listener();
  }
}

function getGlowServerSnapshot(): null {
  return null;
}

function readActiveGlowDraftedAt(weekStartKey: string, draftedAt: string | null): string | null {
  if (!draftedAt) return null;
  const glowKey = `${weekStartKey}:${draftedAt}`;
  if (expiredGlowKeys.has(glowKey)) return null;
  if (activeSessionGlows.get(weekStartKey) === draftedAt) return draftedAt;

  try {
    const seen = window.localStorage.getItem(seenDraftStorageKey(weekStartKey));
    if (seen === draftedAt) return null;
  } catch {
    // ignore storage errors in restricted contexts
  }
  return draftedAt;
}

function expireGlowKey(weekStartKey: string, draftedAt: string, glowKey: string) {
  expiredGlowKeys.add(glowKey);
  if (activeSessionGlows.get(weekStartKey) === draftedAt) {
    activeSessionGlows.delete(weekStartKey);
  }
  notifyGlowState();
}

type Slot = {
  dayIndex: number;
  slotKey: string;
  label: string;
  sortOrder: number;
  note: string | null;
  recipe: { id: string; title: string } | null;
  scale: number;
  sourceStatus?: string | null;
  updatedAt?: string | null;
};

type OpenSlot = {
  dayIndex: number;
  slotKey: string;
  label: string;
  sortOrder: number;
  note: string | null;
  scale: number;
  recipeId: string | null;
};

export default function PlanGrid({
  weekStartKey,
  slots,
  recipes,
  weekSyncStatus = null,
  weekDraftedAt = null,
}: {
  weekStartKey: string;
  slots: Slot[];
  recipes: RecipeOption[];
  weekSyncStatus?: string | null;
  weekDraftedAt?: string | null;
}) {
  const [openSlot, setOpenSlot] = useState<OpenSlot | null>(null);
  const [cookSlot, setCookSlot] = useState<Slot | null>(null);
  const [, startRemoveTransition] = useTransition();
  const targetDraftedAt = weekSyncStatus !== "synced" ? weekDraftedAt : null;

  const activeGlowDraftedAt = useSyncExternalStore(
    subscribeGlowState,
    () => readActiveGlowDraftedAt(weekStartKey, targetDraftedAt),
    getGlowServerSnapshot,
  );

  useEffect(() => {
    if (!targetDraftedAt) return;
    const glowKey = `${weekStartKey}:${targetDraftedAt}`;
    const pendingTimer = pendingExpireTimers.get(glowKey);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingExpireTimers.delete(glowKey);
    }
    if (expiredGlowKeys.has(glowKey)) return;

    const storageKey = seenDraftStorageKey(weekStartKey);
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(storageKey);
    } catch {
      seen = null;
    }

    const activeInSession = activeSessionGlows.get(weekStartKey) === targetDraftedAt;
    if (!activeInSession && seen === targetDraftedAt) {
      return;
    }

    if (!activeInSession) {
      activeSessionGlows.set(weekStartKey, targetDraftedAt);
      try {
        window.localStorage.setItem(storageKey, targetDraftedAt);
      } catch {
        // ignore storage errors in restricted contexts
      }
      notifyGlowState();
    }

    const handlePageHide = () => {
      const timer = pendingExpireTimers.get(glowKey);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        pendingExpireTimers.delete(glowKey);
      }
      expireGlowKey(weekStartKey, targetDraftedAt, glowKey);
    };
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      const timer = window.setTimeout(() => {
        pendingExpireTimers.delete(glowKey);
        expireGlowKey(weekStartKey, targetDraftedAt, glowKey);
      }, 20);
      pendingExpireTimers.set(glowKey, timer);
    };
  }, [weekStartKey, targetDraftedAt]);

  const byDay = (d: number) => mergeSlotsForDay(slots, d);

  function handleRemove(dayIndex: number, slotKey: string) {
    startRemoveTransition(async () => {
      await removeCustomSlot(weekStartKey, dayIndex, slotKey);
    });
  }

  return (
    <>
      <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-7" data-week={weekStartKey}>
        {DAY_LABELS.map((label, d) => (
          <div key={d} data-day={d}>
            <p className={`text-center text-sm font-bold ${isWeekend(d) ? "text-canyon" : "text-ink"}`}>{label}</p>
            <div className="mt-2 flex flex-col gap-2">
              {byDay(d).map((s) => {
                const badgeKind = draftBadgeKind(s.sourceStatus, weekSyncStatus);
                const isGlowing = isNewlyDraftedSlot({
                  sourceStatus: s.sourceStatus,
                  slotUpdatedAt: s.updatedAt,
                  activeGlowDraftedAt,
                  weekSyncStatus,
                });
                const glowDelayMs = (d * 90 + s.sortOrder * 45) % 540;

                return (
                  <SlotCell
                    key={s.slotKey}
                    slot={s}
                    draftBadge={badgeKind}
                    isGlowing={isGlowing}
                    glowDelayMs={glowDelayMs}
                    onOpen={() =>
                      setOpenSlot({
                        dayIndex: s.dayIndex,
                        slotKey: s.slotKey,
                        label: s.label,
                        sortOrder: s.sortOrder,
                        note: s.note,
                        scale: s.scale,
                        recipeId: s.recipe?.id ?? null,
                      })
                    }
                    onCook={() => setCookSlot(s)}
                    onRemove={s.isCustom ? () => handleRemove(s.dayIndex, s.slotKey) : undefined}
                  />
                );
              })}
              <AddSlotButton weekStartKey={weekStartKey} dayIndex={d} />
            </div>
          </div>
        ))}
      </div>
      {openSlot && (
        <RecipePickerSheet
          key={`${openSlot.dayIndex}-${openSlot.slotKey}`}
          weekStartKey={weekStartKey}
          dayIndex={openSlot.dayIndex}
          slotKey={openSlot.slotKey}
          label={openSlot.label}
          sortOrder={openSlot.sortOrder}
          initialNote={openSlot.note}
          initialScale={openSlot.scale}
          initialRecipeId={openSlot.recipeId}
          recipes={recipes}
          onClose={() => setOpenSlot(null)}
        />
      )}
      {cookSlot && cookSlot.recipe && (
        <CookSheet
          recipeId={cookSlot.recipe.id}
          scale={cookSlot.scale}
          onClose={() => setCookSlot(null)}
          onEdit={() => {
            setOpenSlot({
              dayIndex: cookSlot.dayIndex,
              slotKey: cookSlot.slotKey,
              label: cookSlot.label,
              sortOrder: cookSlot.sortOrder,
              note: cookSlot.note,
              scale: cookSlot.scale,
              recipeId: cookSlot.recipe?.id ?? null,
            });
            setCookSlot(null);
          }}
        />
      )}
    </>
  );
}
