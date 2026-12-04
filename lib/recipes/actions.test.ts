import { expect, test } from "vitest";
import { parseRecipeForm } from "./parseRecipeForm";

function form(entries: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

test("parses core fields, ingredients JSON, tags, flags, ratings", () => {
  const f = form([
    ["title", "Fajitas"],
    ["servings", "4"],
    ["instructions", "Cook in a skillet"],
    ["notes", "Great with rice"],
    ["ingredients", JSON.stringify([{ quantity: 2, unit: "cups", name: "peppers" }])],
    ["tagId", "t1"],
    ["tagId", "t2"],
    ["veggieForward", "on"],
    ["tasteRating", "5"],
    ["costRating", ""],
  ]);
  const input = parseRecipeForm(f);
  expect(input.title).toBe("Fajitas");
  expect(input.servings).toBe(4);
  expect(input.instructions).toBe("Cook in a skillet");
  expect(input.notes).toBe("Great with rice");
  expect(input.ingredients).toEqual([{ quantity: 2, unit: "cups", name: "peppers" }]);
  expect(input.tagIds).toEqual(["t1", "t2"]);
  expect(input.flags.veggieForward).toBe(true);
  expect(input.tasteRating).toBe(5);
  expect(input.costRating).toBeNull();
  expect(input.estCalories).toBeNull();
  expect(input.modularCarb).toBe(false);
});

test("parses optional nutrition & planner attributes when provided", () => {
  const f = form([
    ["title", "Turkey Bowl"],
    ["servings", "4"],
    ["instructions", "Cook turkey"],
    ["notes", ""],
    ["ingredients", "[]"],
    ["mealType", "Dinner"],
    ["prepTimeMinutes", "20"],
    ["fuelTier", "Run/Strength"],
    ["servingUnit", "1 bowl"],
    ["estCalories", "540"],
    ["estProteinG", "46"],
    ["estCarbsG", "48"],
    ["modularCarb", "on"],
  ]);
  const input = parseRecipeForm(f);
  expect(input.mealType).toBe("Dinner");
  expect(input.prepTimeMinutes).toBe(20);
  expect(input.fuelTier).toBe("Run/Strength");
  expect(input.servingUnit).toBe("1 bowl");
  expect(input.estCalories).toBe(540);
  expect(input.estProteinG).toBe(46);
  expect(input.estCarbsG).toBe(48);
  expect(input.modularCarb).toBe(true);
});

test("handles malformed ingredients JSON gracefully", () => {
  const f = form([
    ["title", "Pasta"],
    ["servings", "2"],
    ["instructions", "Boil pasta"],
    ["notes", ""],
    ["ingredients", "not json"],
  ]);
  const input = parseRecipeForm(f);
  expect(input.title).toBe("Pasta");
  expect(input.ingredients).toEqual([]);
});
