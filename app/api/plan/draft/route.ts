import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { runAutoPlanner } from "@/lib/plan/autoPlanner";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      weekStartKey?: string;
      replaceAutoDrafts?: boolean;
    };
    const result = await runAutoPlanner({
      weekStartKey: body.weekStartKey,
      replaceAutoDrafts: body.replaceAutoDrafts ?? true,
    });
    revalidatePath("/plan");
    revalidatePath("/grocery");
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to draft meal plan";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
