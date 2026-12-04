import {
  DEFAULT_CALENDAR_IDS,
  GOOGLE_CALENDAR_READONLY_SCOPE,
  getGoogleAccessToken,
} from "./auth";

export type MealKind = "breakfast" | "lunch" | "dinner";

export interface RawCalendarEvent {
  id?: string;
  summary?: string;
  description?: string;
  location?: string;
  status?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
}

export interface CalendarMealConflict {
  dateKey: string; // YYYY-MM-DD in household timezone
  meal: MealKind;
  summary: string;
  calendarId: string;
}

const MEAL_WINDOWS: Record<MealKind, { startMin: number; endMin: number }> = {
  breakfast: { startMin: 6 * 60 + 30, endMin: 10 * 60 + 30 }, // 06:30 - 10:30
  lunch: { startMin: 11 * 60, endMin: 14 * 60 + 30 }, // 11:00 - 14:30
  dinner: { startMin: 17 * 60, endMin: 21 * 60 + 30 }, // 17:00 - 21:30
};

const MEAL_CONFLICT_PATTERNS: RegExp[] = [
  /\bdinner\b/i,
  /\blunch\b/i,
  /\bbreakfast\b/i,
  /\bbrunch\b/i,
  /\bdate\s*night\b/i,
  /\beating\s*out\b/i,
  /\brestaurant\b/i,
  /\bparty\b/i,
  /\bwedding\b/i,
  /\bpotluck\b/i,
  /\bcookout\b/i,
  /\bbbq\b/i,
  /\btravel(?:ing|ling)?\b/i,
  /\bflight\b/i,
  /\bhotel\b/i,
  /\bhosted\b/i,
  /\bsupper\b/i,
  /\[meal\]/i,
  /\[eating\s*out\]/i,
];

const TRAVEL_OR_ALL_DAY_PATTERNS: RegExp[] = [
  /\btravel(?:ing|ling)?\b/i,
  /\bflight\b/i,
  /\bhotel\b/i,
  /\bwedding\b/i,
  /\[eating\s*out\]/i,
  /\[meal\]/i,
];

function getLocalDateAndMinutes(
  isoDateTime: string,
  timezone: string,
): { dateKey: string; minutes: number } {
  const date = new Date(isoDateTime);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    minutes: hour * 60 + minute,
  };
}

function nextIsoDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

function enumerateDateSpan(startDate: string, endDateInclusive: string): string[] {
  const out: string[] = [];
  let cur = startDate;
  let guard = 0;
  while (cur <= endDateInclusive && guard < 31) {
    out.push(cur);
    cur = nextIsoDate(cur);
    guard += 1;
  }
  return out;
}

function previousIsoDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

export function isMealConflictSummary(summary: string, description = ""): boolean {
  const haystack = `${summary} ${description}`.trim();
  if (!haystack) return false;
  return MEAL_CONFLICT_PATTERNS.some((re) => re.test(haystack));
}

function specificMealsFromText(text: string): MealKind[] {
  const meals: MealKind[] = [];
  if (/\bbreakfast\b|\bbrunch\b/i.test(text)) meals.push("breakfast");
  if (/\blunch\b|\bbrunch\b/i.test(text)) meals.push("lunch");
  if (/\bdinner\b|\bsupper\b|\bdate\s*night\b|\bcookout\b|\bbbq\b|\bpotluck\b|\bparty\b/i.test(text)) {
    meals.push("dinner");
  }
  return meals;
}

export function classifyCalendarEvent(
  event: RawCalendarEvent,
  calendarId: string,
  timezone = "America/New_York",
): CalendarMealConflict[] {
  if (event.status === "cancelled") return [];
  const summary = (event.summary ?? "").trim();
  if (!summary) return [];
  const description = (event.description ?? "").trim();

  if (!isMealConflictSummary(summary, description)) {
    return [];
  }

  // All-day event (start.date / end.date, where end.date is exclusive)
  if (event.start?.date && !event.start.dateTime) {
    const startDate = event.start.date;
    const endExclusive = event.end?.date ?? nextIsoDate(startDate);
    const endInclusive = previousIsoDate(endExclusive);
    const dates = enumerateDateSpan(startDate, endInclusive);
    const text = `${summary} ${description}`;
    const explicitMeals = specificMealsFromText(text);
    const isAllMeals =
      TRAVEL_OR_ALL_DAY_PATTERNS.some((re) => re.test(text)) &&
      explicitMeals.length === 0;
    const targetMeals: MealKind[] = isAllMeals
      ? ["breakfast", "lunch", "dinner"]
      : explicitMeals.length > 0
        ? explicitMeals
        : ["dinner"];

    const conflicts: CalendarMealConflict[] = [];
    for (const dateKey of dates) {
      for (const meal of targetMeals) {
        conflicts.push({ dateKey, meal, summary, calendarId });
      }
    }
    return conflicts;
  }

  if (!event.start?.dateTime) return [];
  const startLocal = getLocalDateAndMinutes(event.start.dateTime, timezone);
  const endIso = event.end?.dateTime ?? event.start.dateTime;
  const endLocal = getLocalDateAndMinutes(endIso, timezone);

  const dates = enumerateDateSpan(startLocal.dateKey, endLocal.dateKey);
  const conflicts: CalendarMealConflict[] = [];

  for (const dateKey of dates) {
    const dayStartMin = dateKey === startLocal.dateKey ? startLocal.minutes : 0;
    let dayEndMin = dateKey === endLocal.dateKey ? endLocal.minutes : 24 * 60;
    if (dateKey === startLocal.dateKey && dateKey === endLocal.dateKey && dayEndMin <= dayStartMin) {
      dayEndMin = Math.min(24 * 60, dayStartMin + 60);
    }

    for (const meal of ["breakfast", "lunch", "dinner"] as const) {
      const win = MEAL_WINDOWS[meal];
      const overlaps = dayStartMin < win.endMin && dayEndMin > win.startMin;
      if (overlaps) {
        conflicts.push({ dateKey, meal, summary, calendarId });
      }
    }
  }

  return conflicts;
}

export async function fetchCalendarMealConflicts(options: {
  calendarIds?: string[];
  timeMinIso: string;
  timeMaxIso: string;
  timezone?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  conflicts: CalendarMealConflict[];
  warnings: string[];
}> {
  const calendarIds =
    options.calendarIds && options.calendarIds.length > 0
      ? options.calendarIds
      : [...DEFAULT_CALENDAR_IDS];
  const timezone = options.timezone || "America/New_York";
  const fetchImpl = options.fetchImpl ?? fetch;
  const token =
    options.accessToken ??
    (await getGoogleAccessToken([GOOGLE_CALENDAR_READONLY_SCOPE]));

  const conflicts: CalendarMealConflict[] = [];
  const warnings: string[] = [];
  const dedupe = new Set<string>();

  for (const calendarId of calendarIds) {
    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: options.timeMinIso,
      timeMax: options.timeMaxIso,
      timeZone: timezone,
      maxResults: "250",
    });
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId,
    )}/events?${params.toString()}`;

    const res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (res.status === 404 || res.status === 403) {
        warnings.push(
          `Calendar '${calendarId}' is not shared with your Service Account yet (${res.status}) — share it in Google Calendar ("See all event details") or remove it in Planner settings.`,
        );
      } else {
        let detail = body.replace(/\s+/g, " ").trim();
        try {
          const parsedErr = JSON.parse(body) as { error?: { message?: string } };
          if (parsedErr?.error?.message) {
            detail = parsedErr.error.message.replace(/\s+/g, " ").trim();
          }
        } catch {
          // Non-JSON error body
        }
        warnings.push(
          `Calendar '${calendarId}' unavailable (${res.status})${detail ? `: ${detail.slice(0, 120)}` : ""}`,
        );
      }
      continue;
    }

    const data = (await res.json()) as { items?: RawCalendarEvent[] };
    for (const ev of data.items ?? []) {
      for (const c of classifyCalendarEvent(ev, calendarId, timezone)) {
        const key = `${c.dateKey}:${c.meal}:${c.summary}`;
        if (!dedupe.has(key)) {
          dedupe.add(key);
          conflicts.push(c);
        }
      }
    }
  }

  return { conflicts, warnings };
}
