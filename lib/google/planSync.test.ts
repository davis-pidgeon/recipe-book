import { describe, expect, it } from "vitest";
import { parseWeekKey } from "@/lib/plan/week";
import { resolvePlanningWindow } from "@/lib/plan/window";
import { buildWeeklyMealPlanSyncOps, type SlotForSheetSync } from "./planSync";

describe("Weekly Meal Plan Sheet sync", () => {
  it("maps daily slots into A1:I, preserves out-of-window cells on boundary dates, and updates/appends by YYYY-MM-DD", () => {
    const w1 = parseWeekKey("2026-12-04");
    const w2 = parseWeekKey("2026-12-11");
    const window = resolvePlanningWindow("2026-12-04");

    const slots: SlotForSheetSync[] = [
      {
        weekStart: w1,
        dayIndex: 0,
        slotKey: "dinner",
        label: "Dinner",
        note: null,
        sourceStatus: "Home Cooked",
        recipe: { title: "Sheet Pan Fajitas" },
      },
      {
        weekStart: w1,
        dayIndex: 1,
        slotKey: "dinner",
        label: "Dinner",
        note: "Eating Out: Date Night Dinner",
        sourceStatus: "Eating Out / Calendar",
        recipe: null,
      },
      {
        weekStart: w1,
        dayIndex: 3, // Monday
        slotKey: "lunch-courtney",
        label: "Lunch (Courtney)",
        note: null,
        sourceStatus: "Batch Prep",
        recipe: { title: "Turkey Bowl" },
      },
      {
        weekStart: w1,
        dayIndex: 3,
        slotKey: "lunch-davis",
        label: "Lunch (Davis)",
        note: null,
        sourceStatus: "Batch Prep",
        recipe: { title: "Breakfast Burrito" },
      },
      {
        weekStart: w2,
        dayIndex: 0,
        slotKey: "lunch",
        label: "Lunch",
        note: null,
        sourceStatus: "Batch Prep",
        recipe: { title: "Leftover Fajitas" },
      },
    ];

    const existing = [
      ["Week / Date", "Day", "Training Load", "Fuel Tier", "Breakfast", "Lunch", "Dinner", "Source / Status", "Calendar Event / Notes"],
      ["2026-12-04", "Fri", "Rest / Cross-Train", "Rest/Cut", "Oats", "Burrito", "Old Dinner", "Home Cooked", ""],
    ];

    const ops = buildWeeklyMealPlanSyncOps({
      window,
      slots,
      summary: {
        fuelTierByDate: {
          "2026-12-04": { fuelTier: "Rest/Cut", trainingLoad: "Rest / Cross-Train", raceCarbShiftToFriday: false },
          "2026-12-05": { fuelTier: "Long-Run Carb", trainingLoad: "Easy Run", raceCarbShiftToFriday: false },
        },
        calendarConflicts: [
          { dateKey: "2026-12-05", meal: "dinner", summary: "Date Night Dinner" },
        ],
        slotNotes: {},
      },
      existingSheetValues: existing,
    });

    expect(ops.needsHeader).toBe(false);
    expect(ops.updates).toHaveLength(1);
    expect(ops.updates[0].a1Range).toBe("A2:I2");
    // Boundary Fri Dec 4 preserves Breakfast="Oats" & Lunch="Burrito" from existing sheet row!
    expect(ops.updates[0].values[0]).toEqual([
      "2026-12-04",
      "Fri",
      "Rest / Cross-Train",
      "Rest/Cut",
      "Oats",
      "Burrito",
      "Sheet Pan Fajitas",
      "Home Cooked",
      "",
    ]);

    // Sat Dec 5..Fri Dec 11 appended (7 rows)
    expect(ops.appends).toHaveLength(7);
    // Sat Dec 5 converts Long-Run Carb -> "Long Run"
    expect(ops.appends[0][3]).toBe("Long Run");
    expect(ops.appends[0][6]).toBe("Eating Out: Date Night Dinner");
    expect(ops.appends[0][7]).toBe("Eating Out / Calendar");
    expect(ops.appends[0][8]).toContain("Date Night Dinner");

    // Mon Dec 7 combines Courtney/Davis lunches
    expect(ops.appends[2][5]).toBe("Courtney: Turkey Bowl | Davis: Breakfast Burrito");
    // Fri Dec 11 lunch populated
    expect(ops.appends[6][5]).toBe("Leftover Fajitas");
  });
});
