import { describe, expect, it } from "vitest";
import { computeDayTrainingContext, isConvenienceRecipeForWeeknight } from "./nutritionCoachRules";
import {
  deterministicSelectMeals,
  selectMealsWithGeminiOrFallback,
  type PlannerCandidateRecipe,
  type PlannerOpenSlot,
} from "./geminiSelector";
import { computeProteinBridgeRestocks, matchPantryIngredient } from "./autoPlanner";
import { computeHouseholdTrends } from "./trends";
import type { DailyMacroTargets, SheetPantryRow, TrainingWeekInfo } from "@/lib/google/sheets";

const TARGETS: DailyMacroTargets = {
  calorieTargetMin: 2300,
  calorieTargetMax: 2450,
  proteinTargetMin: 185,
  proteinTargetMax: 195,
  rawBanner: "2300-2450 kcal | 185-195g protein",
  fromSheet: true,
};

const RECIPES: PlannerCandidateRecipe[] = [
  {
    id: "r-quick-turkey",
    title: "Quick Turkey Taco Skillet",
    mealType: "Dinner",
    prepTimeMinutes: 20,
    fuelTier: "Run/Strength",
    estCalories: 540,
    estProteinG: 48,
    estCarbsG: 45,
    modularCarb: true,
    easyScaleable: true,
    veggieForward: true,
    runningRecovery: false,
    freezerFriendly: false,
    davisFavorite: true,
    courtneyFavorite: true,
    tags: ["Work dinner"],
    ingredients: ["ground turkey", "black beans", "rice", "bell pepper"],
  },
  {
    id: "r-slow-roast",
    title: "Elaborate Multi-Hour Beef Wellington",
    mealType: "Dinner",
    prepTimeMinutes: 120,
    fuelTier: "Long-Run Carb",
    estCalories: 850,
    estProteinG: 42,
    estCarbsG: 70,
    modularCarb: false,
    easyScaleable: false,
    veggieForward: false,
    runningRecovery: true,
    freezerFriendly: false,
    davisFavorite: false,
    courtneyFavorite: false,
    tags: ["Weekend dinner"],
    ingredients: ["beef tenderloin", "puff pastry"],
  },
  {
    id: "r-burritos",
    title: "Freezer Breakfast Burritos",
    mealType: "Batch Prep",
    prepTimeMinutes: 35,
    fuelTier: "Rest/Cut",
    estCalories: 420,
    estProteinG: 34,
    estCarbsG: 36,
    modularCarb: true,
    easyScaleable: true,
    veggieForward: false,
    runningRecovery: false,
    freezerFriendly: true,
    davisFavorite: true,
    courtneyFavorite: false,
    tags: ["Work breakfast", "Work lunch"],
    ingredients: ["eggs", "chicken sausage", "tortillas"],
  },
];

describe("Nutrition Coach rules & training context", () => {
  it("applies Race Week Saturday override shifting Long-Run Carb dinner to Friday", () => {
    const weeks: TrainingWeekInfo[] = [
      {
        weekNumber: 9,
        stage: "Build",
        datesRaw: "Jan 25 – Jan 31",
        startDate: "2027-01-25",
        endDate: "2027-01-31",
        tueWorkout: "5 mi easy",
        thuWorkout: "4 mi tempo",
        satWorkout: "Half Marathon Race",
        sunWorkout: "Rest / Walk",
        plannedMiles: 28,
        sunLongRunMiles: 0,
        isSaturdayRace: true,
        notes: "Race Week",
      },
    ];

    const fri = computeDayTrainingContext("2027-01-29", weeks);
    expect(fri.fuelTier).toBe("Long-Run Carb");
    expect(fri.raceCarbShiftToFriday).toBe(true);
    expect(fri.protectLongRunCarbs).toBe(true);

    const sat = computeDayTrainingContext("2027-01-30", weeks);
    expect(sat.fuelTier).toBe("Rest/Cut");
    expect(sat.isSaturdayRace).toBe(true);
  });

  it("flags 8+ mile Sunday runs for running fuel & 10+ mile runs for carb protection", () => {
    const weeks: TrainingWeekInfo[] = [
      {
        weekNumber: 5,
        stage: "Base",
        datesRaw: "Dec 28 – Jan 3",
        startDate: "2026-12-28",
        endDate: "2027-01-03",
        tueWorkout: "5 mi",
        thuWorkout: "6 mi",
        satWorkout: "3 mi easy",
        sunWorkout: "10 mi long run",
        plannedMiles: 24,
        sunLongRunMiles: 10,
        isSaturdayRace: false,
        notes: "",
      },
    ];
    const sun = computeDayTrainingContext("2027-01-03", weeks);
    expect(sun.needsLongRunFueling).toBe(true);
    expect(sun.protectLongRunCarbs).toBe(true);
  });

  it("enforces <=25 min or slow-cooker/sheet-pan filter on weeknight dinners", () => {
    expect(
      isConvenienceRecipeForWeeknight({
        title: "Quick Turkey Taco Skillet",
        instructions: "Brown turkey in skillet for 15 min.",
        prepTimeMinutes: 20,
        tags: [],
      }),
    ).toBe(true);
    expect(
      isConvenienceRecipeForWeeknight({
        title: "Beef Wellington",
        instructions: "Chill and bake.",
        prepTimeMinutes: 120,
        tags: [],
      }),
    ).toBe(false);
    expect(
      isConvenienceRecipeForWeeknight({
        title: "Slow Cooker Pulled Chicken",
        instructions: "Add to slow cooker for 6 hours.",
        prepTimeMinutes: 45,
        tags: [],
      }),
    ).toBe(true);
  });
});

describe("Gemini Flash selector & deterministic fallback", () => {
  const slots: PlannerOpenSlot[] = [
    {
      slotRef: "2026-12-08:dinner",
      dateKey: "2026-12-08",
      dayName: "Tue",
      utcDay: 2,
      meal: "dinner",
      slotKey: "dinner",
      label: "Dinner",
      fuelTier: "Run/Strength",
      trainingLoad: "Run + Strength",
      preferBatchPrep: false,
      preferQuickStaple: false,
      isRaceRecovery: false,
      protectCarbs: false,
      allowedRecipeIds: ["r-quick-turkey"],
    },
    {
      slotRef: "2026-12-06:lunch",
      dateKey: "2026-12-06",
      dayName: "Sun",
      utcDay: 0,
      meal: "lunch",
      slotKey: "lunch",
      label: "Lunch",
      fuelTier: "Long-Run Carb",
      trainingLoad: "Long Run",
      preferBatchPrep: true,
      preferQuickStaple: false,
      isRaceRecovery: false,
      protectCarbs: true,
      allowedRecipeIds: ["r-quick-turkey", "r-burritos"],
    },
  ];

  it("uses Gemini Flash structured JSON output and rejects disallowed recipe IDs", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      coachSummary: "High-protein week with Sunday batch burritos.",
                      selections: [
                        {
                          slotRef: "2026-12-08:dinner",
                          recipeId: "r-slow-roast", // NOT allowed on Tue! Should fall back safely
                          quickStapleNote: null,
                          sourceStatus: "Home Cooked",
                          coachNote: "Invalid pick",
                        },
                        {
                          slotRef: "2026-12-06:lunch",
                          recipeId: "r-burritos",
                          quickStapleNote: null,
                          sourceStatus: "Batch Prep",
                          coachNote: "Prepped burritos for the week",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );

    const out = await selectMealsWithGeminiOrFallback({
      openSlots: slots,
      recipes: RECIPES,
      pantryInStock: ["rice"],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch,
    });

    expect(out.plannerMode).toBe("gemini-flash");
    expect(out.coachSummary).toBe("High-protein week with Sunday batch burritos.");
    // Disallowed r-slow-roast replaced with valid deterministic Tue dinner
    expect(out.selections[0].recipeId).toBe("r-quick-turkey");
    expect(out.selections[1].recipeId).toBe("r-burritos");
    expect(out.selections[1].sourceStatus).toBe("Batch Prep");
  });

  it("falls back cleanly to deterministic Nutrition Coach scorer when Gemini fails or key missing", async () => {
    const out = await selectMealsWithGeminiOrFallback({
      openSlots: slots,
      recipes: RECIPES,
      pantryInStock: ["eggs", "rice"],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "",
    });

    expect(out.plannerMode).toBe("deterministic-fallback");
    expect(out.selections[0].recipeId).toBe("r-quick-turkey");
    expect(out.selections[1].recipeId).toBe("r-burritos");
    expect(out.selections[1].sourceStatus).toBe("Batch Prep");
  });
});

describe("Pantry netting & protein-bridge restocks", () => {
  const pantry: SheetPantryRow[] = [
    {
      rowNumber: 2,
      itemName: "Chicken breast",
      category: "Protein Staple",
      qtyRemaining: 3,
      unit: "lb",
      restockThreshold: 1,
      estCalories: 165,
      estProteinG: 31,
      estCarbsG: 0,
      lastUpdated: "2026-12-01",
      notes: "",
    },
    {
      rowNumber: 3,
      itemName: "Nonfat Greek yogurt",
      category: "Protein Staple",
      qtyRemaining: 1,
      unit: "tub",
      restockThreshold: 1,
      estCalories: 90,
      estProteinG: 18,
      estCarbsG: 5,
      lastUpdated: "2026-12-01",
      notes: "",
    },
    {
      rowNumber: 4,
      itemName: "Eggs",
      category: "Protein Staple",
      qtyRemaining: 12,
      unit: "eggs",
      restockThreshold: 6,
      estCalories: 70,
      estProteinG: 6,
      estCarbsG: 0,
      lastUpdated: "2026-12-01",
      notes: "",
    },
  ];

  it("matches in-stock pantry ingredients and computes low-threshold + missing protein-bridge restocks", () => {
    expect(matchPantryIngredient("1.5 lb chicken breast", pantry)?.itemName).toBe("Chicken breast");
    expect(matchPantryIngredient("salmon fillet", pantry)).toBeNull();

    const restocks = computeProteinBridgeRestocks(pantry);
    expect(restocks).toContain("Restock: Nonfat Greek yogurt (tub)");
    expect(restocks.some((r) => r.includes("Eggs"))).toBe(false); // 12 > threshold 6
    expect(restocks).toContain("Protein Bridge: Protein granola");
  });
});

describe("Courtney 4-8 week trend learning & AI prompt context", () => {
  const anchor = new Date("2026-12-11T00:00:00.000Z");

  const trendRecipes: PlannerCandidateRecipe[] = [
    {
      id: "r-courtney-salad",
      title: "Mediterranean Chickpea Salad",
      mealType: "Lunch",
      prepTimeMinutes: 10,
      fuelTier: "Rest/Cut",
      estCalories: 390,
      estProteinG: 18,
      estCarbsG: 42,
      modularCarb: false,
      easyScaleable: true,
      veggieForward: true,
      runningRecovery: false,
      freezerFriendly: false,
      davisFavorite: false,
      courtneyFavorite: true,
      tasteRating: 5,
      tags: ["Work lunch"],
      ingredients: ["chickpeas", "cucumber", "feta"],
    },
    {
      id: "r-davis-carb-bowl",
      title: "High-Carb Marathon Pasta & Turkey",
      mealType: "Lunch",
      prepTimeMinutes: 20,
      fuelTier: "Long-Run Carb",
      estCalories: 720,
      estProteinG: 52,
      estCarbsG: 90,
      modularCarb: true,
      easyScaleable: true,
      veggieForward: false,
      runningRecovery: true,
      freezerFriendly: false,
      davisFavorite: true,
      courtneyFavorite: false,
      tasteRating: 4,
      tags: ["Work lunch"],
      ingredients: ["pasta", "ground turkey"],
    },
  ];

  it("learns Courtney 4-8 week lunch trends without forcing marathon carb-loading onto her lunch", () => {
    const historySlots = [
      {
        weekStart: new Date("2026-12-04T00:00:00.000Z"), // 1 week ago
        slotKey: "lunch-courtney",
        recipeId: "r-courtney-salad",
        sourceStatus: null, // manual keep/pick
      },
      {
        weekStart: new Date("2026-11-20T00:00:00.000Z"), // 3 weeks ago
        slotKey: "lunch-courtney",
        recipeId: "r-courtney-salad",
        sourceStatus: "Home Cooked",
      },
      {
        weekStart: new Date("2026-10-30T00:00:00.000Z"), // 6 weeks ago
        slotKey: "lunch-courtney",
        recipeId: "r-courtney-salad",
        sourceStatus: null,
      },
      {
        weekStart: new Date("2026-12-04T00:00:00.000Z"), // 1 week ago
        slotKey: "lunch-davis",
        recipeId: "r-davis-carb-bowl",
        sourceStatus: "Home Cooked",
      },
    ];

    const trends = computeHouseholdTrends({
      historySlots,
      recipes: trendRecipes.map((r) => ({
        id: r.id,
        title: r.title,
        courtneyFavorite: r.courtneyFavorite,
        tasteRating: r.tasteRating ?? null,
      })),
      anchorWeekStart: anchor,
      lookbackWeeks: 8,
    });

    expect(trends.courtneyTopLunches[0]?.recipeId).toBe("r-courtney-salad");
    expect(trends.courtneyTopLunches[0]?.recentCount).toBe(3);
    expect(trends.highlights[0]).toContain("Mediterranean Chickpea Salad (3x)");

    const slots: PlannerOpenSlot[] = [
      {
        slotRef: "2026-12-14:lunch-courtney",
        dateKey: "2026-12-14",
        dayName: "Mon",
        utcDay: 1,
        meal: "lunch",
        slotKey: "lunch-courtney",
        label: "Lunch (Courtney)",
        fuelTier: "Long-Run Carb",
        trainingLoad: "Long Run Prep",
        preferenceProfile: "courtney-trend",
        preferBatchPrep: false,
        preferQuickStaple: false,
        isRaceRecovery: false,
        protectCarbs: true,
        allowedRecipeIds: ["r-courtney-salad", "r-davis-carb-bowl"],
      },
      {
        slotRef: "2026-12-14:lunch-davis",
        dateKey: "2026-12-14",
        dayName: "Mon",
        utcDay: 1,
        meal: "lunch",
        slotKey: "lunch-davis",
        label: "Lunch (Davis)",
        fuelTier: "Long-Run Carb",
        trainingLoad: "Long Run Prep",
        preferenceProfile: "davis-marathon",
        preferBatchPrep: false,
        preferQuickStaple: false,
        isRaceRecovery: false,
        protectCarbs: true,
        allowedRecipeIds: ["r-courtney-salad", "r-davis-carb-bowl"],
      },
    ];

    const out = deterministicSelectMeals({
      openSlots: slots,
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: ["r-courtney-salad"], // eaten last week — should NOT block Courtney's rotation!
      targets: TARGETS,
      trends,
    });

    expect(out.selections[0].recipeId).toBe("r-courtney-salad");
    expect(out.selections[1].recipeId).toBe("r-davis-carb-bowl");
  });

  it("sends courtneyTrends & preferenceProfile to Gemini Flash and parses fenced JSON", async () => {
    let sentPayload: Record<string, unknown> | null = null;
    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
      };
      sentPayload = JSON.parse(body.contents?.[0]?.parts?.[0]?.text ?? "{}") as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text:
                      "```json\n" +
                      JSON.stringify({
                        coachSummary: "AI Coach matched Courtney's lunch trend and Davis's fuel tier.",
                        selections: [
                          {
                            slotRef: "2026-12-14:lunch-courtney",
                            recipeId: "r-courtney-salad",
                            quickStapleNote: null,
                            sourceStatus: "Home Cooked",
                            coachNote: "Courtney 8-wk lunch go-to",
                          },
                        ],
                      }) +
                      "\n```",
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const trends = computeHouseholdTrends({
      historySlots: [
        {
          weekStart: new Date("2026-12-04T00:00:00.000Z"),
          slotKey: "lunch-courtney",
          recipeId: "r-courtney-salad",
          sourceStatus: null,
        },
      ],
      recipes: trendRecipes.map((r) => ({
        id: r.id,
        title: r.title,
        courtneyFavorite: r.courtneyFavorite,
        tasteRating: r.tasteRating ?? null,
      })),
      anchorWeekStart: anchor,
    });

    const out = await selectMealsWithGeminiOrFallback({
      openSlots: [
        {
          slotRef: "2026-12-14:lunch-courtney",
          dateKey: "2026-12-14",
          dayName: "Mon",
          utcDay: 1,
          meal: "lunch",
          slotKey: "lunch-courtney",
          label: "Lunch (Courtney)",
          fuelTier: "Rest/Cut",
          trainingLoad: "Rest",
          preferenceProfile: "courtney-trend",
          preferBatchPrep: false,
          preferQuickStaple: false,
          isRaceRecovery: false,
          protectCarbs: false,
          allowedRecipeIds: ["r-courtney-salad", "r-davis-carb-bowl"],
        },
      ],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      trends,
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch,
    });

    expect(out.plannerMode).toBe("gemini-flash");
    expect(out.selections[0].recipeId).toBe("r-courtney-salad");
    expect(sentPayload).not.toBeNull();
    expect(
      (sentPayload as { courtneyTrends?: { topLunches?: Array<{ id: string }> } })
        .courtneyTrends?.topLunches?.[0]?.id,
    ).toBe("r-courtney-salad");
  });

  it("ignores Gemini thought parts, retries transient 503 with fallback Flash model, and guards empty matches", async () => {
    const calledUrls: string[] = [];
    const retryFetch: typeof fetch = async (url) => {
      calledUrls.push(String(url));

      if (calledUrls.length === 1) {
        return new Response("overloaded", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: "thinking step..." },
                  {
                    text: JSON.stringify({
                      coachSummary: "Retried on lite Flash cleanly.",
                      selections: [
                        {
                          slotRef: "2026-12-14:lunch-courtney",
                          recipeId: "r-courtney-salad",
                          quickStapleNote: null,
                          sourceStatus: "Home Cooked",
                          coachNote: "Favorite salad rotation",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const slot: PlannerOpenSlot = {
      slotRef: "2026-12-14:lunch-courtney",
      dateKey: "2026-12-14",
      dayName: "Mon",
      utcDay: 1,
      meal: "lunch",
      slotKey: "lunch-courtney",
      label: "Lunch (Courtney)",
      fuelTier: "Rest/Cut",
      trainingLoad: "Rest",
      preferenceProfile: "courtney-trend",
      preferBatchPrep: false,
      preferQuickStaple: false,
      isRaceRecovery: false,
      protectCarbs: false,
      allowedRecipeIds: ["r-courtney-salad", "r-davis-carb-bowl"],
    };

    const retried = await selectMealsWithGeminiOrFallback({
      openSlots: [slot],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: retryFetch,
    });

    expect(calledUrls.length).toBe(2);
    expect(calledUrls[0]).toContain("gemini-3.5-flash-lite:");
    expect(calledUrls[1]).toContain("gemini-3-flash-preview:");
    expect(retried.plannerMode).toBe("gemini-flash");
    expect(retried.selections[0].recipeId).toBe("r-courtney-salad");

    const invalidSlotFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      coachSummary: "Bogus",
                      selections: [
                        {
                          slotRef: "unknown-slot",
                          recipeId: "r-courtney-salad",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );

    const guarded = await selectMealsWithGeminiOrFallback({
      openSlots: [slot],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: invalidSlotFetch,
    });

    expect(guarded.plannerMode).toBe("deterministic-fallback");
    expect(guarded.fallbackReason).toContain("no valid slot selections");

    const errorFormatFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 402,
            message: "Your prepayment credits are depleted. Please go to AI Studio.",
          },
        }),
        { status: 402 },
      );

    const errOut = await selectMealsWithGeminiOrFallback({
      openSlots: [slot],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: errorFormatFetch,
    });
    expect(errOut.plannerMode).toBe("deterministic-fallback");
    expect(errOut.fallbackReason).toBe(
      "Gemini API returned 402: Your prepayment credits are depleted. Please go to AI Studio.",
    );
  });

  it("sends responseSchema, normalizes wrapped/array/snake_case JSON, and retries fallback model on missing selections", async () => {
    let sentSchema: unknown;
    const arrayFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        generationConfig?: { responseSchema?: unknown };
      };
      sentSchema = body.generationConfig?.responseSchema;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        slot_ref: "2026-12-14:lunch-courtney",
                        recipe_id: "r-courtney-salad",
                        source_status: "Home Cooked",
                        coach_note: "Courtney lunch pick",
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const slot: PlannerOpenSlot = {
      slotRef: "2026-12-14:lunch-courtney",
      dateKey: "2026-12-14",
      dayName: "Mon",
      utcDay: 1,
      meal: "lunch",
      slotKey: "lunch-courtney",
      label: "Lunch (Courtney)",
      fuelTier: "Rest/Cut",
      trainingLoad: "Rest",
      preferenceProfile: "courtney-trend",
      preferBatchPrep: false,
      preferQuickStaple: false,
      isRaceRecovery: false,
      protectCarbs: false,
      allowedRecipeIds: ["r-courtney-salad", "r-davis-carb-bowl"],
    };

    const arrayOut = await selectMealsWithGeminiOrFallback({
      openSlots: [slot],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: arrayFetch,
    });
    expect(sentSchema).toBeTruthy();
    expect(arrayOut.plannerMode).toBe("gemini-flash");
    expect(arrayOut.selections[0].recipeId).toBe("r-courtney-salad");
    expect(arrayOut.selections[0].coachNote).toBe("Courtney lunch pick");

    const calledUrls: string[] = [];
    const missingThenValidFetch: typeof fetch = async (url) => {
      calledUrls.push(String(url));
      if (calledUrls.length === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ coachSummary: "Oops missing selections" }) }],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      mealPlan: [
                        {
                          slotRef: "2026-12-14:lunch-courtney",
                          recipeId: "r-courtney-salad",
                          sourceStatus: "Home Cooked",
                          coachNote: "Recovered via fallback model",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const recovered = await selectMealsWithGeminiOrFallback({
      openSlots: [slot],
      recipes: trendRecipes,
      pantryInStock: [],
      recentRecipeIds: [],
      targets: TARGETS,
      apiKey: "test-gemini-key",
      fetchImpl: missingThenValidFetch,
    });

    expect(calledUrls.length).toBe(2);
    expect(calledUrls[0]).toContain("gemini-3.5-flash-lite:");
    expect(calledUrls[1]).toContain("gemini-3-flash-preview:");
    expect(recovered.plannerMode).toBe("gemini-flash");
    expect(recovered.selections[0].recipeId).toBe("r-courtney-salad");
  });
});
