import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getWeekPlan } from "@/lib/plan/queries";
import { getGroceryData } from "@/lib/grocery/queries";
import { weekKey, weekStartOf } from "@/lib/plan/week";
import {
  buildDailyReminders,
  isPushConfigured,
  sendPushNotification,
} from "@/lib/push";
import { maybeRunScheduledAutoPlan } from "@/lib/plan/cronSchedule";

export const maxDuration = 60;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}

async function handleCron(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isPushConfigured()) {
    return NextResponse.json({ ok: true, skipped: "VAPID not configured", sent: 0 });
  }

  const now = new Date();
  const wk = weekKey(weekStartOf(now));

  const [{ slots }, { built, manual }, subscriptions, autoPlan] = await Promise.all([
    getWeekPlan(wk),
    getGroceryData(wk),
    prisma.pushSubscription.findMany(),
    maybeRunScheduledAutoPlan({ force: false }).catch((err: unknown) => ({
      ran: false,
      reason: err instanceof Error ? err.message : "Auto-plan check failed",
      weekStartKey: wk,
      pushSent: 0,
      pushFailed: 0,
    })),
  ]);

  if (subscriptions.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, subscriptions: 0, autoPlan });
  }

  const uncheckedGroceryCount =
    built.main.filter((line) => !line.checked).length +
    manual.filter((item) => !item.checked).length;

  const { dinner, grocery } = buildDailyReminders({
    now,
    slots: slots.map((s) => ({
      dayIndex: s.dayIndex,
      slotKey: s.slotKey,
      label: s.label,
      note: s.note,
      recipeTitle: s.recipe?.title ?? null,
    })),
    uncheckedGroceryCount,
  });

  let sent = 0;
  let failed = 0;

  for (const sub of subscriptions) {
    if (sub.dinnerReminderEnabled && dinner) {
      const res = await sendPushNotification(sub, dinner);
      if (res.ok) sent += 1;
      else failed += 1;
    }
    if (sub.groceryReminderEnabled && grocery) {
      const res = await sendPushNotification(sub, grocery);
      if (res.ok) sent += 1;
      else failed += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    sent,
    failed,
    dinnerSent: Boolean(dinner),
    grocerySent: Boolean(grocery),
    autoPlan,
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
