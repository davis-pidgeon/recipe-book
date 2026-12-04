import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import { getEffectiveGoogleAuthStatus } from "@/lib/google/auth";
import { normalizeDayOfWeek, normalizeMealPeriod } from "@/lib/plan/window";

async function serializeResponse(
  config: Awaited<ReturnType<typeof prisma.plannerConfig.upsert>>,
) {
  return {
    ok: true,
    config: {
      autoDraftEnabled: config.autoDraftEnabled,
      autoDraftDayOfWeek: config.autoDraftDayOfWeek,
      autoDraftHour: config.autoDraftHour,
      autoDraftMinute: config.autoDraftMinute,
      timezone: config.timezone,
      windowStartDay: config.windowStartDay,
      windowStartMeal: config.windowStartMeal,
      windowEndDay: config.windowEndDay,
      windowEndMeal: config.windowEndMeal,
      sheetId: config.sheetId,
      calendarIds: config.calendarIds,
      lastAutoDraftWindowKey: config.lastAutoDraftWindowKey,
      lastAutoDraftAt: config.lastAutoDraftAt?.toISOString() ?? null,
    },
    googleStatus: await getEffectiveGoogleAuthStatus(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export async function GET() {
  const config = await prisma.plannerConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
  return NextResponse.json(await serializeResponse(config));
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "Invalid payload" }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  const existing = await prisma.plannerConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  const autoDraftHour =
    typeof data.autoDraftHour === "number" &&
    Number.isInteger(data.autoDraftHour) &&
    data.autoDraftHour >= 0 &&
    data.autoDraftHour <= 23
      ? data.autoDraftHour
      : existing.autoDraftHour;

  const autoDraftMinute =
    typeof data.autoDraftMinute === "number" &&
    Number.isInteger(data.autoDraftMinute) &&
    data.autoDraftMinute >= 0 &&
    data.autoDraftMinute <= 59
      ? data.autoDraftMinute
      : existing.autoDraftMinute;

  const calendarIds = Array.isArray(data.calendarIds)
    ? data.calendarIds
        .map((c) => (typeof c === "string" ? c.trim() : ""))
        .filter(Boolean)
    : typeof data.calendarIds === "string"
      ? data.calendarIds
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean)
      : existing.calendarIds;

  const updated = await prisma.plannerConfig.update({
    where: { id: "default" },
    data: {
      autoDraftEnabled:
        typeof data.autoDraftEnabled === "boolean"
          ? data.autoDraftEnabled
          : existing.autoDraftEnabled,
      autoDraftDayOfWeek: normalizeDayOfWeek(
        typeof data.autoDraftDayOfWeek === "number" ? data.autoDraftDayOfWeek : undefined,
        existing.autoDraftDayOfWeek,
      ),
      autoDraftHour,
      autoDraftMinute,
      timezone:
        typeof data.timezone === "string" && data.timezone.trim()
          ? data.timezone.trim()
          : existing.timezone,
      windowStartDay: normalizeDayOfWeek(
        typeof data.windowStartDay === "number" ? data.windowStartDay : undefined,
        existing.windowStartDay,
      ),
      windowStartMeal: normalizeMealPeriod(
        typeof data.windowStartMeal === "string" ? data.windowStartMeal : undefined,
        normalizeMealPeriod(existing.windowStartMeal, "dinner"),
      ),
      windowEndDay: normalizeDayOfWeek(
        typeof data.windowEndDay === "number" ? data.windowEndDay : undefined,
        existing.windowEndDay,
      ),
      windowEndMeal: normalizeMealPeriod(
        typeof data.windowEndMeal === "string" ? data.windowEndMeal : undefined,
        normalizeMealPeriod(existing.windowEndMeal, "lunch"),
      ),
      sheetId:
        typeof data.sheetId === "string" && data.sheetId.trim()
          ? data.sheetId.trim()
          : existing.sheetId,
      calendarIds: calendarIds.length > 0 ? calendarIds : existing.calendarIds,
    },
  });

  revalidatePath("/settings");
  revalidatePath("/plan");
  revalidatePath("/grocery");

  return NextResponse.json(await serializeResponse(updated));
}
