import prisma from "@/lib/db";
import { DEFAULT_SHEET_ID, GOOGLE_SHEETS_SCOPE, getGoogleAccessToken } from "./auth";
import {
  TAB_RECIPE_INDEX,
  appendSheetRows,
  batchUpdateSheetRanges,
  parseRecipeIndexRows,
  readSheetRange,
  updateSheetRange,
  type FuelTier,
  type SheetRecipeRow,
} from "./sheets";

export const RECIPE_INDEX_HEADERS = [
  "Week / Date",
  "Meal Name",
  "Meal Type",
  "Prep Time",
  "Fuel Tier",
  "Serving Unit",
  "Est. Calories",
  "Est. Protein (g)",
  "Est. Carbs (g)",
  "Modular Carb? (Y/N)",
  "Status",
  "Notes",
] as const;

export interface ExportableRecipe {
  id: string;
  title: string;
  servings: number;
  notes: string;
  mealType: string | null;
  prepTimeMinutes: number | null;
  fuelTier: string | null;
  servingUnit: string | null;
  estCalories: number | null;
  estProteinG: number | null;
  estCarbsG: number | null;
  modularCarb: boolean;
  easyScaleable: boolean;
  veggieForward: boolean;
  runningRecovery: boolean;
  lowCalorie: boolean;
  freezerFriendly: boolean;
  dislike: boolean;
  tags: Array<{ group: string; name: string }>;
  ingredients: Array<{ quantity: number | null; unit: string | null; name: string }>;
}

export function inferRecipeMealType(recipe: ExportableRecipe): string {
  if (recipe.mealType && recipe.mealType.trim()) return recipe.mealType.trim();

  const tagNames = recipe.tags.map((t) => t.name.toLowerCase());
  if (tagNames.some((n) => n.includes("breakfast"))) return "Breakfast";
  if (tagNames.some((n) => n.includes("lunch"))) return "Lunch";
  if (tagNames.some((n) => n.includes("dinner"))) return "Dinner";
  if (recipe.freezerFriendly) return "Batch Prep";
  return "Dinner";
}

export function buildRecipeExportNotes(recipe: ExportableRecipe): string {
  const ingSummary = recipe.ingredients
    .slice(0, 8)
    .map((i) => i.name.trim())
    .filter(Boolean)
    .join(", ");

  const flagParts: string[] = [];
  if (recipe.easyScaleable) flagParts.push("Scaleable");
  if (recipe.veggieForward) flagParts.push("Veggie-forward");
  if (recipe.runningRecovery) flagParts.push("Recovery");
  if (recipe.lowCalorie) flagParts.push("Low-cal");
  if (recipe.freezerFriendly) flagParts.push("Freezer");

  const parts = [`Servings: ${recipe.servings}`];
  if (ingSummary) parts.push(`Key ingredients: ${ingSummary}`);
  if (flagParts.length > 0) parts.push(`Flags: ${flagParts.join(", ")}`);
  if (recipe.notes.trim()) parts.push(recipe.notes.trim());

  const joined = parts.join(" | ");
  return joined.length > 380 ? `${joined.slice(0, 377)}...` : joined;
}

export function normalizeMealKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildRecipeIndexExportPlan(
  recipes: ExportableRecipe[],
  existingSheetValues: string[][],
  syncDateKey: string,
): {
  needsHeader: boolean;
  updates: Array<{ tab: string; a1Range: string; values: (string | number)[][] }>;
  appends: (string | number)[][];
  updatedCount: number;
  appendedCount: number;
} {
  const headerFirst = (existingSheetValues[0]?.[1] ?? "").trim().toLowerCase();
  const needsHeader = headerFirst !== "meal name";

  const existingRows = parseRecipeIndexRows(existingSheetValues);
  const existingByName = new Map<string, SheetRecipeRow>();
  for (const row of existingRows) {
    const key = normalizeMealKey(row.mealName);
    if (!existingByName.has(key)) {
      existingByName.set(key, row);
    }
  }

  const updates: Array<{ tab: string; a1Range: string; values: (string | number)[][] }> = [];
  const appends: (string | number)[][] = [];
  let updatedCount = 0;
  let appendedCount = 0;

  for (const recipe of recipes) {
    if (recipe.dislike) continue;
    const mealType = inferRecipeMealType(recipe);
    const notes = buildRecipeExportNotes(recipe);
    const status = "Active";
    const match = existingByName.get(normalizeMealKey(recipe.title));

    if (match) {
      // Preserve Nutrition Coach-populated D..J cells by updating ONLY A..C and K..L!
      updates.push({
        tab: TAB_RECIPE_INDEX,
        a1Range: `A${match.rowNumber}:C${match.rowNumber}`,
        values: [[match.weekDate || syncDateKey, recipe.title.trim(), mealType]],
      });
      updates.push({
        tab: TAB_RECIPE_INDEX,
        a1Range: `K${match.rowNumber}:L${match.rowNumber}`,
        values: [[status, notes]],
      });
      updatedCount += 1;
    } else {
      // Brand new recipe row: leave D..J blank for Nutrition Coach to populate.
      appends.push([
        syncDateKey,
        recipe.title.trim(),
        mealType,
        recipe.prepTimeMinutes !== null ? `${recipe.prepTimeMinutes} min` : "",
        recipe.fuelTier ?? "",
        recipe.servingUnit ?? "",
        recipe.estCalories ?? "",
        recipe.estProteinG ?? "",
        recipe.estCarbsG ?? "",
        recipe.modularCarb ? "Y" : "",
        status,
        notes,
      ]);
      appendedCount += 1;
    }
  }

  return { needsHeader, updates, appends, updatedCount, appendedCount };
}

export interface ImportedNutritionUpdate {
  recipeId: string;
  title: string;
  data: {
    mealType?: string;
    prepTimeMinutes?: number;
    fuelTier?: FuelTier;
    servingUnit?: string;
    estCalories?: number;
    estProteinG?: number;
    estCarbsG?: number;
    modularCarb: boolean;
  };
}

export function matchImportedNutritionRows(
  recipes: Array<{ id: string; title: string }>,
  sheetRows: SheetRecipeRow[],
): {
  updates: ImportedNutritionUpdate[];
  unmatchedSheetMeals: string[];
} {
  const byTitle = new Map<string, { id: string; title: string }>();
  for (const r of recipes) {
    byTitle.set(normalizeMealKey(r.title), r);
  }

  const updates: ImportedNutritionUpdate[] = [];
  const unmatchedSheetMeals: string[] = [];

  for (const row of sheetRows) {
    const recipe = byTitle.get(normalizeMealKey(row.mealName));
    if (!recipe) {
      unmatchedSheetMeals.push(row.mealName);
      continue;
    }

    const data: ImportedNutritionUpdate["data"] = {
      modularCarb: row.modularCarb,
    };
    if (row.mealType) data.mealType = row.mealType;
    if (row.prepTimeMinutes !== null) data.prepTimeMinutes = row.prepTimeMinutes;
    if (row.fuelTier) data.fuelTier = row.fuelTier;
    if (row.servingUnit) data.servingUnit = row.servingUnit;
    if (row.estCalories !== null) data.estCalories = row.estCalories;
    if (row.estProteinG !== null) data.estProteinG = row.estProteinG;
    if (row.estCarbsG !== null) data.estCarbsG = row.estCarbsG;

    updates.push({
      recipeId: recipe.id,
      title: recipe.title,
      data,
    });
  }

  return { updates, unmatchedSheetMeals };
}

async function resolveSheetId(overrideSheetId?: string): Promise<string> {
  if (overrideSheetId?.trim()) return overrideSheetId.trim();
  const cfg = await prisma.plannerConfig.findUnique({
    where: { id: "default" },
    select: { sheetId: true },
  });
  return cfg?.sheetId?.trim() || process.env.GOOGLE_SHEET_ID?.trim() || DEFAULT_SHEET_ID;
}

export async function exportRecipesToSheet(options: {
  sheetId?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
  syncDateKey?: string;
} = {}): Promise<{
  sheetId: string;
  exportedTotal: number;
  updatedRows: number;
  appendedRows: number;
  skippedDisliked: number;
}> {
  const sheetId = await resolveSheetId(options.sheetId);
  const accessToken =
    options.accessToken ?? (await getGoogleAccessToken([GOOGLE_SHEETS_SCOPE]));
  const syncDateKey = options.syncDateKey ?? new Date().toISOString().slice(0, 10);

  const allRecipes = await prisma.recipe.findMany({
    include: {
      tags: { select: { group: true, name: true } },
      ingredients: {
        orderBy: { position: "asc" },
        select: { quantity: true, unit: true, name: true },
      },
    },
    orderBy: { title: "asc" },
  });

  const activeRecipes = allRecipes.filter((r) => !r.dislike);
  const skippedDisliked = allRecipes.length - activeRecipes.length;

  const existingValues = await readSheetRange(sheetId, TAB_RECIPE_INDEX, "A1:L", {
    accessToken,
    fetchImpl: options.fetchImpl,
  });

  const plan = buildRecipeIndexExportPlan(activeRecipes, existingValues, syncDateKey);

  if (plan.needsHeader) {
    await updateSheetRange(
      sheetId,
      TAB_RECIPE_INDEX,
      "A1:L1",
      [[...RECIPE_INDEX_HEADERS]],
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
    await appendSheetRows(sheetId, TAB_RECIPE_INDEX, "A:L", plan.appends, {
      accessToken,
      fetchImpl: options.fetchImpl,
    });
  }

  return {
    sheetId,
    exportedTotal: activeRecipes.length,
    updatedRows: plan.updatedCount,
    appendedRows: plan.appendedCount,
    skippedDisliked,
  };
}

export async function importNutritionFromSheet(options: {
  sheetId?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<{
  sheetId: string;
  sheetRowsRead: number;
  matchedRecipes: number;
  updatedRecipes: number;
  unmatchedSheetMeals: string[];
}> {
  const sheetId = await resolveSheetId(options.sheetId);
  const accessToken =
    options.accessToken ?? (await getGoogleAccessToken([GOOGLE_SHEETS_SCOPE]));

  const values = await readSheetRange(sheetId, TAB_RECIPE_INDEX, "A1:L", {
    accessToken,
    fetchImpl: options.fetchImpl,
  });
  const sheetRows = parseRecipeIndexRows(values);

  const recipes = await prisma.recipe.findMany({
    select: { id: true, title: true },
  });

  const { updates, unmatchedSheetMeals } = matchImportedNutritionRows(recipes, sheetRows);

  if (updates.length > 0) {
    await prisma.$transaction(
      updates.map((u) =>
        prisma.recipe.update({
          where: { id: u.recipeId },
          data: u.data,
        }),
      ),
    );
  }

  return {
    sheetId,
    sheetRowsRead: sheetRows.length,
    matchedRecipes: updates.length,
    updatedRecipes: updates.length,
    unmatchedSheetMeals,
  };
}
