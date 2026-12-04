import { describe, expect, it } from "vitest";
import { computeDayTrainingContext, isConvenienceRecipeForWeeknight } from "./nutritionCoachRules";
import { selectMealsWithGeminiOrFallback, type PlannerCandidateRecipe, type PlannerOpenSlot } from "./geminiSelector";
import { computeProteinBridgeRestocks, matchPantryIngredient } from "./autoPlanner";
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
