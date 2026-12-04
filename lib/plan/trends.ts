export interface TrendHistorySlot {
  weekStart: Date;
  slotKey: string;
  recipeId: string | null;
  sourceStatus: string | null;
}

export interface TrendRecipeInput {
  id: string;
  title: string;
  courtneyFavorite: boolean;
  tasteRating: number | null;
}

export interface HouseholdTrendItem {
  recipeId: string;
  title: string;
  recentCount: number;
  score: number;
  courtneyFavorite: boolean;
  tasteRating: number | null;
}

export interface HouseholdTrendProfile {
  lookbackWeeks: number;
  courtneyTopLunches: HouseholdTrendItem[];
  courtneyTopDinners: HouseholdTrendItem[];
  courtneyLunchScores: Record<string, number>;
  courtneyDinnerScores: Record<string, number>;
  highlights: string[];
}

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Analyzes 4-8 weeks of PlanSlot history plus explicit preference flags
 * (courtneyFavorite, tasteRating) to learn Courtney's go-to lunch rotations
 * and dinner preferences without forcing marathon carb-loading onto her lunches.
 */
export function computeHouseholdTrends(params: {
  historySlots: TrendHistorySlot[];
  recipes: TrendRecipeInput[];
  anchorWeekStart: Date;
  lookbackWeeks?: number;
}): HouseholdTrendProfile {
  const lookbackWeeks = params.lookbackWeeks ?? 8;
  const anchorMs = params.anchorWeekStart.getTime();
  const recipeById = new Map(params.recipes.map((r) => [r.id, r]));

  const lunchAcc = new Map<string, { count: number; weighted: number }>();
  const dinnerAcc = new Map<string, { count: number; weighted: number }>();

  for (const slot of params.historySlots) {
    if (!slot.recipeId || !recipeById.has(slot.recipeId)) continue;
    const weeksAgo = Math.round((anchorMs - slot.weekStart.getTime()) / MS_PER_WEEK);
    if (weeksAgo < 1 || weeksAgo > lookbackWeeks) continue;

    // Recent 4 weeks carry extra weight; manual keeps/swaps (sourceStatus === null) signal deliberate choice
    const recencyWeight = weeksAgo <= 4 ? 1.5 : 1.0;
    const manualBoost = slot.sourceStatus == null ? 1.0 : 0.0;
    const weight = recencyWeight + manualBoost;

    if (slot.slotKey === "lunch-courtney") {
      const prev = lunchAcc.get(slot.recipeId) ?? { count: 0, weighted: 0 };
      lunchAcc.set(slot.recipeId, {
        count: prev.count + 1,
        weighted: prev.weighted + weight,
      });
    } else if (slot.slotKey === "dinner" || slot.slotKey === "lunch") {
      const prev = dinnerAcc.get(slot.recipeId) ?? { count: 0, weighted: 0 };
      dinnerAcc.set(slot.recipeId, {
        count: prev.count + 1,
        weighted: prev.weighted + weight,
      });
    }
  }

  const courtneyLunchScores: Record<string, number> = {};
  const courtneyDinnerScores: Record<string, number> = {};
  const lunchItems: HouseholdTrendItem[] = [];
  const dinnerItems: HouseholdTrendItem[] = [];

  for (const r of params.recipes) {
    const favBonus = r.courtneyFavorite ? 6 : 0;
    const ratingBonus =
      r.tasteRating != null
        ? r.tasteRating >= 5
          ? 5
          : r.tasteRating === 4
            ? 3
            : r.tasteRating <= 2
              ? -4
              : 0
        : 0;

    const lStat = lunchAcc.get(r.id);
    const lScore = Math.round((lStat?.weighted ?? 0) * 6 + favBonus + ratingBonus);
    if (lScore !== 0) {
      courtneyLunchScores[r.id] = lScore;
    }
    if ((lStat && lStat.count > 0) || r.courtneyFavorite) {
      lunchItems.push({
        recipeId: r.id,
        title: r.title,
        recentCount: lStat?.count ?? 0,
        score: lScore,
        courtneyFavorite: r.courtneyFavorite,
        tasteRating: r.tasteRating,
      });
    }

    const dStat = dinnerAcc.get(r.id);
    const dScore = Math.round((dStat?.weighted ?? 0) * 4 + favBonus + ratingBonus);
    if (dScore !== 0) {
      courtneyDinnerScores[r.id] = dScore;
    }
    if ((dStat && dStat.count > 0) || r.courtneyFavorite) {
      dinnerItems.push({
        recipeId: r.id,
        title: r.title,
        recentCount: dStat?.count ?? 0,
        score: dScore,
        courtneyFavorite: r.courtneyFavorite,
        tasteRating: r.tasteRating,
      });
    }
  }

  const sortItems = (a: HouseholdTrendItem, b: HouseholdTrendItem) =>
    b.score - a.score || b.recentCount - a.recentCount || a.title.localeCompare(b.title);

  const courtneyTopLunches = lunchItems.sort(sortItems).slice(0, 6);
  const courtneyTopDinners = dinnerItems.sort(sortItems).slice(0, 6);

  const highlights: string[] = [];
  const repeatedLunches = courtneyTopLunches.filter((item) => item.recentCount > 0);
  if (repeatedLunches.length > 0) {
    const names = repeatedLunches
      .slice(0, 3)
      .map((i) => `${i.title} (${i.recentCount}x)`)
      .join(", ");
    highlights.push(`Courtney ${lookbackWeeks}-wk lunch trends: ${names}`);
  } else {
    const favLunches = courtneyTopLunches.filter((item) => item.courtneyFavorite);
    if (favLunches.length > 0) {
      highlights.push(
        `Courtney favorites weighted for weekday lunches (${favLunches
          .slice(0, 2)
          .map((i) => i.title)
          .join(", ")})`,
      );
    }
  }

  const repeatedDinners = courtneyTopDinners.filter((item) => item.recentCount > 0);
  if (repeatedDinners.length > 0) {
    const names = repeatedDinners
      .slice(0, 2)
      .map((i) => `${i.title} (${i.recentCount}x)`)
      .join(", ");
    highlights.push(`Shared dinner trends: ${names}`);
  }

  return {
    lookbackWeeks,
    courtneyTopLunches,
    courtneyTopDinners,
    courtneyLunchScores,
    courtneyDinnerScores,
    highlights,
  };
}
