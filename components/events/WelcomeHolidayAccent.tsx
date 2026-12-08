"use client";

import { ACTIVE_EVENT } from "@/lib/events";
import { useEventEffectsEnabled } from "@/lib/eventMode";
import { HollySprig } from "./FestiveHeaderTrim";
import SnowOverlay from "./SnowOverlay";

export function WelcomeSnowBackdrop() {
  return <SnowOverlay />;
}

export function WelcomeHolidayBadge() {
  const enabled = useEventEffectsEnabled("christmas");
  if (!enabled || !ACTIVE_EVENT) return null;

  return (
    <div
      data-testid="welcome-holiday-badge"
      className="mt-3 inline-flex items-center gap-1.5 rounded-full border-2 border-buttercream bg-card/90 px-3 py-1 text-xs font-bold text-ink shadow-xs"
    >
      <HollySprig />
      <span>{ACTIVE_EVENT.shortLabel}</span>
    </div>
  );
}
