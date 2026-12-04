import { addWeeks, parseWeekKey, weekKey, weekStartOf } from "./week";

export type MealPeriod = "breakfast" | "lunch" | "dinner";

export interface PlanningWindowConfig {
  windowStartDay: number; // 0=Sun..6=Sat
  windowStartMeal: MealPeriod;
  windowEndDay: number; // 0=Sun..6=Sat
  windowEndMeal: MealPeriod;
}

export const DEFAULT_PLANNING_WINDOW: PlanningWindowConfig = {
  windowStartDay: 5, // Friday
  windowStartMeal: "dinner",
  windowEndDay: 5, // Friday
  windowEndMeal: "lunch",
};

export interface WindowDayTarget {
  dateKey: string; // YYYY-MM-DD
  utcDay: number; // 0=Sun..6=Sat
  dayName: string; // Sun..Sat
  planWeekStart: Date;
  planWeekKey: string;
  dayIndex: number; // 0=Fri..6=Thu
  meals: MealPeriod[];
}

export interface ResolvedPlanningWindow {
  anchorWeekStart: Date;
  anchorWeekKey: string;
  startDateKey: string;
  endDateKey: string;
  config: PlanningWindowConfig;
  days: WindowDayTarget[];
  label: string;
}

const MEAL_ORDER: readonly MealPeriod[] = ["breakfast", "lunch", "dinner"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function normalizeMealPeriod(raw: string | undefined | null, fallback: MealPeriod): MealPeriod {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "breakfast" || s === "lunch" || s === "dinner") return s;
  return fallback;
}

export function normalizeDayOfWeek(raw: number | undefined | null, fallback: number): number {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 6) {
    return raw;
  }
  return fallback;
}

function mealRank(meal: MealPeriod): number {
  return MEAL_ORDER.indexOf(meal);
}

function addDaysUtc(date: Date, days: number): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function capitalizeMeal(m: MealPeriod): string {
  return m[0].toUpperCase() + m.slice(1);
}

function formatShortDate(date: Date): string {
  return `${DAY_NAMES[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function resolvePlanningWindow(
  anchorWeekStartKey: string,
  partialConfig?: Partial<PlanningWindowConfig> | {
    windowStartDay?: number;
    windowStartMeal?: string;
    windowEndDay?: number;
    windowEndMeal?: string;
  },
): ResolvedPlanningWindow {
  const anchorWeekStart = parseWeekKey(anchorWeekStartKey);
  const anchorWeekKey = weekKey(anchorWeekStart);

  const config: PlanningWindowConfig = {
    windowStartDay: normalizeDayOfWeek(
      partialConfig?.windowStartDay,
      DEFAULT_PLANNING_WINDOW.windowStartDay,
    ),
    windowStartMeal: normalizeMealPeriod(
      partialConfig?.windowStartMeal,
      DEFAULT_PLANNING_WINDOW.windowStartMeal,
    ),
    windowEndDay: normalizeDayOfWeek(
      partialConfig?.windowEndDay,
      DEFAULT_PLANNING_WINDOW.windowEndDay,
    ),
    windowEndMeal: normalizeMealPeriod(
      partialConfig?.windowEndMeal,
      DEFAULT_PLANNING_WINDOW.windowEndMeal,
    ),
  };

  // anchorWeekStart is always Friday (UTC day = 5).
  const startOffsetFromFri = (config.windowStartDay - 5 + 7) % 7;
  const startDate = addDaysUtc(anchorWeekStart, startOffsetFromFri);

  let spanDays = (config.windowEndDay - config.windowStartDay + 7) % 7;
  if (spanDays === 0 && mealRank(config.windowEndMeal) <= mealRank(config.windowStartMeal)) {
    spanDays = 7;
  }

  const days: WindowDayTarget[] = [];
  for (let i = 0; i <= spanDays; i++) {
    const dt = addDaysUtc(startDate, i);
    const dateKey = dt.toISOString().slice(0, 10);
    const utcDay = dt.getUTCDay();
    const pWeekStart = weekStartOf(dt);
    const dayIndex = (utcDay + 2) % 7;

    const meals = MEAL_ORDER.filter((m) => {
      if (i === 0 && mealRank(m) < mealRank(config.windowStartMeal)) return false;
      if (i === spanDays && mealRank(m) > mealRank(config.windowEndMeal)) return false;
      return true;
    });

    days.push({
      dateKey,
      utcDay,
      dayName: DAY_NAMES[utcDay],
      planWeekStart: pWeekStart,
      planWeekKey: weekKey(pWeekStart),
      dayIndex,
      meals,
    });
  }

  const endDate = addDaysUtc(startDate, spanDays);
  const startDateKey = startDate.toISOString().slice(0, 10);
  const endDateKey = endDate.toISOString().slice(0, 10);
  const label = `${formatShortDate(startDate)} ${capitalizeMeal(config.windowStartMeal)} – ${formatShortDate(endDate)} ${capitalizeMeal(config.windowEndMeal)}`;

  return {
    anchorWeekStart,
    anchorWeekKey,
    startDateKey,
    endDateKey,
    config,
    days,
    label,
  };
}

export function getWindowWeekStarts(resolved: ResolvedPlanningWindow): Date[] {
  const seen = new Map<string, Date>();
  for (const d of resolved.days) {
    if (!seen.has(d.planWeekKey)) {
      seen.set(d.planWeekKey, d.planWeekStart);
    }
  }
  return Array.from(seen.values());
}

export function inferMealPeriodFromSlot(slotKey: string, label?: string): MealPeriod {
  const key = slotKey.toLowerCase();
  const lbl = (label ?? "").toLowerCase();
  if (key === "breakfast" || lbl.includes("breakfast")) return "breakfast";
  if (key.startsWith("lunch") || lbl.includes("lunch")) return "lunch";
  if (key === "dinner" || lbl.includes("dinner")) return "dinner";
  return "dinner";
}

export function targetSlotKeysForMeal(dayIndex: number, meal: MealPeriod): string[] {
  if (meal === "breakfast") return ["breakfast"];
  if (meal === "dinner") return ["dinner"];
  // Workdays (Mon=3..Thu=6) have separate Courtney/Davis lunch slots
  return dayIndex <= 2 ? ["lunch"] : ["lunch-courtney", "lunch-davis"];
}

export function isSlotInPlanningWindow(
  slot: { weekStart: Date; dayIndex: number; slotKey: string; label?: string },
  resolved: ResolvedPlanningWindow,
): boolean {
  const wk = weekKey(slot.weekStart);
  const targetDay = resolved.days.find(
    (d) => d.planWeekKey === wk && d.dayIndex === slot.dayIndex,
  );
  if (!targetDay) return false;
  const meal = inferMealPeriodFromSlot(slot.slotKey, slot.label);
  return targetDay.meals.includes(meal);
}

export function getUpcomingDraftWeekKey(
  now: Date = new Date(),
  timezone = "America/New_York",
): string {
  // Determine today's YYYY-MM-DD in household timezone, then pick the upcoming
  // Friday planning week (if today is Fri/Sat/Sun..Thu: if today is Mon-Thu,
  // the upcoming Friday is this week's next Friday; if today IS Friday or
  // weekend before Monday, pick this Friday or next Friday cleanly).
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const localUtc = new Date(
    Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day)),
  );
  const day = localUtc.getUTCDay(); // 0=Sun..6=Sat
  const currentFri = weekStartOf(localUtc);
  // Mon(1)..Thu(4) draft the upcoming Friday (+1 week from currentFri).
  // Fri(5)..Sun(0) draft the Friday-started week we're entering if Fri, or next Friday if Sat/Sun?
  // Wait: if Davis runs "Draft Next Week Now" on Friday morning before dinner, currentFri IS today!
  // On Mon..Thu (e.g. Thu 7 PM auto-draft), currentFri is last week's Friday, so add 1 week to target tomorrow's Friday!
  if (day >= 1 && day <= 4) {
    return weekKey(addWeeks(currentFri, 1));
  }
  return weekKey(currentFri);
}
