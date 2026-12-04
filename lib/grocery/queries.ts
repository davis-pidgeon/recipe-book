import prisma from "@/lib/db";
import type { GroceryItem } from "@prisma/client";
import { parseWeekKey } from "@/lib/plan/week";
import {
  DEFAULT_PLANNING_WINDOW,
  getWindowWeekStarts,
  isSlotInPlanningWindow,
  resolvePlanningWindow,
  type PlanningWindowConfig,
  type ResolvedPlanningWindow,
} from "@/lib/plan/window";
import { buildGroceryList, type SourceIngredient, type BuiltGrocery } from "./build";

export async function getPlannerWindowConfig(): Promise<PlanningWindowConfig> {
  const config = await prisma.plannerConfig.findUnique({
    where: { id: "default" },
    select: {
      windowStartDay: true,
      windowStartMeal: true,
      windowEndDay: true,
      windowEndMeal: true,
    },
  });
  if (!config) return DEFAULT_PLANNING_WINDOW;
  return {
    windowStartDay: config.windowStartDay,
    windowStartMeal: config.windowStartMeal as PlanningWindowConfig["windowStartMeal"],
    windowEndDay: config.windowEndDay,
    windowEndMeal: config.windowEndMeal as PlanningWindowConfig["windowEndMeal"],
  };
}

export function collectWindowSourceIngredients(
  slots: Array<{
    id: string;
    weekStart: Date;
    dayIndex: number;
    slotKey: string;
    label: string;
    scale: number;
    recipe: {
      id: string;
      ingredients: Array<{
        position: number;
        quantity: number | null;
        unit: string | null;
        name: string;
      }>;
    } | null;
  }>,
  window: ResolvedPlanningWindow,
): SourceIngredient[] {
  const sources: SourceIngredient[] = [];
  for (const slot of slots) {
    if (!slot.recipe) continue;
    if (!isSlotInPlanningWindow(slot, window)) continue;
    for (const ing of slot.recipe.ingredients) {
      sources.push({
        planSlotId: slot.id,
        recipeId: slot.recipe.id,
        position: ing.position,
        quantity: ing.quantity,
        unit: ing.unit,
        name: ing.name,
        scale: slot.scale,
      });
    }
  }
  return sources;
}

export async function getGroceryData(
  weekStartKey: string,
): Promise<{
  built: BuiltGrocery;
  manual: GroceryItem[];
  windowLabel: string;
}> {
  const weekStart = parseWeekKey(weekStartKey);
  const windowConfig = await getPlannerWindowConfig();
  const window = resolvePlanningWindow(weekStartKey, windowConfig);
  const weekStarts = getWindowWeekStarts(window);

  const slots = await prisma.planSlot.findMany({
    where: {
      weekStart: { in: weekStarts },
      recipeId: { not: null },
    },
    include: { recipe: { include: { ingredients: { orderBy: { position: "asc" } } } } },
  });

  const sources = collectWindowSourceIngredients(slots, window);
  const flagRows = await prisma.groceryLineFlag.findMany({ where: { weekStart } });
  const flags = new Map(flagRows.map((f) => [f.lineKey, { checked: f.checked, pantry: f.pantry }]));
  const built = buildGroceryList(sources, flags);
  const manual = await prisma.groceryItem.findMany({
    where: { weekStart },
    orderBy: [{ autoTag: "asc" }, { createdAt: "asc" }],
  });

  return { built, manual, windowLabel: window.label };
}
