import { describe, expect, it } from "vitest";
import { classifyCalendarEvent, fetchCalendarMealConflicts } from "./calendar";

describe("google calendar meal-conflict classifier", () => {
  it("detects meal-covering events in EST/EDT and ignores non-meal workouts/errands", () => {
    const dinnerEvent = {
      id: "1",
      summary: "Dinner with Sarah & Mike",
      start: { dateTime: "2026-12-04T18:30:00-05:00" },
      end: { dateTime: "2026-12-04T20:30:00-05:00" },
    };
    const workoutEvent = {
      id: "2",
      summary: "Evening Strength + Tempo Run",
      start: { dateTime: "2026-12-04T17:30:00-05:00" },
      end: { dateTime: "2026-12-04T19:00:00-05:00" },
    };
    const dentistEvent = {
      id: "3",
      summary: "Dentist Appointment",
      start: { dateTime: "2026-12-07T12:00:00-05:00" },
      end: { dateTime: "2026-12-07T13:00:00-05:00" },
    };
    const brunchEvent = {
      id: "4",
      summary: "Sunday Brunch at Biscuit Love",
      start: { dateTime: "2026-12-06T10:00:00-05:00" },
      end: { dateTime: "2026-12-06T12:00:00-05:00" },
    };

    expect(
      classifyCalendarEvent(dinnerEvent, "davispidgeon81@gmail.com", "America/New_York"),
    ).toEqual([
      {
        dateKey: "2026-12-04",
        meal: "dinner",
        summary: "Dinner with Sarah & Mike",
        calendarId: "davispidgeon81@gmail.com",
      },
    ]);

    expect(
      classifyCalendarEvent(workoutEvent, "davispidgeon81@gmail.com", "America/New_York"),
    ).toEqual([]);

    expect(
      classifyCalendarEvent(dentistEvent, "Courtney.eagle.01@gmail.com", "America/New_York"),
    ).toEqual([]);

    expect(
      classifyCalendarEvent(brunchEvent, "Courtney.eagle.01@gmail.com", "America/New_York"),
    ).toEqual([
      {
        dateKey: "2026-12-06",
        meal: "breakfast",
        summary: "Sunday Brunch at Biscuit Love",
        calendarId: "Courtney.eagle.01@gmail.com",
      },
      {
        dateKey: "2026-12-06",
        meal: "lunch",
        summary: "Sunday Brunch at Biscuit Love",
        calendarId: "Courtney.eagle.01@gmail.com",
      },
    ]);
  });

  it("handles all-day travel events across inclusive span and ignores generic all-day notes", () => {
    const travel = {
      id: "t1",
      summary: "Travel to Nashville",
      start: { date: "2026-12-11" },
      end: { date: "2026-12-13" }, // exclusive -> covers Dec 11 and Dec 12
    };
    const allDayNonMeal = {
      id: "t2",
      summary: "Payday",
      start: { date: "2026-12-11" },
      end: { date: "2026-12-12" },
    };

    const res = classifyCalendarEvent(travel, "davispidgeon81@gmail.com", "America/New_York");
    expect(res).toHaveLength(6); // 2 days x 3 meals
    expect(res[0].dateKey).toBe("2026-12-11");
    expect(res[5].dateKey).toBe("2026-12-12");

    expect(
      classifyCalendarEvent(allDayNonMeal, "davispidgeon81@gmail.com", "America/New_York"),
    ).toEqual([]);
  });

  it("collects non-fatal warnings if one calendar returns 403", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("Courtney")) {
        return new Response("Forbidden", { status: 403 });
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              summary: "Date night dinner",
              start: { dateTime: "2026-12-05T19:00:00-05:00" },
              end: { dateTime: "2026-12-05T21:00:00-05:00" },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const { conflicts, warnings } = await fetchCalendarMealConflicts({
      calendarIds: ["davispidgeon81@gmail.com", "Courtney.eagle.01@gmail.com"],
      timeMinIso: "2026-12-04T00:00:00Z",
      timeMaxIso: "2026-12-11T23:59:59Z",
      accessToken: "mock-token",
      fetchImpl: mockFetch,
    });

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].summary).toBe("Date night dinner");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Courtney.eagle.01@gmail.com");
    expect(warnings[0]).toContain("not shared with your Service Account yet");
  });

  it("formats 404 Not Found JSON errors as plain-English sharing instructions", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            errors: [{ domain: "global", reason: "notFound", message: "Not Found" }],
            code: 404,
            message: "Not Found",
          },
        }),
        { status: 404 },
      );

    const { conflicts, warnings } = await fetchCalendarMealConflicts({
      calendarIds: ["Courtney.eagle.01@gmail.com"],
      timeMinIso: "2026-12-04T00:00:00Z",
      timeMaxIso: "2026-12-11T23:59:59Z",
      accessToken: "mock-token",
      fetchImpl: mockFetch,
    });

    expect(conflicts).toHaveLength(0);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Courtney.eagle.01@gmail.com");
    expect(warnings[0]).toContain("404");
    expect(warnings[0]).not.toContain("{");
  });
});
