import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getVapidPublicKey, isPushConfigured } from "@/lib/push";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const endpoint = url.searchParams.get("endpoint");

  const [subscriptionCount, subscription] = await Promise.all([
    prisma.pushSubscription.count(),
    endpoint
      ? prisma.pushSubscription.findUnique({
          where: { endpoint },
          select: {
            dinnerReminderEnabled: true,
            dinnerReminderHour: true,
            groceryReminderEnabled: true,
            autoPlanReminderEnabled: true,
          },
        })
      : Promise.resolve(null),
  ]);

  return NextResponse.json({
    configured: isPushConfigured(),
    vapidPublicKey: getVapidPublicKey(),
    subscriptionCount,
    subscription,
  });
}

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

  const data = body as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    dinnerReminderEnabled?: boolean;
    dinnerReminderHour?: number;
    groceryReminderEnabled?: boolean;
    autoPlanReminderEnabled?: boolean;
  };

  if (!data.endpoint || typeof data.endpoint !== "string") {
    return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
  }

  const hasKeys = Boolean(data.keys?.p256dh && data.keys?.auth);
  const prefsUpdate = {
    ...(typeof data.dinnerReminderEnabled === "boolean"
      ? { dinnerReminderEnabled: data.dinnerReminderEnabled }
      : {}),
    ...(typeof data.dinnerReminderHour === "number"
      ? { dinnerReminderHour: data.dinnerReminderHour }
      : {}),
    ...(typeof data.groceryReminderEnabled === "boolean"
      ? { groceryReminderEnabled: data.groceryReminderEnabled }
      : {}),
    ...(typeof data.autoPlanReminderEnabled === "boolean"
      ? { autoPlanReminderEnabled: data.autoPlanReminderEnabled }
      : {}),
  };

  if (hasKeys) {
    const saved = await prisma.pushSubscription.upsert({
      where: { endpoint: data.endpoint },
      update: {
        p256dh: data.keys!.p256dh!,
        auth: data.keys!.auth!,
        ...prefsUpdate,
      },
      create: {
        endpoint: data.endpoint,
        p256dh: data.keys!.p256dh!,
        auth: data.keys!.auth!,
        ...prefsUpdate,
      },
    });
    return NextResponse.json({
      ok: true,
      subscription: {
        dinnerReminderEnabled: saved.dinnerReminderEnabled,
        dinnerReminderHour: saved.dinnerReminderHour,
        groceryReminderEnabled: saved.groceryReminderEnabled,
        autoPlanReminderEnabled: saved.autoPlanReminderEnabled,
      },
    });
  }

  const existing = await prisma.pushSubscription.findUnique({
    where: { endpoint: data.endpoint },
  });
  if (!existing) {
    return NextResponse.json({ error: "Subscription keys required" }, { status: 400 });
  }

  const updated = await prisma.pushSubscription.update({
    where: { endpoint: data.endpoint },
    data: prefsUpdate,
  });

  return NextResponse.json({
    ok: true,
    subscription: {
      dinnerReminderEnabled: updated.dinnerReminderEnabled,
      dinnerReminderHour: updated.dinnerReminderHour,
      groceryReminderEnabled: updated.groceryReminderEnabled,
      autoPlanReminderEnabled: updated.autoPlanReminderEnabled,
    },
  });
}

export async function DELETE(request: Request) {
  let endpoint: string | null = new URL(request.url).searchParams.get("endpoint");
  if (!endpoint) {
    const body = await request.json().catch(() => null);
    if (body && typeof body === "object" && typeof (body as { endpoint?: unknown }).endpoint === "string") {
      endpoint = (body as { endpoint: string }).endpoint;
    }
  }

  if (!endpoint) {
    return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
  }

  await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  return NextResponse.json({ ok: true });
}
