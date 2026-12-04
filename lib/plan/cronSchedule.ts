import prisma from "@/lib/db";
import { getUpcomingDraftWeekKey, resolvePlanningWindow, type PlanningWindowConfig } from "./window";
import { runAutoPlanner } from "./autoPlanner";
import { isPushConfigured, sendAutoPlanNotifications } from "@/lib/push";

export interface AutoDraftScheduleConfig {
  autoDraftEnabled: boolean;
  autoDraftDayOfWeek: number; // 0=Sun..6=Sat
  autoDraftHour: number; // 0..23
  autoDraftMinute: number; // 0..59
  timezone: string;
  lastAutoDraftWindowKey: string | null;
}

export function getLocalDateTimeParts(
  now: Date,
  timezone: string,
): { dayOfWeek: number; hour: number; minute: number; dateKey: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);

  return {
    dayOfWeek: weekdayMap[map.weekday] ?? now.getUTCDay(),
    hour,
    minute,
    dateKey: `${map.year}-${map.month}-${map.day}`,
  };
}

export function evaluateAutoDraftDue(
  config: AutoDraftScheduleConfig,
  now: Date = new Date(),
): {
  due: boolean;
  targetWeekKey: string;
  reason: string;
} {
  const tz = config.timezone || "America/New_York";
  const targetWeekKey = getUpcomingDraftWeekKey(now, tz);

  if (!config.autoDraftEnabled) {
    return { due: false, targetWeekKey, reason: "Auto-draft is disabled" };
  }

  if (config.lastAutoDraftWindowKey === targetWeekKey) {
    return {
      due: false,
      targetWeekKey,
      reason: `Already auto-drafted for week ${targetWeekKey}`,
    };
  }

  const local = getLocalDateTimeParts(now, tz);
  const daysSince = (local.dayOfWeek - config.autoDraftDayOfWeek + 7) % 7;
  const localMinutes = local.hour * 60 + local.minute;
  const scheduledMinutes = config.autoDraftHour * 60 + config.autoDraftMinute;
  const minutesSinceScheduled = daysSince * 1440 + (localMinutes - scheduledMinutes);

  if (minutesSinceScheduled >= 0 && minutesSinceScheduled < 1440) {
    return {
      due: true,
      targetWeekKey,
      reason: `Within 24h schedule window (${local.dateKey})`,
    };
  }

  return {
    due: false,
    targetWeekKey,
    reason: `Outside schedule window (day ${local.dayOfWeek} ${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")})`,
  };
}

export async function maybeRunScheduledAutoPlan(options: {
  force?: boolean;
  now?: Date;
} = {}): Promise<{
  ran: boolean;
  reason: string;
  weekStartKey: string;
  pushSent: number;
  pushFailed: number;
}> {
  const now = options.now ?? new Date();
  const cfg = await prisma.plannerConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  const evalRes = evaluateAutoDraftDue(cfg, now);
  if (!options.force && !evalRes.due) {
    return {
      ran: false,
      reason: evalRes.reason,
      weekStartKey: evalRes.targetWeekKey,
      pushSent: 0,
      pushFailed: 0,
    };
  }

  const result = await runAutoPlanner({
    weekStartKey: evalRes.targetWeekKey,
    replaceAutoDrafts: true,
  });

  await prisma.plannerConfig.update({
    where: { id: "default" },
    data: {
      lastAutoDraftWindowKey: result.weekStartKey,
      lastAutoDraftAt: now,
    },
  });

  const resolved = resolvePlanningWindow(result.weekStartKey, {
    windowStartDay: cfg.windowStartDay,
    windowStartMeal: cfg.windowStartMeal as PlanningWindowConfig["windowStartMeal"],
    windowEndDay: cfg.windowEndDay,
    windowEndMeal: cfg.windowEndMeal as PlanningWindowConfig["windowEndMeal"],
  });

  let pushSent = 0;
  let pushFailed = 0;
  if (isPushConfigured()) {
    const subs = await prisma.pushSubscription.findMany({
      where: { autoPlanReminderEnabled: true },
    });
    const pushRes = await sendAutoPlanNotifications(subs, {
      weekStartKey: result.weekStartKey,
      windowLabel: resolved.label,
    });
    pushSent = pushRes.sent;
    pushFailed = pushRes.failed;
  }

  return {
    ran: true,
    reason: options.force ? "Forced cron run" : evalRes.reason,
    weekStartKey: result.weekStartKey,
    pushSent,
    pushFailed,
  };
}
