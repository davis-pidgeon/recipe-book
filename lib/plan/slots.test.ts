import { expect, test } from "vitest";
import { defaultSlotsForDay, isWeekend } from "./slots";

test("weekend detection — Fri/Sat/Sun are weekend", () => {
  expect([0, 1, 2].map(isWeekend)).toEqual([true, true, true]);   // Fri, Sat, Sun
  expect([3, 4, 5, 6].map(isWeekend)).toEqual([false, false, false, false]); // Mon–Thu
});

test("work day (Mon, index 3) has 4 slots incl. two lunches", () => {
  const keys = defaultSlotsForDay(3).map((s) => s.slotKey);
  expect(keys).toEqual(["breakfast", "lunch-courtney", "lunch-davis", "dinner"]);
});

test("weekend day (Sat, index 1) has 3 slots", () => {
  const keys = defaultSlotsForDay(1).map((s) => s.slotKey);
  expect(keys).toEqual(["breakfast", "lunch", "dinner"]);
});
