"use server";
import { getRecipe } from "@/lib/recipes/queries";
import type { CookData } from "./cookData.types";
// Note: CookData is intentionally NOT re-exported from this file. See
// cookData.types.ts for why — every export from a file-level "use server"
// module is treated as a Server Function reference by Next 16, which trips
// a build/runtime error for a type-only export. Consumers should import the
// type directly from "./cookData.types".

export async function fetchCookData(recipeId: string): Promise<CookData | null> {
  const r = await getRecipe(recipeId);
  if (!r) return null;
  return {
    title: r.title,
    servings: r.servings,
    instructions: r.instructions,
    ingredients: r.ingredients.map((i) => ({
      quantity: i.quantity,
      unit: i.unit,
      name: i.name,
    })),
  };
}
