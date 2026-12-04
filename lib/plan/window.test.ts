import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLANNING_WINDOW,
  getUpcomingDraftWeekKey,
  getWindowWeekStarts,
  isSlotInPlanningWindow,
  resolvePlanningWindow,
} from "./window";
import { parseWeekKey } from "./week";

describe("configurable planning window", () => {
  it("resolves default Fri Dinner -> next Fri Lunch across two Friday storage weeks", () => {
    const win = resolvePlanningWindow("2026-12-04", DEFAULT_PLANNING_WINDOW);

    expect(win.startDateKey).toBe("2026-12-04");
    expect(win.endDateKey).toBe("2026-12-11");
    expect(win.days).toHaveLength(8);
    expect(win.days[0]).toMatchObject({
      dateKey: "2026-12-04",
      dayName: "Fri",
      planWeekKey: "2026-12-04",
      dayIndex: 0,
      meals: ["dinner"],
    });
    expect(win.days[1].meals).toEqual(["breakfast", "lunch", "dinner"]);
    expect(win.days[7]).toMatchObject({
      dateKey: "2026-12-11",
      dayName: "Fri",
      planWeekKey: "2026-12-11",
      dayIndex: 0,
      meals: ["breakfast", "lunch"],
    });

    const weekStarts = getWindowWeekStarts(win).map((d) => d.toISOString().slice(0, 10));
    expect(weekStarts).toEqual(["2026-12-04", "2026-12-11"]);
  });

  it("includes Fri Dinner and next-Fri Lunch while excluding current Fri Breakfast/Lunch", () => {
    const win = resolvePlanningWindow("2026-12-04", DEFAULT_PLANNING_WINDOW);
    const w1 = parseWeekKey("2026-12-04");
    const w2 = parseWeekKey("2026-12-11");

    // Excluded from Dec 4 grocery window (belonged to Nov 27 window)
    expect(isSlotInPlanningWindow({ weekStart: w1, dayIndex: 0, slotKey: "breakfast" }, win)).toBe(false);
    expect(isSlotInPlanningWindow({ weekStart: w1, dayIndex: 0, slotKey: "lunch" }, win)).toBe(false);

    // Included in Dec 4 grocery window
    expect(isSlotInPlanningWindow({ weekStart: w1, dayIndex: 0, slotKey: "dinner" }, win)).toBe(true);
    expect(isSlotInPlanningWindow({ weekStart: w1, dayIndex: 3, slotKey: "lunch-davis" }, win)).toBe(true);
    expect(isSlotInPlanningWindow({ weekStart: w1, dayIndex: 6, slotKey: "dinner" }, win)).toBe(true);
    expect(isSlotInPlanningWindow({ weekStart: w2, dayIndex: 0, slotKey: "breakfast" }, win)).toBe(true);
    expect(isSlotInPlanningWindow({ weekStart: w2, dayIndex: 0, slotKey: "lunch" }, win)).toBe(true);

    // Excluded (belongs to Dec 11 window)
    expect(isSlotInPlanningWindow({ weekStart: w2, dayIndex: 0, slotKey: "dinner" }, win)).toBe(false);
  });

  it("supports custom windows such as Sun Dinner -> Sun Lunch or Fri Breakfast -> Thu Dinner", () => {
    const friToThu = resolvePlanningWindow("2026-12-04", {
      windowStartDay: 5,
      windowStartMeal: "breakfast",
      windowEndDay: 4,
      windowEndMeal: "dinner",
    });
    expect(friToThu.startDateKey).toBe("2026-12-04");
    expect(friToThu.endDateKey).toBe("2026-12-10");
    expect(friToThu.days).toHaveLength(7);

    const sunToSun = resolvePlanningWindow("2026-12-04", {
      windowStartDay: 0,
      windowStartMeal: "dinner",
      windowEndDay: 0,
      windowEndMeal: "lunch",
    });
    expect(sunToSun.startDateKey).toBe("2026-12-06");
    expect(sunToSun.endDateKey).toBe("2026-12-13");
    expect(sunToSun.days).toHaveLength(8);
  });

  it("computes upcoming Friday planning week from Thursday evening ET", () => {
    // Thursday Dec 3, 2026 7:00 PM EST = Dec 4 00:00 UTC -> local date in NY is Thu Dec 3 -> targets Fri Dec 4
    const thuEvening = new Date("2026-12-04T00:00:00Z");
    expect(getUpcomingDraftWeekKey(thuEvening, "America/New_York")).toBe("2026-12-04");

    // Friday Dec 4, 2026 10:00 AM EST -> targets Fri Dec 4
    const friMorning = new Date("2026-12-04T15:00:00Z");
    expect(getUpcomingDraftWeekKey(friMorning, "America/New_York")).toBe("2026-12-04");
  });
});
