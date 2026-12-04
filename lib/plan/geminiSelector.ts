import type { DailyMacroTargets, FuelTier } from "@/lib/google/sheets";
import type { MealPeriod } from "./window";
import { getNutritionCoachPromptRules } from "./nutritionCoachRules";
import type { HouseholdTrendProfile } from "./trends";

export type SlotPreferenceProfile =
  | "courtney-trend"
  | "davis-marathon"
  | "household-modular";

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
  tasteRating?: number | null;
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
  preferenceProfile?: SlotPreferenceProfile;
  preferBatchPrep: boolean;
  preferQuickStaple: boolean;
  isRaceRecovery: boolean;
  protectCarbs: boolean;
  allowedRecipeIds: string[];
}

export function resolveSlotPreferenceProfile(
  slot: Pick<PlannerOpenSlot, "slotKey" | "preferenceProfile">,
): SlotPreferenceProfile {
  if (slot.preferenceProfile) return slot.preferenceProfile;
  if (slot.slotKey === "lunch-courtney") return "courtney-trend";
  if (slot.slotKey === "lunch-davis" || slot.slotKey === "breakfast") {
    return "davis-marathon";
  }
  return "household-modular";
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function parseGeminiJsonPayload(rawText: string): unknown {
  const stripped = stripJsonCodeFences(rawText);
  try {
    return JSON.parse(stripped);
  } catch {
    const firstObj = stripped.indexOf("{");
    const lastObj = stripped.lastIndexOf("}");
    if (firstObj >= 0 && lastObj > firstObj) {
      try {
        return JSON.parse(stripped.slice(firstObj, lastObj + 1));
      } catch {
        // try array below
      }
    }
    const firstArr = stripped.indexOf("[");
    const lastArr = stripped.lastIndexOf("]");
    if (firstArr >= 0 && lastArr > firstArr) {
      return JSON.parse(stripped.slice(firstArr, lastArr + 1));
    }
    throw new Error("Gemini returned invalid JSON");
  }
}

interface RawAiSelection {
  slotRef?: string;
  recipeId?: string | null;
  quickStapleNote?: string | null;
  sourceStatus?: string;
  coachNote?: string;
}

function normalizeSelectionItem(
  item: unknown,
  fallbackSlotRef?: string,
): RawAiSelection | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  const slotRef =
    typeof rec.slotRef === "string"
      ? rec.slotRef
      : typeof rec.slot_ref === "string"
        ? rec.slot_ref
        : fallbackSlotRef;
  if (!slotRef || !slotRef.trim()) return null;

  const rawRecipeId = rec.recipeId ?? rec.recipe_id;
  const rawQuick = rec.quickStapleNote ?? rec.quick_staple_note;
  const rawStatus = rec.sourceStatus ?? rec.source_status;
  const rawNote = rec.coachNote ?? rec.coach_note;

  return {
    slotRef: slotRef.trim(),
    recipeId: typeof rawRecipeId === "string" ? rawRecipeId.trim() : null,
    quickStapleNote: typeof rawQuick === "string" ? rawQuick : null,
    sourceStatus: typeof rawStatus === "string" ? rawStatus : undefined,
    coachNote: typeof rawNote === "string" ? rawNote : undefined,
  };
}

function extractGeminiPlanSelections(rawText: string):
  | { ok: true; coachSummary?: string; selections: RawAiSelection[] }
  | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = parseGeminiJsonPayload(rawText);
  } catch (err: unknown) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Gemini returned invalid JSON",
    };
  }

  const normalizeList = (arr: unknown[]): RawAiSelection[] =>
    arr
      .map((item) => normalizeSelectionItem(item))
      .filter((item): item is RawAiSelection => item !== null);

  if (Array.isArray(parsed)) {
    const selections = normalizeList(parsed);
    if (selections.length > 0) {
      return { ok: true, selections };
    }
    return { ok: false, reason: "Gemini JSON array had no valid selections" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, reason: "Gemini JSON missing selections array" };
  }

  const obj = parsed as Record<string, unknown>;
  const coachSummary =
    typeof obj.coachSummary === "string"
      ? obj.coachSummary
      : typeof obj.coach_summary === "string"
        ? obj.coach_summary
        : undefined;

  const directArrayKeys = [
    "selections",
    "mealPlan",
    "meal_plan",
    "plan",
    "meals",
    "results",
    "items",
    "slots",
  ];
  for (const key of directArrayKeys) {
    if (Array.isArray(obj[key])) {
      return {
        ok: true,
        coachSummary,
        selections: normalizeList(obj[key] as unknown[]),
      };
    }
  }

  // Handle wrapped objects like { outputFormat: { selections: [...] } } or { data: { selections: [...] } }
  for (const wrapKey of ["outputFormat", "data", "response", "result"]) {
    const inner = obj[wrapKey];
    if (inner && typeof inner === "object") {
      if (Array.isArray(inner)) {
        return { ok: true, coachSummary, selections: normalizeList(inner) };
      }
      const innerObj = inner as Record<string, unknown>;
      if (Array.isArray(innerObj.selections)) {
        const innerSummary =
          typeof innerObj.coachSummary === "string"
            ? innerObj.coachSummary
            : coachSummary;
        return {
          ok: true,
          coachSummary: innerSummary,
          selections: normalizeList(innerObj.selections),
        };
      }
    }
  }

  // Handle object map keyed by slotRef (e.g. { "2026-12-05:breakfast": { recipeId: "..." } })
  const mappedSelections: RawAiSelection[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (/^\d{4}-\d{2}-\d{2}:/.test(k)) {
      const norm = normalizeSelectionItem(v, k);
      if (norm) mappedSelections.push(norm);
    }
  }
  if (mappedSelections.length > 0) {
    return { ok: true, coachSummary, selections: mappedSelections };
  }

  const keys = Object.keys(obj).slice(0, 6).join(", ");
  return {
    ok: false,
    reason: keys
      ? `Gemini JSON missing selections array (keys: ${keys})`
      : "Gemini JSON missing selections array",
  };
}

const GEMINI_PLAN_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["coachSummary", "selections"],
  properties: {
    coachSummary: { type: "STRING" },
    selections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["slotRef", "sourceStatus", "coachNote"],
        properties: {
          slotRef: { type: "STRING" },
          recipeId: { type: "STRING", nullable: true },
          quickStapleNote: { type: "STRING", nullable: true },
          sourceStatus: {
            type: "STRING",
            enum: ["Home Cooked", "Batch Prep", "Quick Staple"],
          },
          coachNote: { type: "STRING" },
        },
      },
    },
  },
} as const;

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

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODEL = "gemini-3-flash-preview";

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
    if (mt === "breakfast") return -8;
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
    trends?: HouseholdTrendProfile;
  },
): number {
  let score = 0;
  const profile = resolveSlotPreferenceProfile(slot);

  score += recipeFitsMeal(recipe, slot.meal, slot.preferBatchPrep);

  if (profile === "courtney-trend") {
    // Courtney's weekday lunches follow her 4-8 week kept/swapped trends + favorites
    // without forcing Davis's marathon carb-loading onto her lunches.
    const trendScore = context.trends?.courtneyLunchScores[recipe.id] ?? 0;
    score += Math.min(35, Math.max(-10, trendScore));
    if (recipe.courtneyFavorite) score += 12;
    if (recipe.tasteRating != null && recipe.tasteRating >= 4) {
      score += recipe.tasteRating === 5 ? 6 : 3;
    }
    if (recipe.easyScaleable) score += 6;
    if (recipe.estProteinG !== null) {
      score += Math.min(12, Math.round(recipe.estProteinG * 0.25));
    }
  } else if (profile === "davis-marathon") {
    // Davis's lunches & breakfast lean primarily on Marathon 21-Week Plan & protein targets
    if (recipe.estProteinG !== null) {
      score += Math.min(32, Math.round(recipe.estProteinG * 0.65));
    }
    if (recipe.fuelTier === slot.fuelTier) score += 24;
    if (slot.fuelTier === "Long-Run Carb") {
      if (recipe.runningRecovery) score += 12;
      if ((recipe.estCarbsG ?? 0) >= 45) score += 10;
    }
    if (slot.fuelTier === "Rest/Cut" && recipe.veggieForward) score += 10;
    if (recipe.davisFavorite) score += 8;
    if (recipe.modularCarb) score += 10;
  } else {
    // Shared dinners & weekend lunches balance Marathon fuel tiers, modularity & both tastes
    if (recipe.estProteinG !== null) {
      score += Math.min(30, Math.round(recipe.estProteinG * 0.6));
    }
    if (recipe.fuelTier === slot.fuelTier) score += 20;
    if (slot.fuelTier === "Long-Run Carb") {
      if (recipe.runningRecovery) score += 12;
      if ((recipe.estCarbsG ?? 0) >= 45) score += 10;
    }
    if (slot.fuelTier === "Rest/Cut" && recipe.veggieForward) score += 10;
    if (recipe.modularCarb) score += 12;
    if (recipe.easyScaleable) score += 8;
    if (recipe.davisFavorite) score += 6;
    if (recipe.courtneyFavorite) score += 6;
    const dinnerTrend = context.trends?.courtneyDinnerScores[recipe.id] ?? 0;
    if (dinnerTrend !== 0) {
      score += Math.min(18, Math.max(-8, Math.round(dinnerTrend * 0.6)));
    }
  }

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

  // Anti-repeat penalty (skip cross-week repeat penalty for Courtney's learned lunch rotations)
  if (profile !== "courtney-trend" && context.recentRecipeIds.has(recipe.id)) {
    score -= 18;
  }
  const used = context.chosenCounts.get(recipe.id) ?? 0;
  if (used > 0) {
    if (slot.meal === "lunch" && (recipe.freezerFriendly || recipe.mealType === "Batch Prep")) {
      score -= used * 2;
    } else if (profile === "courtney-trend") {
      score -= used * 12;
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
  trends?: HouseholdTrendProfile;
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
        trends: params.trends,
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

    const profile = resolveSlotPreferenceProfile(slot);
    const noteSuffix =
      profile === "courtney-trend"
        ? `Courtney lunch rotation${best.courtneyFavorite ? " • favorite" : ""}`
        : `${slot.fuelTier}${best.modularCarb ? " • modular carbs" : ""}${
            best.estProteinG ? ` • ~${best.estProteinG}g protein` : ""
          }`;

    selections.push({
      slotRef: slot.slotRef,
      recipeId: best.id,
      quickStapleNote: null,
      sourceStatus: isBatch ? "Batch Prep" : "Home Cooked",
      coachNote: noteSuffix,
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
  trends?: HouseholdTrendProfile;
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
    courtneyTrends: params.trends
      ? {
          lookbackWeeks: params.trends.lookbackWeeks,
          topLunches: params.trends.courtneyTopLunches.map((t) => ({
            id: t.recipeId,
            title: t.title,
            recentCount: t.recentCount,
            courtneyFavorite: t.courtneyFavorite,
            tasteRating: t.tasteRating,
          })),
          topDinners: params.trends.courtneyTopDinners.map((t) => ({
            id: t.recipeId,
            title: t.title,
            recentCount: t.recentCount,
            courtneyFavorite: t.courtneyFavorite,
            tasteRating: t.tasteRating,
          })),
        }
      : undefined,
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
      easyScaleable: r.easyScaleable,
      veggieForward: r.veggieForward,
      runningRecovery: r.runningRecovery,
      freezerFriendly: r.freezerFriendly,
      davisFavorite: r.davisFavorite,
      courtneyFavorite: r.courtneyFavorite,
      tasteRating: r.tasteRating ?? null,
      ingredients: r.ingredients.slice(0, 6),
    })),
    openSlots: params.openSlots.map((s) => ({
      slotRef: s.slotRef,
      dayName: s.dayName,
      meal: s.meal,
      slotKey: s.slotKey,
      preferenceProfile: resolveSlotPreferenceProfile(s),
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

  const attemptGeminiCall = async (
    targetModel: string,
    configMode: "full" | "noThinking" | "minimal",
  ): Promise<
    | { ok: true; text: string }
    | { ok: false; status: number | null; reason: string }
  > => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
    };
    const requestBody: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [{ text: JSON.stringify(compactPayload) }],
        },
      ],
      generationConfig,
    };

    if (configMode !== "minimal") {
      generationConfig.temperature = 0.3;
      generationConfig.maxOutputTokens = 2048;
      generationConfig.responseSchema = GEMINI_PLAN_RESPONSE_SCHEMA;
      if (configMode === "full") {
        if (targetModel.startsWith("gemini-2.5")) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        } else if (targetModel.startsWith("gemini-3")) {
          generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
        }
      }
      requestBody.systemInstruction = {
        parts: [
          {
            text: "You are a nutrition meal planner. Respond ONLY with a single JSON object containing `coachSummary` (string) and `selections` (array of slot picks matching `openSlots`).",
          },
        ],
      };
    }

    try {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          targetModel,
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(requestBody),
        },
      );

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        let detail = txt.replace(/\s+/g, " ").trim();
        try {
          const parsedErr = JSON.parse(txt) as { error?: { message?: string } };
          if (parsedErr?.error?.message) {
            detail = parsedErr.error.message.replace(/\s+/g, " ").trim();
          }
        } catch {
          // Non-JSON error body
        }
        return {
          ok: false,
          status: res.status,
          reason: `Gemini API returned ${res.status}: ${detail.slice(0, 220)}`,
        };
      }

      const raw = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; thought?: boolean }>;
          };
        }>;
      };
      const parts = raw.candidates?.[0]?.content?.parts ?? [];
      const text =
        parts.find((p) => !p.thought && typeof p.text === "string")?.text ??
        parts.find((p) => typeof p.text === "string")?.text;
      if (!text) {
        return {
          ok: false,
          status: 200,
          reason: "Gemini API returned empty content",
        };
      }

      return { ok: true, text };
    } catch (err: unknown) {
      return {
        ok: false,
        status: null,
        reason: err instanceof Error ? err.message : "Gemini request failed",
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const fallback = deterministicSelectMeals(params);
  const fallbackByRef = new Map(fallback.selections.map((s) => [s.slotRef, s]));

  const evaluateModel = async (
    targetModel: string,
  ): Promise<
    | { ok: true; outcome: MealSelectionOutcome }
    | { ok: false; status: number | null; reason: string }
  > => {
    let callResult = await attemptGeminiCall(targetModel, "full");
    if (!callResult.ok && callResult.status === 400) {
      callResult = await attemptGeminiCall(targetModel, "noThinking");
      if (!callResult.ok && callResult.status === 400) {
        callResult = await attemptGeminiCall(targetModel, "minimal");
      }
    }
    if (!callResult.ok) {
      return callResult;
    }

    const extracted = extractGeminiPlanSelections(callResult.text);
    if (!extracted.ok) {
      return { ok: false, status: 200, reason: extracted.reason };
    }

    const bySlotRef = new Map(extracted.selections.map((s) => [s.slotRef, s]));
    let aiMatchedCount = 0;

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
        aiMatchedCount += 1;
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
        aiMatchedCount += 1;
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

    if (aiMatchedCount === 0) {
      return {
        ok: false,
        status: 200,
        reason: "Gemini returned no valid slot selections",
      };
    }

    return {
      ok: true,
      outcome: {
        plannerMode: "gemini-flash",
        coachSummary: extracted.coachSummary?.trim() || fallback.coachSummary,
        selections: validatedSelections,
      },
    };
  };

  try {
    let modelResult = await evaluateModel(model);
    if (
      !modelResult.ok &&
      !params.model?.trim() &&
      model !== FALLBACK_GEMINI_MODEL &&
      (modelResult.status === null ||
        modelResult.status === 200 ||
        modelResult.status === 404 ||
        modelResult.status === 429 ||
        modelResult.status >= 500)
    ) {
      modelResult = await evaluateModel(FALLBACK_GEMINI_MODEL);
    }

    if (modelResult.ok) {
      return modelResult.outcome;
    }

    return {
      ...fallback,
      fallbackReason: modelResult.reason,
    };
  } catch (err: unknown) {
    return {
      ...fallback,
      fallbackReason:
        err instanceof Error ? err.message : "Gemini request failed",
    };
  }
}
