import type { DailyMacroTargets, FuelTier } from "@/lib/google/sheets";
import type { MealPeriod } from "./window";
import { getNutritionCoachPromptRules } from "./nutritionCoachRules";

export interface PlannerCandidateRecipe {
  id: string;
  title: string;
  mealType: string | null;
  prepTimeMinutes: number | null;
  fuelTier: string | null;
  estCalories: number | null;
  estProteinG: number | null;
  estCarbsG: number | null;
  modularCarb: boolean;
  easyScaleable: boolean;
  veggieForward: boolean;
  runningRecovery: boolean;
  freezerFriendly: boolean;
  davisFavorite: boolean;
  courtneyFavorite: boolean;
  tags: string[];
  ingredients: string[];
}

export interface PlannerOpenSlot {
  slotRef: string; // `${dateKey}:${slotKey}`
  dateKey: string;
  dayName: string;
  utcDay: number;
  meal: MealPeriod;
  slotKey: string;
  label: string;
  fuelTier: FuelTier;
  trainingLoad: string;
  preferBatchPrep: boolean;
  preferQuickStaple: boolean;
  isRaceRecovery: boolean;
  protectCarbs: boolean;
  allowedRecipeIds: string[];
}

export interface PlannerSelection {
  slotRef: string;
  recipeId: string | null;
  quickStapleNote: string | null;
  sourceStatus: "Home Cooked" | "Batch Prep" | "Quick Staple";
  coachNote: string;
}

export interface MealSelectionOutcome {
  plannerMode: "gemini-flash" | "deterministic-fallback";
  coachSummary: string;
  selections: PlannerSelection[];
  fallbackReason?: string;
}

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

const QUICK_STAPLE_OPTIONS = [
  "Quick Staple: Boosted Ramen w/ Eggs, Edamame & Spinach",
  "Quick Staple: Rotisserie Chicken, Microwave Rice & Steamed Broccoli",
  "Quick Staple: Deli Turkey + Greek Yogurt Bowl & Fruit",
  "Quick Staple: Upgraded Frozen Stir-Fry w/ Extra Chicken & Eggs",
];

function recipeFitsMeal(recipe: PlannerCandidateRecipe, meal: MealPeriod, preferBatchPrep: boolean): number {
  const mt = (recipe.mealType ?? "").toLowerCase();
  const tagJoin = recipe.tags.join(" ").toLowerCase();

  if (preferBatchPrep && (mt === "batch prep" || recipe.freezerFriendly)) return 18;
  if (meal === "breakfast") {
    if (mt === "breakfast" || tagJoin.includes("breakfast")) return 25;
    if (mt === "batch prep" && /burrito|egg|oat|muffin/i.test(recipe.title)) return 15;
    return -10;
  }
  if (meal === "lunch") {
    if (mt === "lunch" || tagJoin.includes("lunch") || mt === "batch prep") return 22;
    if (recipe.freezerFriendly || recipe.easyScaleable) return 10;
    return 0;
  }
  // dinner
  if (mt === "dinner" || tagJoin.includes("dinner")) return 22;
  if (mt === "breakfast") return -12;
  return 6;
}

export function scoreRecipeForSlot(
  recipe: PlannerCandidateRecipe,
  slot: PlannerOpenSlot,
  context: {
    pantryTerms: string[];
    recentRecipeIds: Set<string>;
    chosenCounts: Map<string, number>;
    chosenIngredients: Set<string>;
  },
): number {
  let score = 0;

  score += recipeFitsMeal(recipe, slot.meal, slot.preferBatchPrep);

  // Protein density priority (Nutrition Coach 180-195g/day)
  if (recipe.estProteinG !== null) {
    score += Math.min(30, Math.round(recipe.estProteinG * 0.6));
  }

  // Fuel tier alignment
  if (recipe.fuelTier === slot.fuelTier) score += 20;
  if (slot.fuelTier === "Long-Run Carb") {
    if (recipe.runningRecovery) score += 12;
    if ((recipe.estCarbsG ?? 0) >= 45) score += 10;
  }
  if (slot.fuelTier === "Rest/Cut" && recipe.veggieForward) score += 10;

  // Modular household sizing (6'6" cut + 5'4" maintenance)
  if (recipe.modularCarb) score += 12;
  if (recipe.easyScaleable) score += 8;

  // Household favorites
  if (recipe.davisFavorite) score += 5;
  if (recipe.courtneyFavorite) score += 5;

  // Quick weeknight prep
  if (slot.utcDay >= 1 && slot.utcDay <= 5 && slot.meal === "dinner") {
    if (recipe.prepTimeMinutes !== null && recipe.prepTimeMinutes <= 20) score += 10;
  }

  // Pantry & ingredient reuse
  for (const ing of recipe.ingredients) {
    const low = ing.toLowerCase();
    if (context.pantryTerms.some((p) => low.includes(p) || p.includes(low))) {
      score += 6;
    }
    if (context.chosenIngredients.has(low)) {
      score += 4;
    }
  }

  // Anti-repeat penalty
  if (context.recentRecipeIds.has(recipe.id)) score -= 18;
  const used = context.chosenCounts.get(recipe.id) ?? 0;
  if (used > 0) {
    // Allow batch prep lunch reuse across workdays, penalize dinner repeats strongly
    if (slot.meal === "lunch" && (recipe.freezerFriendly || recipe.mealType === "Batch Prep")) {
      score -= used * 2;
    } else {
      score -= used * 40;
    }
  }

  return score;
}

export function deterministicSelectMeals(params: {
  openSlots: PlannerOpenSlot[];
  recipes: PlannerCandidateRecipe[];
  pantryInStock: string[];
  recentRecipeIds: string[];
  targets: DailyMacroTargets;
  fallbackReason?: string;
}): MealSelectionOutcome {
  const byId = new Map(params.recipes.map((r) => [r.id, r]));
  const pantryTerms = params.pantryInStock.map((p) => p.toLowerCase().trim()).filter(Boolean);
  const recentSet = new Set(params.recentRecipeIds);
  const chosenCounts = new Map<string, number>();
  const chosenIngredients = new Set<string>();
  const selections: PlannerSelection[] = [];

  let quickStapleUsed = 0;

  for (let idx = 0; idx < params.openSlots.length; idx++) {
    const slot = params.openSlots[idx];

    if (slot.isRaceRecovery) {
      selections.push({
        slotRef: slot.slotRef,
        recipeId: null,
        quickStapleNote: "Race Recovery: Easy Protein + Carbs (Takeout or Quick Staple)",
        sourceStatus: "Quick Staple",
        coachNote: "Post-race recovery meal — prioritize protein + glycogen.",
      });
      continue;
    }

    if (slot.preferQuickStaple && quickStapleUsed < 2) {
      const note = QUICK_STAPLE_OPTIONS[quickStapleUsed % QUICK_STAPLE_OPTIONS.length];
      quickStapleUsed += 1;
      selections.push({
        slotRef: slot.slotRef,
        recipeId: null,
        quickStapleNote: note,
        sourceStatus: "Quick Staple",
        coachNote: `${slot.fuelTier} quick staple night to keep weeknights effortless.`,
      });
      continue;
    }

    const candidates = slot.allowedRecipeIds
      .map((id) => byId.get(id))
      .filter((r): r is PlannerCandidateRecipe => Boolean(r));

    if (candidates.length === 0) {
      const note = QUICK_STAPLE_OPTIONS[idx % QUICK_STAPLE_OPTIONS.length];
      selections.push({
        slotRef: slot.slotRef,
        recipeId: null,
        quickStapleNote: note,
        sourceStatus: "Quick Staple",
        coachNote: `Quick ${slot.fuelTier} staple (no matching recipe in filter).`,
      });
      continue;
    }

    let best = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      const sc = scoreRecipeForSlot(c, slot, {
        pantryTerms,
        recentRecipeIds: recentSet,
        chosenCounts,
        chosenIngredients,
      });
      if (sc > bestScore) {
        bestScore = sc;
        best = c;
      }
    }

    chosenCounts.set(best.id, (chosenCounts.get(best.id) ?? 0) + 1);
    for (const ing of best.ingredients) chosenIngredients.add(ing.toLowerCase());

    const isBatch =
      slot.preferBatchPrep ||
      best.mealType === "Batch Prep" ||
      (slot.meal === "lunch" && best.freezerFriendly);

    selections.push({
      slotRef: slot.slotRef,
      recipeId: best.id,
      quickStapleNote: null,
      sourceStatus: isBatch ? "Batch Prep" : "Home Cooked",
      coachNote: `${slot.fuelTier}${best.modularCarb ? " • modular carbs" : ""}${
        best.estProteinG ? ` • ~${best.estProteinG}g protein` : ""
      }`,
    });
  }

  return {
    plannerMode: "deterministic-fallback",
    coachSummary: `Planned ${selections.length} slots aligned with ${params.targets.proteinTargetMin}–${params.targets.proteinTargetMax}g protein targets, quick weeknight prep, and long-run carb protection.`,
    selections,
    fallbackReason: params.fallbackReason,
  };
}

export async function selectMealsWithGeminiOrFallback(params: {
  openSlots: PlannerOpenSlot[];
  recipes: PlannerCandidateRecipe[];
  pantryInStock: string[];
  recentRecipeIds: string[];
  targets: DailyMacroTargets;
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<MealSelectionOutcome> {
  if (params.openSlots.length === 0) {
    return {
      plannerMode: "deterministic-fallback",
      coachSummary: "All slots in this window are already filled or covered by calendar events.",
      selections: [],
    };
  }

  const apiKey = (params.apiKey ?? process.env.GEMINI_API_KEY)?.trim();
  if (!apiKey) {
    return deterministicSelectMeals({
      ...params,
      fallbackReason: "GEMINI_API_KEY not configured",
    });
  }

  const model =
    params.model?.trim() || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const fetchImpl = params.fetchImpl ?? fetch;

  const compactPayload = {
    instructions: getNutritionCoachPromptRules(params.targets),
    pantryInStock: params.pantryInStock.slice(0, 30),
    recentRecipeIds: params.recentRecipeIds,
    eligibleRecipes: params.recipes.map((r) => ({
      id: r.id,
      title: r.title,
      mealType: r.mealType,
      prepMin: r.prepTimeMinutes,
      fuelTier: r.fuelTier,
      kcal: r.estCalories,
      proteinG: r.estProteinG,
      carbsG: r.estCarbsG,
      modularCarb: r.modularCarb,
      freezerFriendly: r.freezerFriendly,
      ingredients: r.ingredients.slice(0, 6),
    })),
    openSlots: params.openSlots.map((s) => ({
      slotRef: s.slotRef,
      dayName: s.dayName,
      meal: s.meal,
      fuelTier: s.fuelTier,
      trainingLoad: s.trainingLoad,
      preferBatchPrep: s.preferBatchPrep,
      preferQuickStaple: s.preferQuickStaple,
      isRaceRecovery: s.isRaceRecovery,
      protectCarbs: s.protectCarbs,
      allowedRecipeIds: s.allowedRecipeIds,
    })),
    outputFormat: {
      coachSummary: "1-2 sentences",
      selections: [
        {
          slotRef: "string",
          recipeId: "one of allowedRecipeIds or null for Quick Staple",
          quickStapleNote: "string or null",
          sourceStatus: "Home Cooked | Batch Prep | Quick Staple",
          coachNote: "short coaching note",
        },
      ],
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: JSON.stringify(compactPayload) }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      },
    );

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return deterministicSelectMeals({
        ...params,
        fallbackReason: `Gemini API returned ${res.status}: ${txt.slice(0, 120)}`,
      });
    }

    const raw = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = raw.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return deterministicSelectMeals({
        ...params,
        fallbackReason: "Gemini API returned empty content",
      });
    }

    const parsed = JSON.parse(text) as {
      coachSummary?: string;
      selections?: Array<{
        slotRef?: string;
        recipeId?: string | null;
        quickStapleNote?: string | null;
        sourceStatus?: string;
        coachNote?: string;
      }>;
    };

    if (!Array.isArray(parsed.selections)) {
      return deterministicSelectMeals({
        ...params,
        fallbackReason: "Gemini JSON missing selections array",
      });
    }

    const bySlotRef = new Map(parsed.selections.map((s) => [s.slotRef, s]));
    const fallback = deterministicSelectMeals(params);
    const fallbackByRef = new Map(fallback.selections.map((s) => [s.slotRef, s]));

    const validatedSelections: PlannerSelection[] = params.openSlots.map((slot) => {
      const aiPick = bySlotRef.get(slot.slotRef);
      const fb = fallbackByRef.get(slot.slotRef)!;
      if (!aiPick) return fb;

      const allowedSet = new Set(slot.allowedRecipeIds);
      const validRecipeId =
        typeof aiPick.recipeId === "string" && allowedSet.has(aiPick.recipeId)
          ? aiPick.recipeId
          : null;

      if (validRecipeId) {
        const status =
          aiPick.sourceStatus === "Batch Prep" ? "Batch Prep" : "Home Cooked";
        return {
          slotRef: slot.slotRef,
          recipeId: validRecipeId,
          quickStapleNote: null,
          sourceStatus: status,
          coachNote: (aiPick.coachNote ?? fb.coachNote).trim() || fb.coachNote,
        };
      }

      if (aiPick.quickStapleNote && aiPick.quickStapleNote.trim()) {
        return {
          slotRef: slot.slotRef,
          recipeId: null,
          quickStapleNote: aiPick.quickStapleNote.trim(),
          sourceStatus: "Quick Staple",
          coachNote: (aiPick.coachNote ?? fb.coachNote).trim() || fb.coachNote,
        };
      }

      return fb;
    });

    return {
      plannerMode: "gemini-flash",
      coachSummary:
        parsed.coachSummary?.trim() || fallback.coachSummary,
      selections: validatedSelections,
    };
  } catch (err: unknown) {
    return deterministicSelectMeals({
      ...params,
      fallbackReason:
        err instanceof Error ? err.message : "Gemini request failed",
    });
  } finally {
    clearTimeout(timer);
  }
}
