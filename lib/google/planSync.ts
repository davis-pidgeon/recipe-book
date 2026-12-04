import prisma from "@/lib/db";
import { DEFAULT_SHEET_ID, GOOGLE_SHEETS_SCOPE, getGoogleAccessToken } from "./auth";
import {
  TAB_PANTRY_INVENTORY,
  TAB_WEEKLY_MEAL_PLAN,
  appendSheetRows,
  batchUpdateSheetRanges,
  parsePantryInventoryRows,
  parseWeeklyMealPlanRows,
  readSheetRange,
  updateSheetRange,
  type WeeklyMealPlanSheetRow,
} from "./sheets";
import { parseWeekKey, weekKey } from "@/lib/plan/week";
import {
  DEFAULT_PLANNING_WINDOW,
  getWindowWeekStarts,
  resolvePlanningWindow,
  type PlanningWindowConfig,
} from "@/lib/plan/window";
import type { PlanSummaryJson } from "@/lib/plan/autoPlanner";

export const WEEKLY_MEAL_PLAN_HEADERS = [
  "Week / Date",
  "Day",
  "Training Load",
  "Fuel Tier",
  "Breakfast",
  "Lunch",
  "Dinner",
  "Source / Status",
  "Calendar Event / Notes",
] as const;

export interface SlotForSheetSync {
  weekStart: Date;
  dayIndex: number;
  slotKey: string;
  label: string;
  note: string | null;
  sourceStatus: string | null;
  recipe: { title: string } | null;
}

function slotDisplay(slot: SlotForSheetSync | undefined): string {
  if (!slot) return "";
  if (slot.recipe?.title) return slot.recipe.title;
  return slot.note?.trim() ?? "";
}

function sheetFuelTierValue(raw: string | undefined): string {
  if (!raw) return "Rest/Cut";
  if (raw === "Long-Run Carb") return "Long Run";
  return raw;
}

export function buildWeeklyMealPlanSyncOps(params: {
  window: ReturnType<typeof resolvePlanningWindow>;
  slots: SlotForSheetSync[];
  summary: Partial<PlanSummaryJson> | null;
  existingSheetValues: string[][];
}): {
  needsHeader: boolean;
  updates: Array<{ tab: string; a1Range: string; values: (string | number)[][] }>;
  appends: (string | number)[][];
  syncedDays: number;
} {
  const headerFirst = (params.existingSheetValues[0]?.[0] ?? "").trim().toLowerCase();
  const needsHeader = !headerFirst.includes("week") && !headerFirst.includes("date");

  const existingRows = parseWeeklyMealPlanRows(params.existingSheetValues);
  const existingByDate = new Map<string, WeeklyMealPlanSheetRow>();
  for (const r of existingRows) {
    if (!existingByDate.has(r.dateKey)) existingByDate.set(r.dateKey, r);
  }

  const slotMap = new Map<string, SlotForSheetSync>();
  for (const s of params.slots) {
    slotMap.set(`${weekKey(s.weekStart)}:${s.dayIndex}:${s.slotKey}`, s);
  }

  const updates: Array<{ tab: string; a1Range: string; values: (string | number)[][] }> = [];
  const appends: (string | number)[][] = [];

  for (const day of params.window.days) {
    const getSlot = (key: string) =>
      slotMap.get(`${day.planWeekKey}:${day.dayIndex}:${key}`);

    const existingRow = existingByDate.get(day.dateKey);
    const tierInfo = params.summary?.fuelTierByDate?.[day.dateKey];
    const trainingLoad = tierInfo?.trainingLoad || existingRow?.trainingLoad || "";
    const fuelTier = sheetFuelTierValue(tierInfo?.fuelTier || existingRow?.fuelTier);

    const bSlot = getSlot("breakfast");
    const lSingle = getSlot("lunch");
    const lCourtney = getSlot("lunch-courtney");
    const lDavis = getSlot("lunch-davis");
    const dSlot = getSlot("dinner");

    const breakfast = day.meals.includes("breakfast")
      ? slotDisplay(bSlot)
      : slotDisplay(bSlot) || existingRow?.breakfast || "";

    let lunchVal = "";
    if (day.dayIndex <= 2) {
      lunchVal = slotDisplay(lSingle);
    } else {
      const cText = slotDisplay(lCourtney);
      const dText = slotDisplay(lDavis);
      if (cText && dText) {
        lunchVal = cText === dText ? cText : `Courtney: ${cText} | Davis: ${dText}`;
      } else {
        lunchVal = cText || dText || slotDisplay(lSingle);
      }
    }
    const lunch = day.meals.includes("lunch")
      ? lunchVal
      : lunchVal || existingRow?.lunch || "";

    const dinner = day.meals.includes("dinner")
      ? slotDisplay(dSlot)
      : slotDisplay(dSlot) || existingRow?.dinner || "";

    // Choose representative Source / Status (dinner prioritized, else lunch, else breakfast)
    const activeSlots = [dSlot, lSingle, lDavis, lCourtney, bSlot].filter(
      (s): s is SlotForSheetSync => Boolean(s && (s.recipe || s.note)),
    );
    const sourceStatus =
      activeSlots.find((s) => s.sourceStatus)?.sourceStatus ||
      (activeSlots.some((s) => s.recipe) ? "Home Cooked" : existingRow?.sourceStatus || "");

    const dayConflicts = (params.summary?.calendarConflicts ?? []).filter(
      (c) => c.dateKey === day.dateKey,
    );
    const coachNotes = Object.entries(params.summary?.slotNotes ?? {})
      .filter(([ref]) => ref.startsWith(`${day.dateKey}:`))
      .map(([, note]) => note);

    const noteParts: string[] = [];
    if (dayConflicts.length > 0) {
      noteParts.push(dayConflicts.map((c) => `${c.meal}: ${c.summary}`).join("; "));
    }
    if (coachNotes.length > 0) {
      noteParts.push(coachNotes[0]);
    }
    const notesCol =
      noteParts.join(" | ") || existingRow?.notes || "";

    const rowValues: (string | number)[] = [
      day.dateKey,
      day.dayName,
      trainingLoad,
      fuelTier,
      breakfast,
      lunch,
      dinner,
      sourceStatus,
      notesCol,
    ];

    if (existingRow) {
      updates.push({
        tab: TAB_WEEKLY_MEAL_PLAN,
        a1Range: `A${existingRow.rowNumber}:I${existingRow.rowNumber}`,
        values: [rowValues],
      });
    } else {
      appends.push(rowValues);
    }
  }

  return {
    needsHeader,
    updates,
    appends,
    syncedDays: params.window.days.length,
  };
}

export async function approveAndSyncWeekPlan(options: {
  weekStartKey: string;
  sheetId?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
  todayIsoDate?: string;
}): Promise<{
  weekStartKey: string;
  syncedDays: number;
  updatedRows: number;
  appendedRows: number;
  pantryUpdatedRows: number;
}> {
  const weekStart = parseWeekKey(options.weekStartKey);
  const wk = weekKey(weekStart);

  const [cfg, weekSync] = await Promise.all([
    prisma.plannerConfig.findUnique({ where: { id: "default" } }),
    prisma.planWeekSync.findUnique({ where: { weekStart } }),
  ]);

  const sheetId =
    options.sheetId?.trim() ||
    cfg?.sheetId?.trim() ||
    process.env.GOOGLE_SHEET_ID?.trim() ||
    DEFAULT_SHEET_ID;

  const windowConfig: PlanningWindowConfig = cfg
    ? {
        windowStartDay: cfg.windowStartDay,
        windowStartMeal: cfg.windowStartMeal as PlanningWindowConfig["windowStartMeal"],
        windowEndDay: cfg.windowEndDay,
        windowEndMeal: cfg.windowEndMeal as PlanningWindowConfig["windowEndMeal"],
      }
    : DEFAULT_PLANNING_WINDOW;

  const resolved = resolvePlanningWindow(wk, windowConfig);
  const weekStarts = getWindowWeekStarts(resolved);

  const slots = await prisma.planSlot.findMany({
    where: { weekStart: { in: weekStarts } },
    include: { recipe: { select: { title: true } } },
  });

  const summary = (weekSync?.summaryJson ?? null) as Partial<PlanSummaryJson> | null;
  const accessToken =
    options.accessToken ?? (await getGoogleAccessToken([GOOGLE_SHEETS_SCOPE]));
  const todayIso = options.todayIsoDate ?? new Date().toISOString().slice(0, 10);

  try {
    const existingValues = await readSheetRange(sheetId, TAB_WEEKLY_MEAL_PLAN, "A1:I", {
      accessToken,
      fetchImpl: options.fetchImpl,
    });

    const plan = buildWeeklyMealPlanSyncOps({
      window: resolved,
      slots,
      summary,
      existingSheetValues: existingValues,
    });

    if (plan.needsHeader) {
      await updateSheetRange(
        sheetId,
        TAB_WEEKLY_MEAL_PLAN,
        "A1:I1",
        [[...WEEKLY_MEAL_PLAN_HEADERS]],
        { accessToken, fetchImpl: options.fetchImpl },
      );
    }

    if (plan.updates.length > 0) {
      await batchUpdateSheetRanges(sheetId, plan.updates, {
        accessToken,
        fetchImpl: options.fetchImpl,
      });
    }

    if (plan.appends.length > 0) {
      await appendSheetRows(sheetId, TAB_WEEKLY_MEAL_PLAN, "A:I", plan.appends, {
        accessToken,
        fetchImpl: options.fetchImpl,
      });
    }

    // Update Last Updated on Pantry & Batch-Prep Inventory rows that were flagged for restock
    let pantryUpdatedRows = 0;
    const restockLabels = summary?.restockItemsAdded ?? [];
    if (restockLabels.length > 0) {
      const pantryRaw = await readSheetRange(sheetId, TAB_PANTRY_INVENTORY, "A1:J", {
        accessToken,
        fetchImpl: options.fetchImpl,
      }).catch(() => []);
      const pantryRows = parsePantryInventoryRows(pantryRaw);
      const restockLower = restockLabels.map((s) => s.toLowerCase());
      const pantryUpdates = pantryRows
        .filter((pr) => {
          const itemLow = pr.itemName.toLowerCase();
          return restockLower.some((lbl) => lbl.includes(itemLow));
        })
        .map((pr) => ({
          tab: TAB_PANTRY_INVENTORY,
          a1Range: `I${pr.rowNumber}:I${pr.rowNumber}`,
          values: [[todayIso]],
        }));

      if (pantryUpdates.length > 0) {
        await batchUpdateSheetRanges(sheetId, pantryUpdates, {
          accessToken,
          fetchImpl: options.fetchImpl,
        });
        pantryUpdatedRows = pantryUpdates.length;
      }
    }

    const now = new Date();
    await prisma.planWeekSync.upsert({
      where: { weekStart },
      update: {
        status: "synced",
        approvedAt: weekSync?.approvedAt ?? now,
        syncedAt: now,
        lastError: null,
      },
      create: {
        weekStart,
        status: "synced",
        approvedAt: now,
        syncedAt: now,
      },
    });

    return {
      weekStartKey: wk,
      syncedDays: plan.syncedDays,
      updatedRows: plan.updates.length,
      appendedRows: plan.appends.length,
      pantryUpdatedRows,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to sync plan to Google Sheet";
    await prisma.planWeekSync.upsert({
      where: { weekStart },
      update: { lastError: message },
      create: { weekStart, status: "draft", lastError: message },
    });
    throw err;
  }
}
