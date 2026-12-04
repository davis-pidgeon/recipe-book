import { describe, expect, it } from "vitest";
import { buildAutoPlanNotification, buildDailyReminders, fridayFirstDayIndex } from "./push";

describe("push reminder helpers", () => {
  it("maps dates to Friday-first dayIndex (Fri=0 .. Thu=6)", () => {
    expect(fridayFirstDayIndex(new Date("2026-11-27T18:00:00Z"))).toBe(0); // Friday
    expect(fridayFirstDayIndex(new Date("2026-11-28T18:00:00Z"))).toBe(1); // Saturday
    expect(fridayFirstDayIndex(new Date("2026-11-26T18:00:00Z"))).toBe(6); // Thursday
  });

  it("builds dinner and grocery reminders when meals and items exist", () => {
    const thursday = new Date("2026-11-26T21:00:00Z"); // dayIndex 6
    const result = buildDailyReminders({
      now: thursday,
      slots: [
        {
          dayIndex: 6,
          slotKey: "dinner",
          label: "Dinner",
          note: null,
          recipeTitle: "Creamy Tomato Pasta",
        },
        {
          dayIndex: 6,
          slotKey: "lunch",
          label: "Lunch",
          note: "Leftovers",
          recipeTitle: null,
        },
      ],
      uncheckedGroceryCount: 4,
    });

    expect(result.dinner).toEqual({
      title: "Tonight’s Dinner",
      body: "Creamy Tomato Pasta",
      url: "/plan",
    });
    expect(result.grocery).toEqual({
      title: "Grocery List Reminder",
      body: "You have 4 items left on your grocery list.",
      url: "/grocery",
    });
  });

  it("returns null reminders when nothing is planned and grocery list is empty", () => {
    const result = buildDailyReminders({
      now: new Date("2026-11-26T21:00:00Z"),
      slots: [
        {
          dayIndex: 0,
          slotKey: "dinner",
          label: "Dinner",
          note: null,
          recipeTitle: "Friday Tacos",
        },
      ],
      uncheckedGroceryCount: 0,
    });

    expect(result.dinner).toBeNull();
    expect(result.grocery).toBeNull();
  });

  it("builds dynamic auto-plan notification payload with window label and week URL", () => {
    expect(
      buildAutoPlanNotification({
        weekStartKey: "2026-12-04",
        windowLabel: "Fri Dec 4 Dinner – Fri Dec 11 Lunch",
      }),
    ).toEqual({
      title: "Your week has been planned!",
      body: "Check & approve your meals for Fri Dec 4 Dinner – Fri Dec 11 Lunch, then sync to Google Sheets.",
      url: "/plan?week=2026-12-04",
    });
  });
});
