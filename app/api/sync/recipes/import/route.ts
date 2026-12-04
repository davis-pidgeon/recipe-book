import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { importNutritionFromSheet } from "@/lib/google/recipeSync";

export async function POST() {
  try {
    const result = await importNutritionFromSheet();
    revalidatePath("/recipes");
    revalidatePath("/plan");
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to import nutrition from Google Sheet";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
