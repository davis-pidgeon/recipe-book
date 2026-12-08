"use client";

import { ACTIVE_EVENT } from "@/lib/events";
import { setEventEffectsEnabled, useEventEffectsEnabled } from "@/lib/eventMode";

export default function EventSettings() {
  const enabled = useEventEffectsEnabled();
  if (!ACTIVE_EVENT) return null;

  return (
    <section aria-label="Events" className="mt-4 max-w-lg">
      <div className="rounded-2xl border-2 border-buttercream bg-card p-4 text-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-ink">Events</h2>
              <span
                data-testid="active-event-badge"
                className="inline-flex items-center rounded-full bg-buttercream/70 px-2.5 py-0.5 text-xs font-bold text-ink"
              >
                {ACTIVE_EVENT.badge}
              </span>
            </div>
            <p className="mt-1 text-xs text-ink/70">{ACTIVE_EVENT.description}</p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Event Effects"
            onClick={() => setEventEffectsEnabled(!enabled)}
            className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors ${
              enabled
                ? "border-canyon bg-canyon"
                : "border-buttercream bg-cream"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                enabled ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
        <p className="mt-2 text-xs font-semibold text-ink/60">
          {enabled
            ? "Event Effects are on — seasonal header lights, snowfall, and cooking sparkles active."
            : "Event Effects are off — classic Recipe Book look restored."}
        </p>
      </div>
    </section>
  );
}
