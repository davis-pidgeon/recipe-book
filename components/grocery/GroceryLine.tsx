"use client";
import { useEffect, useState, useTransition } from "react";
import { toggleLineChecked, toggleLinePantry } from "@/lib/grocery/actions";
import { enqueueGroceryToggle, getQueuedLineToggle } from "@/lib/pwa/offlineQueue";
import FestiveSparkle from "@/components/events/FestiveSparkle";
import type { GroceryLine as GroceryLineType } from "@/lib/grocery/build";

export default function GroceryLine({
  weekStartKey,
  line,
  variant = "main",
}: {
  weekStartKey: string;
  line: GroceryLineType;
  variant?: "main" | "pantry";
}) {
  const [checked, setChecked] = useState(line.checked);
  const [prevServerChecked, setPrevServerChecked] = useState(line.checked);
  const [sparkleKey, setSparkleKey] = useState(0);
  const [isPending, startTransition] = useTransition();

  // Server data is authoritative after a revalidation/reload — re-sync if it changes.
  // Adjusted during render (not an effect) to avoid an extra commit; see
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  if (line.checked !== prevServerChecked) {
    setPrevServerChecked(line.checked);
    setChecked(line.checked);
  }

  useEffect(() => {
    const queued = getQueuedLineToggle(weekStartKey, line.lineKey);
    if (queued !== undefined) {
      setChecked(queued);
    }
  }, [weekStartKey, line.lineKey]);

  function handleCheckedChange(next: boolean) {
    setChecked(next); // optimistic — flip immediately, persist in the background
    if (next) {
      setSparkleKey((k) => k + 1);
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      enqueueGroceryToggle({
        kind: "line",
        weekStartKey,
        lineKey: line.lineKey,
        checked: next,
      });
      return;
    }

    startTransition(async () => {
      try {
        await toggleLineChecked(weekStartKey, line.lineKey, next);
      } catch {
        enqueueGroceryToggle({
          kind: "line",
          weekStartKey,
          lineKey: line.lineKey,
          checked: next,
        });
      }
    });
  }

  function handlePantryToggle() {
    const nextPantry = variant === "pantry" ? false : true;
    startTransition(async () => {
      await toggleLinePantry(weekStartKey, line.lineKey, nextPantry);
    });
  }

  return (
    <div className="flex items-center gap-3 py-1">
      <span className="relative inline-flex shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => handleCheckedChange(e.target.checked)}
          aria-label={line.display}
          className="h-5 w-5 rounded border-2 border-buttercream accent-canyon"
        />
        <FestiveSparkle burstKey={sparkleKey} />
      </span>
      <span className={`flex-1 ${checked ? "text-ink/50 line-through" : "text-ink"}`}>
        {line.display}
      </span>
      <button
        type="button"
        onClick={handlePantryToggle}
        disabled={isPending}
        className="rounded-full border-2 border-buttercream px-2 py-0.5 text-xs font-bold text-olive disabled:opacity-50"
      >
        {variant === "pantry" ? "Move to list" : "Move to pantry"}
      </button>
    </div>
  );
}
