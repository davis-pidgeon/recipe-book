"use client";
import { useEffect, useRef, useState } from "react";
import { scaleQuantity, formatQuantity, scaleServings } from "@/lib/recipes/scale";
import { fetchCookData } from "@/lib/plan/cookData";
import { acquireSnowOverlayPause } from "@/lib/eventMode";
import type { CookData } from "@/lib/plan/cookData.types";

export default function CookSheet({
  recipeId,
  scale,
  onClose,
  onEdit,
}: {
  recipeId: string;
  scale: number;
  onClose: () => void;
  onEdit: () => void;
}) {
  const [data, setData] = useState<CookData | null>(null);
  const [loading, setLoading] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const touchStartX = useRef<number | null>(null);
  const atTopOnStart = useRef(false);

  useEffect(() => {
    let active = true;
    fetchCookData(recipeId).then((d) => {
      if (active) {
        setData(d);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [recipeId]);

  // Keep the screen awake while cooking (iOS Safari 16.4+; no-op elsewhere).
  useEffect(() => {
    let released = false;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request("screen")
      .then((l) => {
        if (released) {
          l.release().catch(() => {});
        } else {
          lock = l;
        }
      })
      .catch(() => {});
    return () => {
      released = true;
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    return acquireSnowOverlayPause();
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-20 flex w-full flex-col justify-end bg-ink/40"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cooking view"
        className="flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-cream shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
          touchStartX.current = e.touches[0].clientX;
          atTopOnStart.current = scrollRef.current?.scrollTop === 0;
        }}
        onTouchEnd={(e) => {
          if (touchStartY.current !== null && touchStartX.current !== null) {
            const deltaY = e.changedTouches[0].clientY - touchStartY.current;
            const deltaX = e.changedTouches[0].clientX - touchStartX.current;
            if (atTopOnStart.current && deltaY > 80 && deltaY > Math.abs(deltaX)) {
              onClose();
            }
          }
          touchStartY.current = null;
          touchStartX.current = null;
          atTopOnStart.current = false;
        }}
      >
        {/* drag handle */}
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-buttercream" aria-hidden />
        <div className="sticky top-0 flex items-center justify-between gap-2 bg-cream px-4 pb-3 pt-2 pt-[env(safe-area-inset-top)]">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-xl text-canyon">{data?.title ?? "Loading…"}</h2>
            {scale !== 1 && (
              <span className="shrink-0 rounded-full bg-olive px-2 py-0.5 text-xs font-bold text-white">
                {scale}x
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="min-h-[44px] rounded-full border-2 border-buttercream px-4 py-1"
            >
              Edit
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] rounded-full border-2 border-buttercream px-4 py-1"
            >
              Close
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-[17px]"
        >
          {loading ? (
            <p className="py-6 text-ink/60">Loading recipe…</p>
          ) : !data ? (
            <p className="py-6 text-ink/60">Recipe not found.</p>
          ) : (
            <>
              <section className="mt-2">
                <h3 className="text-lg text-ink">
                  Ingredients{" "}
                  <span className="text-sm text-ink/60">
                    (serves {scaleServings(data.servings, scale)})
                  </span>
                </h3>
                <ul className="mt-2 flex flex-col gap-1">
                  {data.ingredients.map((ing, i) => (
                    <li key={i}>
                      {[formatQuantity(scaleQuantity(ing.quantity, scale)), ing.unit, ing.name]
                        .filter(Boolean)
                        .join(" ")}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="mt-6">
                <h3 className="text-lg text-ink">Instructions</h3>
                <p className="mt-2 whitespace-pre-wrap leading-8">{data.instructions}</p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
