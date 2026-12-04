import {
  findTrainingWeekForDate,
  type DailyMacroTargets,
  type FuelTier,
  type TrainingWeekInfo,
} from "@/lib/google/sheets";

export const PROTEIN_BRIDGE_STAPLES = [
  "Eggs",
  "Nonfat Greek yogurt",
  "Protein granola",
  "Fresh fruit (berries / bananas)",
  "Milk",
  "Deli turkey / deli meat",
  "Rotisserie chicken",
] as const;

export const LONG_RUN_FUEL_ITEMS = [
  "Long-Run Fuel: Caffeinated gels",
  "Long-Run Fuel: Electrolytes",
  "Long-Run Fuel: Quick carbs (chews / bananas)",
] as const;

export interface DayTrainingContext {
  dateKey: string;
  utcDay: number; // 0=Sun..6=Sat
  weekNumber: number | null;
  stage: string | null;
  trainingLoad: string;
  fuelTier: FuelTier;
  isSaturdayRace: boolean;
  raceCarbShiftToFriday: boolean;
  protectLongRunCarbs: boolean;
  sunLongRunMiles: number | null;
  needsLongRunFueling: boolean;
}

const WEEKDAY_TRAINING_DEFAULTS: Record<number, { load: string; tier: FuelTier }> = {
  0: { load: "Long Run", tier: "Long-Run Carb" },
  1: { load: "Rest / Cross-Train", tier: "Rest/Cut" },
  2: { load: "Run + Strength", tier: "Run/Strength" },
  3: { load: "Rest / Cross-Train", tier: "Rest/Cut" },
  4: { load: "Quality Run + Strength", tier: "Run/Strength" },
  5: { load: "Rest / Cross-Train", tier: "Rest/Cut" },
  6: { load: "Easy Run + Pre-Long-Run Prep", tier: "Long-Run Carb" },
};

export function computeDayTrainingContext(
  dateKey: string,
  trainingWeeks: TrainingWeekInfo[],
): DayTrainingContext {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const base = WEEKDAY_TRAINING_DEFAULTS[utcDay] ?? {
    load: "Rest / Cross-Train",
    tier: "Rest/Cut" as FuelTier,
  };

  const week = findTrainingWeekForDate(trainingWeeks, dateKey);
  const sunMiles = week?.sunLongRunMiles ?? null;
  const isSatRace = Boolean(week?.isSaturdayRace);
  const isWeek18 = week?.weekNumber === 18;
  const protectLongRunCarbs =
    Boolean(isWeek18) ||
    (sunMiles !== null && sunMiles >= 10) ||
    isSatRace;
  const needsLongRunFueling = sunMiles !== null && sunMiles >= 8;

  let trainingLoad = base.load;
  let fuelTier: FuelTier = base.tier;
  let raceCarbShiftToFriday = false;

  if (week) {
    if (utcDay === 2 && week.tueWorkout) trainingLoad = week.tueWorkout;
    if (utcDay === 4 && week.thuWorkout) trainingLoad = week.thuWorkout;
    if (utcDay === 6 && week.satWorkout) trainingLoad = week.satWorkout;
    if (utcDay === 0 && week.sunWorkout) trainingLoad = week.sunWorkout;
  }

  if (isSatRace) {
    if (utcDay === 5) {
      fuelTier = "Long-Run Carb";
      trainingLoad = "Pre-Race Carb Load (Sat Race)";
      raceCarbShiftToFriday = true;
    } else if (utcDay === 6) {
      fuelTier = "Rest/Cut";
      trainingLoad = week?.satWorkout || "Race Day (Sat)";
    } else if (utcDay === 0) {
      fuelTier = "Run/Strength";
      trainingLoad = week?.sunWorkout || "Post-Race Recovery";
    }
  } else if (utcDay === 6 && sunMiles !== null && sunMiles >= 10) {
    trainingLoad = `${trainingLoad} (Prep for ${sunMiles} mi Sun)`;
  } else if (utcDay === 6 && isWeek18) {
    trainingLoad = `${trainingLoad} (Prep for Week 18 25-mi run)`;
  }

  return {
    dateKey,
    utcDay,
    weekNumber: week?.weekNumber ?? null,
    stage: week?.stage ?? null,
    trainingLoad,
    fuelTier,
    isSaturdayRace: isSatRace,
    raceCarbShiftToFriday,
    protectLongRunCarbs,
    sunLongRunMiles: sunMiles,
    needsLongRunFueling,
  };
}

export function isConvenienceRecipeForWeeknight(recipe: {
  title: string;
  instructions: string;
  prepTimeMinutes: number | null;
  tags: Array<{ name: string }>;
}): boolean {
  if (recipe.prepTimeMinutes !== null) {
    if (recipe.prepTimeMinutes <= 25) return true;
  }
  const haystack = `${recipe.title} ${recipe.instructions} ${recipe.tags
    .map((t) => t.name)
    .join(" ")}`.toLowerCase();
  if (
    /\bslow\s*cooker\b|\bcrock\s*pot\b|\bsheet[\s-]*pan\b|\bone[\s-]*pot\b|\binstant\s*pot\b|\bair\s*fryer\b|\bskillet\b|\bquick\b/.test(
      haystack,
    )
  ) {
    return true;
  }
  // If prepTimeMinutes is not populated yet from Google Sheet, allow unless explicitly multi-hour
  if (recipe.prepTimeMinutes === null) {
    return !/\b(?:2|3|4)\s*hours?\b|\ball\s*day\b/i.test(haystack);
  }
  return false;
}

export function getNutritionCoachPromptRules(targets: DailyMacroTargets): string {
  return [
    "You are Davis Pidgeon's Nutrition Coach AI planning a weekly household menu for Davis (6'6\", cutting 250 -> 230/225 lb) and Courtney (5'4\", maintaining).",
    `Daily targets from tracker: ~${targets.calorieTargetMin}-${targets.calorieTargetMax} kcal Rest/Cut, 2500-2650 kcal Run/Strength, 2650-2900 kcal Long-Run; prioritize ${targets.proteinTargetMin}-${targets.proteinTargetMax}g+ protein daily for Davis.`,
    "Rules:",
    "1. Slot-specific personalization (preferenceProfile):",
    "   - 'courtney-trend' (lunch-courtney): Lean on courtneyTrends.topLunches (4-8 week history of kept/swapped lunches), courtneyFavorite=true, and high tasteRating. Do NOT force marathon carb-loading or strict Davis cut carb-cycling onto Courtney's weekday lunches.",
    "   - 'davis-marathon' (lunch-davis & breakfast): Lean primarily on Davis's Marathon 21-Week Training Plan fuelTier, Daily Nutrition Log protein/calorie targets, and davisFavorite=true.",
    "   - 'household-modular' (shared dinner & weekend lunch): Favor modular base meals (modularCarb=true or easyScaleable=true) so Davis measures carbs while prioritizing protein/veggies and Courtney portions to appetite; balance fuelTier with both davisFavorite/courtneyFavorite and courtneyTrends.topDinners.",
    "2. Convenience-first: Mon-Fri dinners MUST come only from each slot's allowedRecipeIds (<=25 min, sheet-pan, slow-cooker, one-pot, or quick staple). Include 1 weekend Batch Prep meal and 1-2 upgraded Quick Staple nights when appropriate.",
    "3. Protect training quality: match fuelTier (Rest/Cut vs Run/Strength vs Long-Run Carb) for Davis's meals and shared dinners. Never cut carbs before 10+ mi long runs, Week 18 25-miler, or Friday night before a Saturday Race.",
    "4. Maximize ingredient overlap across adjacent nights and prioritize ingredients already in pantryInStock.",
    "5. Avoid back-to-back dinner repeats from recentRecipeIds or duplicate dinners within the week (Courtney may repeat go-to lunch rotations across weeks when shown in courtneyTrends).",
    "6. Keep coachSummary and coachNote crisp and mobile-friendly.",
  ].join("\n");
}
