import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { isPushConfigured, sendPushNotification } from "@/lib/push";

export async function POST(request: Request) {
  if (!isPushConfigured()) {
    return NextResponse.json(
      { ok: false, configured: false, error: "Web Push VAPID env vars are not configured." },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const endpoint =
    body && typeof body === "object" && typeof (body as { endpoint?: unknown }).endpoint === "string"
      ? (body as { endpoint: string }).endpoint
      : null;

  const subs = endpoint
    ? await prisma.pushSubscription.findMany({ where: { endpoint } })
    : await prisma.pushSubscription.findMany();

  if (subs.length === 0) {
    return NextResponse.json(
      { ok: false, configured: true, error: "No subscribed devices found." },
      { status: 404 },
    );
  }

  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    const res = await sendPushNotification(sub, {
      title: "Recipe Book",
      body: "Dinner & grocery reminders are ready on this device!",
      url: "/plan",
    });
    if (res.ok) sent += 1;
    else failed += 1;
  }

  return NextResponse.json({ ok: sent > 0, configured: true, sent, failed });
}
