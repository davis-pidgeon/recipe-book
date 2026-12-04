import { NextResponse } from "next/server";
import { exportRecipesToSheet } from "@/lib/google/recipeSync";

export async function POST() {
  try {
    const result = await exportRecipesToSheet();
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to export recipes to Google Sheet";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
