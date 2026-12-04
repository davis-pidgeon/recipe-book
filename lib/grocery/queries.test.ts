import { describe, expect, it } from "vitest";
import { parseWeekKey } from "@/lib/plan/week";
import { resolvePlanningWindow } from "@/lib/plan/window";
import { collectWindowSourceIngredients } from "./queries";

describe("collectWindowSourceIngredients", () => {
  it("aggregates Fri Dinner through next Fri Lunch and excludes out-of-window Fri Breakfast", () => {
    const w1 = parseWeekKey("2026-12-04");
    const w2 = parseWeekKey("2026-12-11");
    const window = resolvePlanningWindow("2026-12-04");

    const sources = collectWindowSourceIngredients(
      [
        {
          id: "slot-prev-fri-breakfast",
          weekStart: w1,
          dayIndex: 0,
          slotKey: "breakfast",
          label: "Breakfast",
          scale: 1,
          recipe: {
            id: "r1",
            ingredients: [{ position: 0, quantity: 2, unit: null, name: "bagels" }],
          },
        },
        {
          id: "slot-fri-dinner",
          weekStart: w1,
          dayIndex: 0,
          slotKey: "dinner",
          label: "Dinner",
          scale: 1,
          recipe: {
            id: "r2",
            ingredients: [{ position: 0, quantity: 1, unit: "lb", name: "chicken" }],
          },
        },
        {
          id: "slot-next-fri-lunch",
          weekStart: w2,
          dayIndex: 0,
          slotKey: "lunch",
          label: "Lunch",
          scale: 2,
          recipe: {
            id: "r3",
            ingredients: [{ position: 0, quantity: 2, unit: "cups", name: "rice" }],
          },
        },
        {
          id: "slot-next-fri-dinner",
          weekStart: w2,
          dayIndex: 0,
          slotKey: "dinner",
          label: "Dinner",
          scale: 1,
          recipe: {
            id: "r4",
            ingredients: [{ position: 0, quantity: 1, unit: "lb", name: "salmon" }],
          },
        },
      ],
      window,
    );

    expect(sources.map((s) => s.name)).toEqual(["chicken", "rice"]);
    expect(sources[1].scale).toBe(2);
  });
});
