import * as webpush from "web-push";
import prisma from "@/lib/db";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
}

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  return key && key.trim() ? key.trim() : null;
}

export function isPushConfigured(): boolean {
  const pub = getVapidPublicKey();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subj = process.env.VAPID_SUBJECT?.trim();
  return Boolean(pub && priv && subj);
}

function configureWebPush(): boolean {
  if (!isPushConfigured()) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!.trim(),
    getVapidPublicKey()!,
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  return true;
}

export async function sendPushNotification(
  sub: StoredPushSubscription,
  payload: PushPayload,
  sender: typeof webpush.sendNotification = webpush.sendNotification.bind(webpush),
): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  if (!configureWebPush()) {
    return { ok: false, error: "VAPID keys are not configured" };
  }

  try {
    await sender(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/plan",
        icon: payload.icon ?? "/icon-192.png",
      }),
    );
    return { ok: true };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? (err as { statusCode?: number }).statusCode
        : undefined;
    if (statusCode === 404 || statusCode === 410) {
      await prisma.pushSubscription.deleteMany({ where: { endpoint: sub.endpoint } });
      return { ok: false, expired: true, error: "Subscription expired" };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send notification",
    };
  }
}

export function fridayFirstDayIndex(date: Date): number {
  const day = date.getUTCDay(); // 0=Sun..6=Sat
  return (day + 2) % 7; // Fri=0..Thu=6
}

export interface PlanSlotSummary {
  dayIndex: number;
  slotKey: string;
  label: string;
  note: string | null;
  recipeTitle: string | null;
}

export function buildDailyReminders({
  now,
  slots,
  uncheckedGroceryCount,
}: {
  now: Date;
  slots: PlanSlotSummary[];
  uncheckedGroceryCount: number;
}): { dinner: PushPayload | null; grocery: PushPayload | null } {
  const todayIdx = fridayFirstDayIndex(now);
  const todaySlots = slots.filter(
    (s) => s.dayIndex === todayIdx && (s.recipeTitle || (s.note && s.note.trim())),
  );

  const dinnerSlots = todaySlots.filter(
    (s) =>
      s.slotKey.toLowerCase() === "dinner" ||
      s.label.toLowerCase().includes("dinner"),
  );
  const chosenSlots = dinnerSlots.length > 0 ? dinnerSlots : todaySlots;

  let dinner: PushPayload | null = null;
  if (chosenSlots.length > 0) {
    const names = chosenSlots
      .map((s) => s.recipeTitle || s.note?.trim() || "")
      .filter(Boolean);
    if (names.length > 0) {
      dinner = {
        title: "Tonight’s Dinner",
        body: names.join(" • "),
        url: "/plan",
      };
    }
  }

  const grocery: PushPayload | null =
    uncheckedGroceryCount > 0
      ? {
          title: "Grocery List Reminder",
          body: `You have ${uncheckedGroceryCount} item${uncheckedGroceryCount === 1 ? "" : "s"} left on your grocery list.`,
          url: "/grocery",
        }
      : null;

  return { dinner, grocery };
}

export function buildAutoPlanNotification({
  weekStartKey,
  windowLabel,
}: {
  weekStartKey: string;
  windowLabel: string;
}): PushPayload {
  return {
    title: "Your week has been planned!",
    body: `Check & approve your meals for ${windowLabel}, then sync to Google Sheets.`,
    url: `/plan?week=${weekStartKey}`,
  };
}

export async function sendAutoPlanNotifications(
  subscriptions: StoredPushSubscription[],
  params: { weekStartKey: string; windowLabel: string },
  sender?: typeof webpush.sendNotification,
): Promise<{ sent: number; failed: number }> {
  if (subscriptions.length === 0) return { sent: 0, failed: 0 };
  const payload = buildAutoPlanNotification(params);
  let sent = 0;
  let failed = 0;
  for (const sub of subscriptions) {
    const res = await sendPushNotification(sub, payload, sender);
    if (res.ok) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}
