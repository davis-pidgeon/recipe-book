import { expect, test } from "vitest";
import { addWeeks, formatWeekRange, weekStartOf, parseWeekKey, weekKey } from "./week";

test("weekStartOf returns the Friday for a mid-week date", () => {
  // 2026-07-22 is a Wednesday → previous Friday 2026-07-17
  expect(weekKey(weekStartOf(new Date("2026-07-22T12:00:00Z")))).toBe("2026-07-17");
});

test("weekStartOf on a Friday returns that same Friday", () => {
  // 2026-07-17 is a Friday
  expect(weekKey(weekStartOf(new Date("2026-07-17T00:00:00Z")))).toBe("2026-07-17");
});

test("weekStartOf on a Thursday returns the prior Friday (end of week)", () => {
  // 2026-07-23 is Thursday → Friday 2026-07-17
  expect(weekKey(weekStartOf(new Date("2026-07-23T23:00:00Z")))).toBe("2026-07-17");
});

test("weekKey/parseWeekKey round-trip", () => {
  const m = parseWeekKey("2026-07-17");
  expect(weekKey(m)).toBe("2026-07-17");
});

test("parseWeekKey invalid falls back to this week's Friday", () => {
  const m = parseWeekKey("not-a-date");
  expect(m.getUTCDay()).toBe(5); // 5 = Friday
});

test("parseWeekKey rejects calendar-invalid dates (month 13)", () => {
  const invalid = parseWeekKey("2026-13-01");
  const fallback = weekStartOf(new Date());
  expect(weekKey(invalid)).toBe(weekKey(fallback));
});

test("parseWeekKey rejects calendar-invalid dates (day 0)", () => {
  const invalid = parseWeekKey("2026-07-00");
  const fallback = weekStartOf(new Date());
  expect(weekKey(invalid)).toBe(weekKey(fallback));
});

test("addWeeks moves by 7-day multiples", () => {
  expect(weekKey(addWeeks(parseWeekKey("2026-07-17"), 1))).toBe("2026-07-24");
  expect(weekKey(addWeeks(parseWeekKey("2026-07-17"), -1))).toBe("2026-07-10");
});

test("formatWeekRange same month (Fri–Thu)", () => {
  // 2026-07-17 Fri → 2026-07-23 Thu
  expect(formatWeekRange(parseWeekKey("2026-07-17"))).toBe("Jul 17 – 23");
});

test("formatWeekRange spanning months", () => {
  // 2026-07-31 Fri → 2026-08-06 Thu
  expect(formatWeekRange(parseWeekKey("2026-07-31"))).toBe("Jul 31 – Aug 6");
});
