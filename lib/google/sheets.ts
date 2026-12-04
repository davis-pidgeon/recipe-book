import {
  DEFAULT_SHEET_ID,
  GOOGLE_SHEETS_SCOPE,
  getGoogleAccessToken,
} from "./auth";

export const TAB_RECIPE_INDEX = "Meal Prep & Recipe Index";
export const TAB_WEEKLY_MEAL_PLAN = "Weekly Meal Plan";
export const TAB_PANTRY_INVENTORY = "Pantry & Batch-Prep Inventory";
export const TAB_DAILY_NUTRITION_LOG = "Daily Nutrition Log";
export const TAB_TRAINING_PLAN = "21-Week Training Plan";

export type FuelTier = "Rest/Cut" | "Run/Strength" | "Long-Run Carb";

export interface SheetRecipeRow {
  rowNumber: number;
  weekDate: string;
  mealName: string;
  mealType: string | null;
  prepTimeMinutes: number | null;
  fuelTier: FuelTier | null;
  servingUnit: string | null;
  estCalories: number | null;
  estProteinG: number | null;
  estCarbsG: number | null;
  modularCarb: boolean;
  status: string | null;
  notes: string | null;
}

export interface SheetPantryRow {
  rowNumber: number;
  itemName: string;
  category: string;
  qtyRemaining: number | null;
  unit: string;
  restockThreshold: number | null;
  estCalories: number | null;
  estProteinG: number | null;
  estCarbsG: number | null;
  lastUpdated: string;
  notes: string;
}

export interface DailyMacroTargets {
  calorieTargetMin: number;
  calorieTargetMax: number;
  proteinTargetMin: number;
  proteinTargetMax: number;
  rawBanner: string;
  fromSheet: boolean;
}

export interface TrainingWeekInfo {
  weekNumber: number;
  stage: string;
  datesRaw: string;
  startDate: string | null;
  endDate: string | null;
  tueWorkout: string;
  thuWorkout: string;
  satWorkout: string;
  sunWorkout: string;
  plannedMiles: number | null;
  sunLongRunMiles: number | null;
  isSaturdayRace: boolean;
  notes: string;
}

export interface WeeklyMealPlanSheetRow {
  rowNumber: number;
  dateKey: string;
  day: string;
  trainingLoad: string;
  fuelTier: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  sourceStatus: string;
  notes: string;
}

const SHEETS_BASE = "https://sheets.googleapis.com/v4/spreadsheets";

export function encodeSheetRange(tab: string, a1Range: string): string {
  const escapedTab = tab.replace(/'/g, "''");
  return encodeURIComponent(`'${escapedTab}'!${a1Range}`);
}

export function formatA1Range(tab: string, a1Range: string): string {
  const escapedTab = tab.replace(/'/g, "''");
  return `'${escapedTab}'!${a1Range}`;
}

async function resolveToken(accessToken?: string): Promise<string> {
  return accessToken ?? (await getGoogleAccessToken([GOOGLE_SHEETS_SCOPE]));
}

export async function readSheetRange(
  sheetId: string = DEFAULT_SHEET_ID,
  tab: string,
  a1Range: string,
  options: { accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<string[][]> {
  const token = await resolveToken(options.accessToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const encoded = encodeSheetRange(tab, a1Range);
  const res = await fetchImpl(`${SHEETS_BASE}/${sheetId}/values/${encoded}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Google Sheets read failed for '${tab}'!${a1Range} (${res.status}): ${text.slice(0, 300)}`,
    );
  }
  const data = (await res.json()) as { values?: string[][] };
  return Array.isArray(data.values) ? data.values : [];
}

export async function updateSheetRange(
  sheetId: string = DEFAULT_SHEET_ID,
  tab: string,
  a1Range: string,
  values: (string | number)[][],
  options: { accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  if (values.length === 0) return;
  const token = await resolveToken(options.accessToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const encoded = encodeSheetRange(tab, a1Range);
  const res = await fetchImpl(
    `${SHEETS_BASE}/${sheetId}/values/${encoded}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        range: formatA1Range(tab, a1Range),
        majorDimension: "ROWS",
        values,
      }),
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Google Sheets write failed for '${tab}'!${a1Range} (${res.status}): ${text.slice(0, 300)}`,
    );
  }
}

export async function appendSheetRows(
  sheetId: string = DEFAULT_SHEET_ID,
  tab: string,
  a1Range: string,
  values: (string | number)[][],
  options: { accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  if (values.length === 0) return;
  const token = await resolveToken(options.accessToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const encoded = encodeSheetRange(tab, a1Range);
  const res = await fetchImpl(
    `${SHEETS_BASE}/${sheetId}/values/${encoded}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        majorDimension: "ROWS",
        values,
      }),
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Google Sheets append failed for '${tab}'!${a1Range} (${res.status}): ${text.slice(0, 300)}`,
    );
  }
}

export async function batchUpdateSheetRanges(
  sheetId: string = DEFAULT_SHEET_ID,
  updates: Array<{ tab: string; a1Range: string; values: (string | number)[][] }>,
  options: { accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  if (updates.length === 0) return;
  const token = await resolveToken(options.accessToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(`${SHEETS_BASE}/${sheetId}/values:batchUpdate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      data: updates.map((u) => ({
        range: formatA1Range(u.tab, u.a1Range),
        majorDimension: "ROWS",
        values: u.values,
      })),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Google Sheets batchUpdate failed (${res.status}): ${text.slice(0, 300)}`,
    );
  }
}

function cleanCell(val: string | undefined): string {
  return (val ?? "").trim();
}

export function parseNullableNumber(val: string | undefined): number | null {
  const s = cleanCell(val);
  if (!s) return null;
  const cleaned = s.replace(/,/g, "");
  const m = /-?\d+(?:\.\d+)?/.exec(cleaned);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export function parseNullableInt(val: string | undefined): number | null {
  const n = parseNullableNumber(val);
  return n === null ? null : Math.round(n);
}

export function normalizeFuelTier(raw: string | undefined): FuelTier | null {
  const s = cleanCell(raw).toLowerCase();
  if (!s) return null;
  if (s.includes("long")) return "Long-Run Carb";
  if (s.includes("run") || s.includes("strength")) return "Run/Strength";
  if (s.includes("rest") || s.includes("cut")) return "Rest/Cut";
  return null;
}

export function parseBooleanCell(raw: string | undefined): boolean {
  const s = cleanCell(raw).toLowerCase();
  return s === "y" || s === "yes" || s === "true" || s === "1";
}

export function parseRecipeIndexRows(rows: string[][]): SheetRecipeRow[] {
  // Expected range A1:L (Row 1 = headers, Row 2+ = data) or A2:L if caller passed without header.
  if (rows.length === 0) return [];
  const firstCell = cleanCell(rows[0]?.[1]).toLowerCase();
  const hasHeader =
    firstCell === "meal name" || cleanCell(rows[0]?.[0]).toLowerCase().includes("week");
  const startIdx = hasHeader ? 1 : 0;

  const parsed: SheetRecipeRow[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const mealName = cleanCell(row[1]);
    if (!mealName) continue;
    parsed.push({
      rowNumber: i + (hasHeader ? 1 : 2),
      weekDate: cleanCell(row[0]),
      mealName,
      mealType: cleanCell(row[2]) || null,
      prepTimeMinutes: parseNullableInt(row[3]),
      fuelTier: normalizeFuelTier(row[4]),
      servingUnit: cleanCell(row[5]) || null,
      estCalories: parseNullableInt(row[6]),
      estProteinG: parseNullableInt(row[7]),
      estCarbsG: parseNullableInt(row[8]),
      modularCarb: parseBooleanCell(row[9]),
      status: cleanCell(row[10]) || null,
      notes: cleanCell(row[11]) || null,
    });
  }
  return parsed;
}

export function parsePantryInventoryRows(rows: string[][]): SheetPantryRow[] {
  if (rows.length === 0) return [];
  const firstCol = cleanCell(rows[0]?.[0]).toLowerCase();
  const hasHeader = firstCol === "item name" || firstCol.includes("item");
  const startIdx = hasHeader ? 1 : 0;

  const parsed: SheetPantryRow[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const itemName = cleanCell(row[0]);
    if (!itemName) continue;
    parsed.push({
      rowNumber: i + (hasHeader ? 1 : 2),
      itemName,
      category: cleanCell(row[1]),
      qtyRemaining: parseNullableNumber(row[2]),
      unit: cleanCell(row[3]),
      restockThreshold: parseNullableNumber(row[4]),
      estCalories: parseNullableInt(row[5]),
      estProteinG: parseNullableInt(row[6]),
      estCarbsG: parseNullableInt(row[7]),
      lastUpdated: cleanCell(row[8]),
      notes: cleanCell(row[9]),
    });
  }
  return parsed;
}

export function parseDailyNutritionTargets(row2: string[]): DailyMacroTargets {
  const rawBanner = row2.map((c) => cleanCell(c)).filter(Boolean).join(" | ");
  const defaults: DailyMacroTargets = {
    calorieTargetMin: 2300,
    calorieTargetMax: 2450,
    proteinTargetMin: 180,
    proteinTargetMax: 195,
    rawBanner,
    fromSheet: false,
  };

  if (!rawBanner) return defaults;

  let calorieTargetMin = defaults.calorieTargetMin;
  let calorieTargetMax = defaults.calorieTargetMax;
  let proteinTargetMin = defaults.proteinTargetMin;
  let proteinTargetMax = defaults.proteinTargetMax;
  let foundAny = false;

  const calMatch =
    /(\d[\d,]*)\s*(?:[-–to]+\s*(\d[\d,]*))?\s*(?:kcal|cal(?:ories)?)/i.exec(
      rawBanner,
    );
  if (calMatch) {
    const minVal = Number(calMatch[1].replace(/,/g, ""));
    const maxVal = calMatch[2]
      ? Number(calMatch[2].replace(/,/g, ""))
      : minVal;
    if (Number.isFinite(minVal) && minVal > 0) {
      calorieTargetMin = minVal;
      calorieTargetMax = Number.isFinite(maxVal) && maxVal >= minVal ? maxVal : minVal;
      foundAny = true;
    }
  }

  const proMatch =
    /(\d{2,3})\s*(?:[-–to]+\s*(\d{2,3}))?\s*g?\s*(?:protein|pro\b)|protein[:\s]+(\d{2,3})\s*(?:[-–to]+\s*(\d{2,3}))?\s*g?/i.exec(
      rawBanner,
    );
  if (proMatch) {
    const p1 = Number(proMatch[1] ?? proMatch[3]);
    const p2 = proMatch[2] ?? proMatch[4];
    const maxVal = p2 ? Number(p2) : p1;
    if (Number.isFinite(p1) && p1 > 0) {
      proteinTargetMin = p1;
      proteinTargetMax = Number.isFinite(maxVal) && maxVal >= p1 ? maxVal : p1;
      foundAny = true;
    }
  }

  return {
    calorieTargetMin,
    calorieTargetMax,
    proteinTargetMin,
    proteinTargetMax,
    rawBanner,
    fromSheet: foundAny,
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function parseMonthDayOrIso(
  token: string,
  fallbackMonth?: number,
): { month: number; day: number; year?: number } | null {
  const trimmed = token.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    return {
      year: Number(iso[1]),
      month: Number(iso[2]),
      day: Number(iso[3]),
    };
  }
  const md = /^([A-Za-z]{3,9})\s+(\d{1,2})(?:,?\s*(\d{4}))?$/.exec(trimmed);
  if (md) {
    const month = MONTH_MAP[md[1].slice(0, 3).toLowerCase()];
    if (!month) return null;
    return {
      month,
      day: Number(md[2]),
      year: md[3] ? Number(md[3]) : undefined,
    };
  }
  const dayOnly = /^(\d{1,2})$/.exec(trimmed);
  if (dayOnly && fallbackMonth) {
    return { month: fallbackMonth, day: Number(dayOnly[1]) };
  }
  return null;
}

function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function inferBuildYear(month: number): number {
  // Nashville Marathon 2027 build spans Nov 30, 2026 -> Apr 24, 2027.
  return month >= 10 ? 2026 : 2027;
}

export function parseTrainingDateSpan(raw: string): {
  startDate: string | null;
  endDate: string | null;
} {
  const clean = raw.trim();
  if (!clean) return { startDate: null, endDate: null };

  const parts = clean.split(/\s*(?:–|—|\bto\b|-)\s*/i).filter(Boolean);
  if (parts.length < 2) return { startDate: null, endDate: null };

  // Handle ISO range "2026-11-30 - 2026-12-06" where splitting on "-" breaks ISO!
  const isoMatches = clean.match(/\d{4}-\d{2}-\d{2}/g);
  if (isoMatches && isoMatches.length >= 2) {
    return { startDate: isoMatches[0], endDate: isoMatches[1] };
  }

  const left = parseMonthDayOrIso(parts[0]);
  if (!left) return { startDate: null, endDate: null };
  const right = parseMonthDayOrIso(parts[1], left.month);
  if (!right) return { startDate: null, endDate: null };

  const startYear = left.year ?? inferBuildYear(left.month);
  const endYear =
    right.year ??
    (right.month < left.month ? startYear + 1 : inferBuildYear(right.month));

  return {
    startDate: toIsoDate(startYear, left.month, left.day),
    endDate: toIsoDate(endYear, right.month, right.day),
  };
}

function extractMiles(text: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(?:mi(?:les?)?|m\b)/i.exec(text);
  if (m) {
    const val = Number(m[1]);
    return Number.isFinite(val) ? val : null;
  }
  return parseNullableNumber(text);
}

export function parseTrainingPlanRows(rows: string[][]): TrainingWeekInfo[] {
  const weeks: TrainingWeekInfo[] = [];
  for (const row of rows) {
    const weekStr = cleanCell(row[0]);
    const weekNumber = parseNullableInt(weekStr);
    if (
      weekNumber === null ||
      weekNumber < 1 ||
      weekStr.toLowerCase().includes("total") ||
      weekStr.toLowerCase() === "week"
    ) {
      continue;
    }

    const stage = cleanCell(row[1]);
    const datesRaw = cleanCell(row[2]);
    let { startDate, endDate } = parseTrainingDateSpan(datesRaw);

    // Fallback: compute from Week 1 start (2026-11-30) if dates column is unparseable
    if (!startDate || !endDate) {
      const base = new Date(Date.UTC(2026, 10, 30 + (weekNumber - 1) * 7));
      const end = new Date(base);
      end.setUTCDate(end.getUTCDate() + 6);
      startDate = base.toISOString().slice(0, 10);
      endDate = end.toISOString().slice(0, 10);
    }

    const tueWorkout = cleanCell(row[3]);
    const thuWorkout = cleanCell(row[4]);
    const satWorkout = cleanCell(row[5]);
    const sunWorkout = cleanCell(row[6]);
    const plannedMiles = parseNullableNumber(row[7]);
    const notes = cleanCell(row[13]);

    const sunLongRunMiles = extractMiles(sunWorkout);
    const satRaceCheck = `${satWorkout} ${notes}`.toLowerCase();
    const isSaturdayRace =
      /\brace\b|\bhalf\b|\bmarathon\b|\b5k\b|\b10k\b/.test(satRaceCheck) ||
      weekNumber === 9 ||
      weekNumber === 21;

    weeks.push({
      weekNumber,
      stage,
      datesRaw,
      startDate,
      endDate,
      tueWorkout,
      thuWorkout,
      satWorkout,
      sunWorkout,
      plannedMiles,
      sunLongRunMiles,
      isSaturdayRace,
      notes,
    });
  }
  return weeks;
}

export function findTrainingWeekForDate(
  weeks: TrainingWeekInfo[],
  dateKey: string,
): TrainingWeekInfo | null {
  return (
    weeks.find(
      (w) =>
        w.startDate !== null &&
        w.endDate !== null &&
        dateKey >= w.startDate &&
        dateKey <= w.endDate,
    ) ?? null
  );
}

export function parseWeeklyMealPlanRows(rows: string[][]): WeeklyMealPlanSheetRow[] {
  if (rows.length === 0) return [];
  const firstCol = cleanCell(rows[0]?.[0]).toLowerCase();
  const hasHeader = firstCol.includes("week") || firstCol.includes("date");
  const startIdx = hasHeader ? 1 : 0;

  const out: WeeklyMealPlanSheetRow[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const dateKey = cleanCell(r[0]);
    if (!dateKey) continue;
    out.push({
      rowNumber: i + (hasHeader ? 1 : 2),
      dateKey,
      day: cleanCell(r[1]),
      trainingLoad: cleanCell(r[2]),
      fuelTier: cleanCell(r[3]),
      breakfast: cleanCell(r[4]),
      lunch: cleanCell(r[5]),
      dinner: cleanCell(r[6]),
      sourceStatus: cleanCell(r[7]),
      notes: cleanCell(r[8]),
    });
  }
  return out;
}
