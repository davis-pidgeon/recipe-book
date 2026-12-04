import { describe, expect, it } from "vitest";
import {
  buildRecipeIndexExportPlan,
  inferRecipeMealType,
  matchImportedNutritionRows,
  type ExportableRecipe,
} from "./recipeSync";
import { parseRecipeIndexRows } from "./sheets";

function makeRecipe(over: Partial<ExportableRecipe>): ExportableRecipe {
  return {
    id: "rec-1",
    title: "Sheet Pan Chicken Fajitas",
    servings: 4,
    notes: "Serve with tortillas",
    mealType: null,
    prepTimeMinutes: null,
    fuelTier: null,
    servingUnit: null,
    estCalories: null,
    estProteinG: null,
    estCarbsG: null,
    modularCarb: false,
    easyScaleable: true,
    veggieForward: true,
    runningRecovery: false,
    lowCalorie: false,
    freezerFriendly: false,
    dislike: false,
    tags: [{ group: "MEAL_OCCASION", name: "Work dinner" }],
    ingredients: [
      { quantity: 1.5, unit: "lb", name: "chicken breast" },
      { quantity: 2, unit: null, name: "bell peppers" },
    ],
    ...over,
  };
}

describe("recipe index export & nutrition import", () => {
  it("preserves Nutrition Coach macro columns D..J when updating existing Sheet rows", () => {
    const existing = [
      [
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
      ],
      [
        "2026-12-01",
        "Sheet Pan Chicken Fajitas",
        "Dinner",
        "20 min",
        "Run/Strength",
        "1 bowl",
        "540",
        "48",
        "42",
        "Y",
        "Active",
        "Old note",
      ],
    ];

    const recipes = [
      makeRecipe({}),
      makeRecipe({
        id: "rec-2",
        title: "Freezer Breakfast Burritos",
        freezerFriendly: true,
        tags: [{ group: "MEAL_OCCASION", name: "Work breakfast" }],
      }),
      makeRecipe({
        id: "rec-3",
        title: "Disliked Meal",
        dislike: true,
      }),
    ];

    const plan = buildRecipeIndexExportPlan(recipes, existing, "2026-12-04");
    expect(plan.needsHeader).toBe(false);
    expect(plan.updatedCount).toBe(1);
    expect(plan.appendedCount).toBe(1);

    // Must touch ONLY A2:C2 and K2:L2 on matched row 2 — never D2:J2!
    expect(plan.updates.map((u) => u.a1Range)).toEqual(["A2:C2", "K2:L2"]);
    expect(plan.updates[0].values[0][1]).toBe("Sheet Pan Chicken Fajitas");
    expect(plan.updates[1].values[0][0]).toBe("Active");

    // Brand-new recipe goes to appends with blank D..J
    expect(plan.appends).toHaveLength(1);
    expect(plan.appends[0][1]).toBe("Freezer Breakfast Burritos");
    expect(plan.appends[0][2]).toBe("Breakfast");
    expect(plan.appends[0][6]).toBe(""); // Est. Calories left blank
  });

  it("infers Meal Type from explicit value, meal occasion tag, or freezer flag", () => {
    expect(inferRecipeMealType(makeRecipe({ mealType: "Batch Prep" }))).toBe("Batch Prep");
    expect(
      inferRecipeMealType(makeRecipe({ tags: [{ group: "MEAL_OCCASION", name: "Work lunch" }] })),
    ).toBe("Lunch");
    expect(inferRecipeMealType(makeRecipe({ tags: [], freezerFriendly: true }))).toBe("Batch Prep");
  });

  it("imports D..J nutrition fields back into matching Postgres recipes", () => {
    const sheetRows = parseRecipeIndexRows([
      [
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
      ],
      [
        "2026-12-01",
        "sheet pan chicken fajitas",
        "Dinner",
        "22 min",
        "Long Run",
        "1 plate",
        "620",
        "52",
        "60",
        "Y",
        "Active",
        "Good before long run",
      ],
      [
        "2026-12-01",
        "Unmatched Sheet Meal",
        "Snack",
        "5 min",
        "Rest/Cut",
        "1 cup",
        "200",
        "20",
        "15",
        "N",
        "Active",
        "",
      ],
    ]);

    const res = matchImportedNutritionRows(
      [{ id: "rec-1", title: "Sheet Pan Chicken Fajitas" }],
      sheetRows,
    );

    expect(res.unmatchedSheetMeals).toEqual(["Unmatched Sheet Meal"]);
    expect(res.updates).toHaveLength(1);
    expect(res.updates[0]).toEqual({
      recipeId: "rec-1",
      title: "Sheet Pan Chicken Fajitas",
      data: {
        mealType: "Dinner",
        prepTimeMinutes: 22,
        fuelTier: "Long-Run Carb",
        servingUnit: "1 plate",
        estCalories: 620,
        estProteinG: 52,
        estCarbsG: 60,
        modularCarb: true,
      },
    });
  });
});
