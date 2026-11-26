import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { parseWeekKey } from "@/lib/plan/week";
import { revalidatePath } from "next/cache";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const data = body as Record<string, unknown>;

  if (
    data.kind === "line" &&
    typeof data.weekStartKey === "string" &&
    typeof data.lineKey === "string" &&
    typeof data.checked === "boolean"
  ) {
    const weekStart = parseWeekKey(data.weekStartKey);
    await prisma.groceryLineFlag.upsert({
      where: { weekStart_lineKey: { weekStart, lineKey: data.lineKey } },
      update: { checked: data.checked },
      create: { weekStart, lineKey: data.lineKey, checked: data.checked },
    });
    revalidatePath("/grocery");
    return NextResponse.json({ ok: true });
  }

  if (
    data.kind === "manual" &&
    typeof data.id === "string" &&
    typeof data.checked === "boolean"
  ) {
    await prisma.groceryItem.update({
      where: { id: data.id },
      data: { checked: data.checked },
    });
    revalidatePath("/grocery");
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid toggle payload" }, { status: 400 });
}
