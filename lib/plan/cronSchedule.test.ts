import { describe, expect, it } from "vitest";
import { evaluateAutoDraftDue } from "./cronSchedule";

describe("dynamic auto-draft cron schedule matcher", () => {
  const baseConfig = {
    autoDraftEnabled: true,
    autoDraftDayOfWeek: 4, // Thursday
    autoDraftHour: 19, // 7:00 PM ET
    autoDraftMinute: 0,
    timezone: "America/New_York",
    lastAutoDraftWindowKey: null,
  };

  it("does not run before scheduled hour on Thursday", () => {
    // Thu Dec 3, 2026 18:45 EST = 23:45 UTC
    const before = new Date("2026-12-03T23:45:00Z");
    const res = evaluateAutoDraftDue(baseConfig, before);
    expect(res.due).toBe(false);
    expect(res.targetWeekKey).toBe("2026-12-04");
  });

  it("triggers at or after Thursday 7:00 PM ET and stays idempotent once run", () => {
    // Thu Dec 3, 2026 19:05 EST = Dec 4 00:05 UTC
    const onTime = new Date("2026-12-04T00:05:00Z");
    const res1 = evaluateAutoDraftDue(baseConfig, onTime);
    expect(res1.due).toBe(true);
    expect(res1.targetWeekKey).toBe("2026-12-04");

    const resAfter = evaluateAutoDraftDue(
      { ...baseConfig, lastAutoDraftWindowKey: "2026-12-04" },
      new Date("2026-12-04T01:05:00Z"),
    );
    expect(resAfter.due).toBe(false);
  });

  it("skips when autoDraftEnabled is false or outside 24h window", () => {
    const wed = new Date("2026-12-02T23:00:00Z");
    expect(evaluateAutoDraftDue(baseConfig, wed).due).toBe(false);
    expect(
      evaluateAutoDraftDue(
        { ...baseConfig, autoDraftEnabled: false },
        new Date("2026-12-04T00:05:00Z"),
      ).due,
    ).toBe(false);
  });
});
