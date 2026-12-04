import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { approveAndSyncWeekPlan } from "@/lib/google/planSync";
import { getUpcomingDraftWeekKey } from "@/lib/plan/window";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      weekStartKey?: string;
    };
    const weekStartKey = body.weekStartKey || getUpcomingDraftWeekKey();
    const result = await approveAndSyncWeekPlan({ weekStartKey });
    revalidatePath("/plan");
    revalidatePath("/grocery");
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to sync plan to Google Sheet";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
