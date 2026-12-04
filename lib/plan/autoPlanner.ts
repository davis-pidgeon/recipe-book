import prisma from "@/lib/db";
import type { Prisma } from "@prisma/client";
import {
  DEFAULT_CALENDAR_IDS,
  DEFAULT_SHEET_ID,
  GOOGLE_CALENDAR_READONLY_SCOPE,
  GOOGLE_SHEETS_SCOPE,
  getEffectiveGoogleAuthStatus,
  getGoogleAccessToken,
} from "@/lib/google/auth";
import {
  TAB_DAILY_NUTRITION_LOG,
  TAB_PANTRY_INVENTORY,
  TAB_TRAINING_PLAN,
  parseDailyNutritionTargets,
  parsePantryInventoryRows,
  parseTrainingPlanRows,
  readSheetRange,
  type DailyMacroTargets,
  type SheetPantryRow,
  type TrainingWeekInfo,
} from "@/lib/google/sheets";
import {
  fetchCalendarMealConflicts,
  type CalendarMealConflict,
} from "@/lib/google/calendar";
import { lineKey } from "@/lib/grocery/lineKey";
import { addWeeks, parseWeekKey, weekKey } from "./week";
import {
  DEFAULT_PLANNING_WINDOW,
  getUpcomingDraftWeekKey,
  getWindowWeekStarts,
  resolvePlanningWindow,
  targetSlotKeysForMeal,
  type MealPeriod,
  type PlanningWindowConfig,
} from "./window";
import {
  LONG_RUN_FUEL_ITEMS,
  PROTEIN_BRIDGE_STAPLES,
  computeDayTrainingContext,
  isConvenienceRecipeForWeeknight,
  type DayTrainingContext,
} from "./nutritionCoachRules";
import {
  resolveSlotPreferenceProfile,
  selectMealsWithGeminiOrFallback,
  type PlannerCandidateRecipe,
  type PlannerOpenSlot,
} from "./geminiSelector";
import { computeHouseholdTrends } from "./trends";

export interface PlanSummaryJson {
  windowLabel: string;
  startDateKey: string;
  endDateKey: string;
  plannerMode: "gemini-flash" | "deterministic-fallback";
  fallbackReason?: string;
  coachSummary: string;
  trainingWeekNumber: number | null;
  trainingStage: string | null;
  raceOverride: boolean;
  sunLongRunMiles: number | null;
  longRunFuelingAdded: boolean;
  calendarConflicts: Array<{
    dateKey: string;
    meal: MealPeriod;
    summary: string;
  }>;
  pantryNettedCount: number;
  restockItemsAdded: string[];
  courtneyTrendHighlights?: string[];
  dailyTargets: DailyMacroTargets;
  fuelTierByDate: Record<
    string,
    { fuelTier: string; trainingLoad: string; raceCarbShiftToFriday: boolean }
  >;
  slotNotes: Record<string, string>;
  warnings: string[];
}

export interface AutoPlanInputs {
  dailyTargets: DailyMacroTargets;
  trainingWeeks: TrainingWeekInfo[];
  pantryRows: SheetPantryRow[];
  calendarConflicts: CalendarMealConflict[];
  warnings: string[];
}

export function matchPantryIngredient(
  ingredientName: string,
  inStockItems: SheetPantryRow[],
): SheetPantryRow | null {
  const ing = ingredientName.toLowerCase().trim();
  if (!ing) return null;
  for (const item of inStockItems) {
    if (item.qtyRemaining === null || item.qtyRemaining <= 0) continue;
    const itemLow = item.itemName.toLowerCase().trim();
    if (!itemLow) continue;
    if (ing.includes(itemLow) || itemLow.includes(ing)) {
      return item;
    }
  }
  return null;
}

export function computeProteinBridgeRestocks(
  pantryRows: SheetPantryRow[],
): string[] {
  const restocks: string[] = [];
  const seen = new Set<string>();

  // 1. Any Sheet pantry row explicitly at or below restock threshold
  for (const row of pantryRows) {
    if (
      row.qtyRemaining !== null &&
      row.restockThreshold !== null &&
      row.qtyRemaining <= row.restockThreshold
    ) {
      const label = `Restock: ${row.itemName}${row.unit ? ` (${row.unit})` : ""}`;
      const norm = row.itemName.toLowerCase().trim();
      if (!seen.has(norm)) {
        seen.add(norm);
        restocks.push(label);
      }
    }
  }

  // 2. Core Nutrition Coach protein-bridge staples if missing or low in Sheet
  for (const staple of PROTEIN_BRIDGE_STAPLES) {
    const stapleBase = staple.toLowerCase().split("(")[0].trim();
    const keywords = stapleBase.split("/").map((k) => k.trim());
    const matchedRow = pantryRows.find((r) => {
      const name = r.itemName.toLowerCase();
      return keywords.some((kw) => name.includes(kw) || kw.includes(name));
    });

    if (matchedRow) {
      // Already handled by threshold check above if low; skip if comfortably in stock
      if (
        matchedRow.qtyRemaining !== null &&
        matchedRow.qtyRemaining > (matchedRow.restockThreshold ?? 0)
      ) {
        continue;
      }
      if (matchedRow.qtyRemaining === null) {
        continue;
      }
    } else {
      const norm = stapleBase;
      if (!seen.has(norm)) {
        seen.add(norm);
        restocks.push(`Protein Bridge: ${staple}`);
      }
    }
  }

  return restocks;
}

function defaultLabelForSlotKey(slotKey: string): string {
  if (slotKey === "breakfast") return "Breakfast";
  if (slotKey === "lunch") return "Lunch";
  if (slotKey === "lunch-courtney") return "Lunch (Courtney)";
  if (slotKey === "lunch-davis") return "Lunch (Davis)";
  return "Dinner";
}

function defaultSortOrderForSlotKey(dayIndex: number, slotKey: string): number {
  if (slotKey === "breakfast") return 0;
  if (slotKey === "lunch" || slotKey === "lunch-courtney") return 1;
  if (slotKey === "lunch-davis") return 2;
  return dayIndex <= 2 ? 2 : 3;
}

export async function loadGoogleAutoPlanInputs(options: {
  sheetId: string;
  calendarIds: string[];
  timezone: string;
  startDateKey: string;
  endDateKey: string;
  fetchImpl?: typeof fetch;
}): Promise<AutoPlanInputs> {
  const authStatus = await getEffectiveGoogleAuthStatus();
  if (!authStatus.configured) {
    return {
      dailyTargets: parseDailyNutritionTargets([]),
      trainingWeeks: [],
      pantryRows: [],
      calendarConflicts: [],
      warnings: [
        "Google Service Account is not configured yet — drafted using default Nutrition Coach tiers without Sheet/Calendar data.",
      ],
    };
  }

  const warnings: string[] = [];
  let token: string;
  try {
    token = await getGoogleAccessToken(
      [GOOGLE_SHEETS_SCOPE, GOOGLE_CALENDAR_READONLY_SCOPE],
      { fetchImpl: options.fetchImpl },
    );
  } catch (err: unknown) {
    return {
      dailyTargets: parseDailyNutritionTargets([]),
      trainingWeeks: [],
      pantryRows: [],
      calendarConflicts: [],
      warnings: [
        err instanceof Error
          ? err.message
          : "Could not obtain Google OAuth access token",
      ],
    };
  }

  let dailyTargets = parseDailyNutritionTargets([]);
  let trainingWeeks: TrainingWeekInfo[] = [];
  let pantryRows: SheetPantryRow[] = [];

  try {
    const row2 = await readSheetRange(
      options.sheetId,
      TAB_DAILY_NUTRITION_LOG,
      "A2:H2",
      { accessToken: token, fetchImpl: options.fetchImpl },
    );
    dailyTargets = parseDailyNutritionTargets(row2[0] ?? []);
  } catch (err: unknown) {
    warnings.push(
      `Daily Nutrition Log unavailable: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  try {
    const trainingRows = await readSheetRange(
      options.sheetId,
      TAB_TRAINING_PLAN,
      "A5:N25",
      { accessToken: token, fetchImpl: options.fetchImpl },
    );
    trainingWeeks = parseTrainingPlanRows(trainingRows);
  } catch (err: unknown) {
    warnings.push(
      `21-Week Training Plan unavailable: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  try {
    const pantrySheet = await readSheetRange(
      options.sheetId,
      TAB_PANTRY_INVENTORY,
      "A1:J",
      { accessToken: token, fetchImpl: options.fetchImpl },
    );
    pantryRows = parsePantryInventoryRows(pantrySheet);
  } catch (err: unknown) {
    warnings.push(
      `Pantry & Batch-Prep Inventory unavailable: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  let calendarConflicts: CalendarMealConflict[] = [];
  try {
    const timeMin = new Date(`${options.startDateKey}T00:00:00Z`);
    timeMin.setUTCDate(timeMin.getUTCDate() - 1);
    const timeMax = new Date(`${options.endDateKey}T23:59:59Z`);
    timeMax.setUTCDate(timeMax.getUTCDate() + 1);

    const calRes = await fetchCalendarMealConflicts({
      calendarIds: options.calendarIds,
      timeMinIso: timeMin.toISOString(),
      timeMaxIso: timeMax.toISOString(),
      timezone: options.timezone,
      accessToken: token,
      fetchImpl: options.fetchImpl,
    });
    calendarConflicts = calRes.conflicts;
    warnings.push(...calRes.warnings);
  } catch (err: unknown) {
    warnings.push(
      `Google Calendar unavailable: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  return {
    dailyTargets,
    trainingWeeks,
    pantryRows,
    calendarConflicts,
    warnings,
  };
}

export async function runAutoPlanner(options: {
  weekStartKey?: string;
  replaceAutoDrafts?: boolean;
  inputsOverride?: AutoPlanInputs;
  geminiApiKey?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<{
  weekStartKey: string;
  summary: PlanSummaryJson;
  draftedSlotCount: number;
  calendarSlotCount: number;
}> {
  const cfg = await prisma.plannerConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  const targetWeekKey =
    options.weekStartKey ?? getUpcomingDraftWeekKey(new Date(), cfg.timezone);
  const anchorWeekStart = parseWeekKey(targetWeekKey);
  const anchorKey = weekKey(anchorWeekStart);

  const windowConfig: PlanningWindowConfig = {
    windowStartDay: cfg.windowStartDay,
    windowStartMeal: cfg.windowStartMeal as PlanningWindowConfig["windowStartMeal"],
    windowEndDay: cfg.windowEndDay,
    windowEndMeal: cfg.windowEndMeal as PlanningWindowConfig["windowEndMeal"],
  };
  const resolved = resolvePlanningWindow(anchorKey, windowConfig ?? DEFAULT_PLANNING_WINDOW);
  const weekStarts = getWindowWeekStarts(resolved);

  const inputs =
    options.inputsOverride ??
    (await loadGoogleAutoPlanInputs({
      sheetId: cfg.sheetId || DEFAULT_SHEET_ID,
      calendarIds:
        cfg.calendarIds.length > 0 ? cfg.calendarIds : [...DEFAULT_CALENDAR_IDS],
      timezone: cfg.timezone || "America/New_York",
      startDateKey: resolved.startDateKey,
      endDateKey: resolved.endDateKey,
      fetchImpl: options.fetchImpl,
    }));

  const prevWeekStart = addWeeks(anchorWeekStart, -1);
  const trendStart = addWeeks(anchorWeekStart, -8);
  const [existingSlots, historySlots, allRecipes] = await Promise.all([
    prisma.planSlot.findMany({
      where: { weekStart: { in: weekStarts } },
    }),
    prisma.planSlot.findMany({
      where: {
        weekStart: { gte: trendStart, lt: anchorWeekStart },
        recipeId: { not: null },
      },
      select: {
        weekStart: true,
        slotKey: true,
        recipeId: true,
        sourceStatus: true,
      },
    }),
    prisma.recipe.findMany({
      where: { dislike: false },
      include: {
        tags: { select: { name: true } },
        ingredients: { select: { name: true } },
      },
      orderBy: { title: "asc" },
    }),
  ]);

  const existingByCoord = new Map(
    existingSlots.map((s) => [`${weekKey(s.weekStart)}:${s.dayIndex}:${s.slotKey}`, s]),
  );

  const replaceAutoDrafts = options.replaceAutoDrafts ?? true;
  const prevWeekKey = weekKey(prevWeekStart);
  const recentRecipeIds = historySlots
    .filter((s) => weekKey(s.weekStart) === prevWeekKey)
    .map((s) => s.recipeId)
    .filter((id): id is string => Boolean(id));

  const trends = computeHouseholdTrends({
    historySlots,
    recipes: allRecipes.map((r) => ({
      id: r.id,
      title: r.title,
      courtneyFavorite: r.courtneyFavorite,
      tasteRating: r.tasteRating,
    })),
    anchorWeekStart,
    lookbackWeeks: 8,
  });

  const candidateRecipes: PlannerCandidateRecipe[] = allRecipes.map((r) => ({
    id: r.id,
    title: r.title,
    mealType: r.mealType,
    prepTimeMinutes: r.prepTimeMinutes,
    fuelTier: r.fuelTier,
    estCalories: r.estCalories,
    estProteinG: r.estProteinG,
    estCarbsG: r.estCarbsG,
    modularCarb: r.modularCarb,
    easyScaleable: r.easyScaleable,
    veggieForward: r.veggieForward,
    runningRecovery: r.runningRecovery,
    freezerFriendly: r.freezerFriendly,
    davisFavorite: r.davisFavorite,
    courtneyFavorite: r.courtneyFavorite,
    tasteRating: r.tasteRating,
    tags: r.tags.map((t) => t.name),
    ingredients: r.ingredients.map((i) => i.name),
  }));

  const quickWeeknightIds = allRecipes
    .filter((r) => isConvenienceRecipeForWeeknight(r))
    .map((r) => r.id);
  const allRecipeIds = allRecipes.map((r) => r.id);

  const dayTrainingMap = new Map<string, DayTrainingContext>();
  const fuelTierByDate: PlanSummaryJson["fuelTierByDate"] = {};
  let trainingWeekNumber: number | null = null;
  let trainingStage: string | null = null;
  let raceOverride = false;
  let sunLongRunMiles: number | null = null;
  let needsLongRunFueling = false;

  for (const day of resolved.days) {
    const ctx = computeDayTrainingContext(day.dateKey, inputs.trainingWeeks);
    dayTrainingMap.set(day.dateKey, ctx);
    fuelTierByDate[day.dateKey] = {
      fuelTier: ctx.fuelTier,
      trainingLoad: ctx.trainingLoad,
      raceCarbShiftToFriday: ctx.raceCarbShiftToFriday,
    };
    if (ctx.weekNumber !== null && trainingWeekNumber === null) {
      trainingWeekNumber = ctx.weekNumber;
      trainingStage = ctx.stage;
    }
    if (ctx.isSaturdayRace) raceOverride = true;
    if (ctx.sunLongRunMiles !== null) {
      sunLongRunMiles = Math.max(sunLongRunMiles ?? 0, ctx.sunLongRunMiles);
    }
    if (ctx.needsLongRunFueling) needsLongRunFueling = true;
  }

  const slotWrites: Array<{
    planWeekStart: Date;
    dayIndex: number;
    slotKey: string;
    label: string;
    sortOrder: number;
    recipeId: string | null;
    note: string | null;
    scale: number;
    sourceStatus: string;
  }> = [];

  const openSlots: PlannerOpenSlot[] = [];
  const openSlotTargets = new Map<
    string,
    { planWeekStart: Date; dayIndex: number; slotKey: string; label: string; sortOrder: number }
  >();
  const matchedCalendarConflicts: PlanSummaryJson["calendarConflicts"] = [];

  let batchPrepAssigned = false;
  let quickStapleCount = 0;

  for (const day of resolved.days) {
    const ctx = dayTrainingMap.get(day.dateKey)!;
    for (const meal of day.meals) {
      const conflict = inputs.calendarConflicts.find(
        (c) => c.dateKey === day.dateKey && c.meal === meal,
      );
      const slotKeys = targetSlotKeysForMeal(day.dayIndex, meal);

      for (const slotKey of slotKeys) {
        const coordKey = `${day.planWeekKey}:${day.dayIndex}:${slotKey}`;
        const existing = existingByCoord.get(coordKey);
        const isFilled =
          existing != null &&
          (existing.recipeId != null || (existing.note != null && existing.note.trim() !== ""));
        const isManualSlot = isFilled && existing.sourceStatus == null;

        // Strict guardrail: never overwrite manually filled slots!
        if (isManualSlot) continue;
        if (isFilled && !replaceAutoDrafts) continue;

        const label = existing?.label ?? defaultLabelForSlotKey(slotKey);
        const sortOrder =
          existing?.sortOrder ?? defaultSortOrderForSlotKey(day.dayIndex, slotKey);

        if (conflict) {
          slotWrites.push({
            planWeekStart: day.planWeekStart,
            dayIndex: day.dayIndex,
            slotKey,
            label,
            sortOrder,
            recipeId: null,
            note: `Eating Out: ${conflict.summary}`,
            scale: 1,
            sourceStatus: "Eating Out / Calendar",
          });
          if (
            !matchedCalendarConflicts.some(
              (m) => m.dateKey === day.dateKey && m.meal === meal && m.summary === conflict.summary,
            )
          ) {
            matchedCalendarConflicts.push({
              dateKey: day.dateKey,
              meal,
              summary: conflict.summary,
            });
          }
          continue;
        }

        const isWeeknightDinner =
          meal === "dinner" && day.utcDay >= 1 && day.utcDay <= 5;
        const allowedIds = isWeeknightDinner
          ? quickWeeknightIds.length > 0
            ? quickWeeknightIds
            : allRecipeIds
          : allRecipeIds;

        const preferBatchPrep =
          !batchPrepAssigned &&
          (day.utcDay === 6 || day.utcDay === 0) &&
          meal === "lunch";
        if (preferBatchPrep) batchPrepAssigned = true;

        const isRaceRecovery = ctx.isSaturdayRace && day.utcDay === 6 && meal === "dinner";
        const preferQuickStaple =
          !isRaceRecovery &&
          isWeeknightDinner &&
          (day.utcDay === 3 || day.utcDay === 4) &&
          quickStapleCount < 1;
        if (preferQuickStaple) quickStapleCount += 1;

        const slotRef = `${day.dateKey}:${slotKey}`;
        openSlotTargets.set(slotRef, {
          planWeekStart: day.planWeekStart,
          dayIndex: day.dayIndex,
          slotKey,
          label,
          sortOrder,
        });
        openSlots.push({
          slotRef,
          dateKey: day.dateKey,
          dayName: day.dayName,
          utcDay: day.utcDay,
          meal,
          slotKey,
          label,
          fuelTier: ctx.fuelTier,
          trainingLoad: ctx.trainingLoad,
          preferenceProfile: resolveSlotPreferenceProfile({ slotKey }),
          preferBatchPrep,
          preferQuickStaple,
          isRaceRecovery,
          protectCarbs: ctx.protectLongRunCarbs,
          allowedRecipeIds: allowedIds,
        });
      }
    }
  }

  const selectionOutcome = await selectMealsWithGeminiOrFallback({
    openSlots,
    recipes: candidateRecipes,
    pantryInStock: inputs.pantryRows
      .filter((r) => r.qtyRemaining !== null && r.qtyRemaining > 0)
      .map((r) => r.itemName),
    recentRecipeIds,
    targets: inputs.dailyTargets,
    trends,
    apiKey: options.geminiApiKey,
    fetchImpl: options.fetchImpl,
  });

  const slotNotes: Record<string, string> = {};
  for (const sel of selectionOutcome.selections) {
    const target = openSlotTargets.get(sel.slotRef);
    if (!target) continue;
    slotWrites.push({
      planWeekStart: target.planWeekStart,
      dayIndex: target.dayIndex,
      slotKey: target.slotKey,
      label: target.label,
      sortOrder: target.sortOrder,
      recipeId: sel.recipeId,
      note: sel.recipeId ? null : sel.quickStapleNote,
      scale: 1,
      sourceStatus: sel.sourceStatus,
    });
    if (sel.coachNote) slotNotes[sel.slotRef] = sel.coachNote;
  }

  if (slotWrites.length > 0) {
    await prisma.$transaction(
      slotWrites.map((w) =>
        prisma.planSlot.upsert({
          where: {
            weekStart_dayIndex_slotKey: {
              weekStart: w.planWeekStart,
              dayIndex: w.dayIndex,
              slotKey: w.slotKey,
            },
          },
          update: {
            label: w.label,
            sortOrder: w.sortOrder,
            recipeId: w.recipeId,
            note: w.note,
            scale: w.scale,
            sourceStatus: w.sourceStatus,
          },
          create: {
            weekStart: w.planWeekStart,
            dayIndex: w.dayIndex,
            slotKey: w.slotKey,
            label: w.label,
            sortOrder: w.sortOrder,
            recipeId: w.recipeId,
            note: w.note,
            scale: w.scale,
            sourceStatus: w.sourceStatus,
          },
        }),
      ),
    );
  }

  // Pantry netting on GroceryLineFlag for drafted/window recipe ingredients
  let pantryNettedCount = 0;
  const inStockRows = inputs.pantryRows.filter(
    (r) => r.qtyRemaining !== null && r.qtyRemaining > 0,
  );
  if (inStockRows.length > 0) {
    const windowSlots = await prisma.planSlot.findMany({
      where: { weekStart: { in: weekStarts }, recipeId: { not: null } },
      include: { recipe: { include: { ingredients: true } } },
    });
    const existingFlags = await prisma.groceryLineFlag.findMany({
      where: { weekStart: anchorWeekStart },
    });
    const flagMap = new Map(existingFlags.map((f) => [f.lineKey, f]));
    const netOps: Prisma.PrismaPromise<unknown>[] = [];

    for (const s of windowSlots) {
      if (!s.recipe) continue;
      for (const ing of s.recipe.ingredients) {
        if (!matchPantryIngredient(ing.name, inStockRows)) continue;
        const lk = lineKey(s.id, s.recipe.id, ing.position);
        const cur = flagMap.get(lk);
        if (cur && cur.pantry !== null) continue; // preserve explicit user override
        pantryNettedCount += 1;
        netOps.push(
          prisma.groceryLineFlag.upsert({
            where: {
              weekStart_lineKey: { weekStart: anchorWeekStart, lineKey: lk },
            },
            update: { pantry: true },
            create: { weekStart: anchorWeekStart, lineKey: lk, pantry: true },
          }),
        );
      }
    }
    if (netOps.length > 0) {
      await prisma.$transaction(netOps);
    }
  }

  // Idempotent Long-Run Fueling (8+ mi) and Protein-Bridge restock GroceryItems
  const existingAutoItems = await prisma.groceryItem.findMany({
    where: { weekStart: anchorWeekStart, autoTag: { not: null } },
  });

  const desiredFuelItems = needsLongRunFueling ? [...LONG_RUN_FUEL_ITEMS] : [];
  const desiredRestocks = computeProteinBridgeRestocks(inputs.pantryRows);

  const syncAutoTag = async (tag: string, desiredNames: string[]) => {
    const cur = existingAutoItems.filter((i) => i.autoTag === tag);
    const curNames = new Set(cur.map((i) => i.name));
    const desiredSet = new Set(desiredNames);

    const toDeleteIds = cur
      .filter((i) => !i.checked && !desiredSet.has(i.name))
      .map((i) => i.id);
    const toAdd = desiredNames.filter((n) => !curNames.has(n));

    if (toDeleteIds.length > 0) {
      await prisma.groceryItem.deleteMany({
        where: { id: { in: toDeleteIds } },
      });
    }
    if (toAdd.length > 0) {
      await prisma.groceryItem.createMany({
        data: toAdd.map((name) => ({
          weekStart: anchorWeekStart,
          name,
          autoTag: tag,
        })),
      });
    }
  };

  await syncAutoTag("long-run-fuel", desiredFuelItems);
  await syncAutoTag("protein-bridge", desiredRestocks);

  const warnings = [...inputs.warnings];
  if (
    openSlots.length > 0 &&
    selectionOutcome.plannerMode === "deterministic-fallback"
  ) {
    const reason = selectionOutcome.fallbackReason;
    if (reason?.includes("GEMINI_API_KEY")) {
      warnings.push(
        "AI planner inactive: GEMINI_API_KEY is not set yet. Add GEMINI_API_KEY in Vercel env vars so Gemini AI builds your plans.",
      );
    } else if (
      reason &&
      (reason.includes("402") || reason.toLowerCase().includes("prepayment"))
    ) {
      warnings.push(
        "AI planner used rule fallback: Google AI Studio prepayment credits are depleted for your GEMINI_API_KEY (402). Add billing credits in AI Studio or update GEMINI_API_KEY in Vercel with a free-tier personal @gmail.com AI Studio key.",
      );
    } else if (reason) {
      warnings.push(`AI planner used rule fallback (${reason}).`);
    }
  }

  const summary: PlanSummaryJson = {
    windowLabel: resolved.label,
    startDateKey: resolved.startDateKey,
    endDateKey: resolved.endDateKey,
    plannerMode: selectionOutcome.plannerMode,
    fallbackReason: selectionOutcome.fallbackReason,
    coachSummary: selectionOutcome.coachSummary,
    trainingWeekNumber,
    trainingStage,
    raceOverride,
    sunLongRunMiles,
    longRunFuelingAdded: needsLongRunFueling,
    calendarConflicts: matchedCalendarConflicts,
    pantryNettedCount,
    restockItemsAdded: desiredRestocks,
    courtneyTrendHighlights: trends.highlights,
    dailyTargets: inputs.dailyTargets,
    fuelTierByDate,
    slotNotes,
    warnings,
  };

  await prisma.planWeekSync.upsert({
    where: { weekStart: anchorWeekStart },
    update: {
      status: "draft",
      draftedAt: new Date(),
      summaryJson: summary as unknown as Prisma.InputJsonValue,
      lastError: null,
    },
    create: {
      weekStart: anchorWeekStart,
      status: "draft",
      draftedAt: new Date(),
      summaryJson: summary as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    weekStartKey: anchorKey,
    summary,
    draftedSlotCount: selectionOutcome.selections.length,
    calendarSlotCount: matchedCalendarConflicts.length,
  };
}
