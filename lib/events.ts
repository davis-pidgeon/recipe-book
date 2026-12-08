export type AppEventId = "christmas";

export interface AppEvent {
  id: AppEventId;
  name: string;
  badge: string;
  shortLabel: string;
  description: string;
}

/**
 * Config-driven seasonal/special event registry.
 * Set to `null` to turn off all active event visuals cleanly without touching components.
 */
export const ACTIVE_EVENT: AppEvent | null = {
  id: "christmas",
  name: "Christmas Edition",
  badge: "🎄 Christmas Edition",
  shortLabel: "Cozy Winter Edition",
  description: "Cozy header string lights, gentle winter snowfall, and festive cooking sparkles.",
};

export function isEventActive(
  eventId: AppEventId,
  activeEvent: AppEvent | null = ACTIVE_EVENT,
): boolean {
  return activeEvent?.id === eventId;
}
