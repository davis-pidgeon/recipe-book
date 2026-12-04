import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  clearGoogleTokenCache,
  createServiceAccountJwt,
  decryptServiceAccountJson,
  encryptServiceAccountJson,
  getGoogleAccessToken,
  getGoogleAuthStatus,
  parseServiceAccountJson,
  validateServiceAccountSigning,
} from "./auth";
import {
  encodeSheetRange,
  findTrainingWeekForDate,
  normalizeFuelTier,
  parseDailyNutritionTargets,
  parsePantryInventoryRows,
  parseRecipeIndexRows,
  parseTrainingDateSpan,
  parseTrainingPlanRows,
  parseWeeklyMealPlanRows,
} from "./sheets";

describe("google auth & service account parsing", () => {
  it("reports unconfigured when env is missing", () => {
    const status = getGoogleAuthStatus("");
    expect(status.configured).toBe(false);
    expect(status.clientEmail).toBeNull();
  });

  it("parses raw and base64-encoded service account JSON and signs RS256 JWT", () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const raw = JSON.stringify({
      client_email: "recipe-sync@test.iam.gserviceaccount.com",
      private_key: privateKey.replace(/\n/g, "\\n"),
    });
    const b64 = Buffer.from(raw, "utf8").toString("base64");

    const parsedRaw = parseServiceAccountJson(raw);
    const parsedB64 = parseServiceAccountJson(b64);
    expect(parsedRaw.creds?.client_email).toBe(
      "recipe-sync@test.iam.gserviceaccount.com",
    );
    expect(parsedB64.creds?.client_email).toBe(
      "recipe-sync@test.iam.gserviceaccount.com",
    );

    const jwt = createServiceAccountJwt(
      parsedRaw.creds!,
      ["https://www.googleapis.com/auth/spreadsheets"],
      1700000000,
    );
    expect(jwt.split(".")).toHaveLength(3);
  });

  it("exchanges JWT for access token and caches within TTL", async () => {
    clearGoogleTokenCache();
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const raw = JSON.stringify({
      client_email: "cache-test@test.iam.gserviceaccount.com",
      private_key: privateKey,
    });

    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ access_token: "tok-123", expires_in: 3600 }),
        { status: 200 },
      );
    };

    const t1 = await getGoogleAccessToken(["scope-a"], {
      rawJson: raw,
      fetchImpl: mockFetch,
      nowMs: 1_700_000_000_000,
    });
    const t2 = await getGoogleAccessToken(["scope-a"], {
      rawJson: raw,
      fetchImpl: mockFetch,
      nowMs: 1_700_000_050_000,
    });
    expect(t1).toBe("tok-123");
    expect(t2).toBe("tok-123");
    expect(calls).toBe(1);
  });

  it("encrypts/decrypts service account JSON and tolerates accidental outer or smart quotes", () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const raw = JSON.stringify({
      type: "service_account",
      client_email: "upload-test@test.iam.gserviceaccount.com",
      private_key: privateKey,
    });
    const wrappedSmart = `'${raw.replace(/"/g, "\u201c")}'`;
    const parsed = parseServiceAccountJson(wrappedSmart);
    expect(parsed.creds?.client_email).toBe(
      "upload-test@test.iam.gserviceaccount.com",
    );
    expect(() => validateServiceAccountSigning(parsed.creds!)).not.toThrow();

    const encrypted = encryptServiceAccountJson(raw, "test-secret-key");
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain("upload-test@test.iam.gserviceaccount.com");
    expect(decryptServiceAccountJson(encrypted, "test-secret-key")).toBe(raw);
    expect(decryptServiceAccountJson(encrypted, "wrong-secret")).toBeNull();
  });
});

describe("google sheets parsers & encoders", () => {
  it("encodes tab ranges cleanly", () => {
    expect(decodeURIComponent(encodeSheetRange("Meal Prep & Recipe Index", "A1:L"))).toBe(
      "'Meal Prep & Recipe Index'!A1:L",
    );
  });

  it("normalizes fuel tiers and parses Meal Prep & Recipe Index rows", () => {
    expect(normalizeFuelTier("Rest/Cut")).toBe("Rest/Cut");
    expect(normalizeFuelTier("Run/Strength")).toBe("Run/Strength");
    expect(normalizeFuelTier("Long Run")).toBe("Long-Run Carb");
    expect(normalizeFuelTier("Long-Run Carb")).toBe("Long-Run Carb");

    const parsed = parseRecipeIndexRows([
      [
        "Week / Date",
        "Meal Name",
        "Meal Type",
        "Prep Time",
        "Fuel Tier",
        "Serving Unit",
        "Est. Calories",
        "Est. Protein (g)",
        "Est. Carbs (g)",
        "Modular Carb? (Y/N)",
        "Status",
        "Notes",
      ],
      [
        "2026-12-04",
        "Turkey Taco Bowls",
        "Dinner",
        "20 min",
        "Run/Strength",
        "1 bowl",
        "580",
        "48",
        "52",
        "Y",
        "Active",
        "Rice optional",
      ],
      ["", "Quick Eggs", "Breakfast"],
      ["2026-12-04", "", "Lunch"], // skipped because Meal Name (col B) is blank
    ]);

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      rowNumber: 2,
      mealName: "Turkey Taco Bowls",
      mealType: "Dinner",
      prepTimeMinutes: 20,
      fuelTier: "Run/Strength",
      servingUnit: "1 bowl",
      estCalories: 580,
      estProteinG: 48,
      estCarbsG: 52,
      modularCarb: true,
      status: "Active",
      notes: "Rice optional",
    });
  });

  it("parses Pantry & Batch-Prep Inventory preserving blank qtyRemaining as null", () => {
    const pantry = parsePantryInventoryRows([
      [
        "Item Name",
        "Category",
        "Qty Remaining",
        "Unit",
        "Restock Threshold",
        "Est. Calories (per unit)",
        "Est. Protein (g)",
        "Est. Carbs (g)",
        "Last Updated",
        "Notes",
      ],
      ["Eggs", "Protein Staple", "4", "eggs", "6", "70", "6", "0", "2026-12-03", ""],
      ["Olive oil", "Pantry", "", "bottle", "", "", "", "", "", "Untracked"],
    ]);

    expect(pantry).toHaveLength(2);
    expect(pantry[0].qtyRemaining).toBe(4);
    expect(pantry[0].restockThreshold).toBe(6);
    expect(pantry[1].qtyRemaining).toBeNull();
    expect(pantry[1].restockThreshold).toBeNull();
  });

  it("parses Daily Nutrition Log Row 2 banner targets dynamically", () => {
    const parsed = parseDailyNutritionTargets([
      "Targets: 2,350-2,550 kcal | 185-200g protein | Rest/Cut baseline",
    ]);
    expect(parsed.fromSheet).toBe(true);
    expect(parsed.calorieTargetMin).toBe(2350);
    expect(parsed.calorieTargetMax).toBe(2550);
    expect(parsed.proteinTargetMin).toBe(185);
    expect(parsed.proteinTargetMax).toBe(200);

    const fallback = parseDailyNutritionTargets([]);
    expect(fallback.fromSheet).toBe(false);
    expect(fallback.calorieTargetMin).toBe(2300);
    expect(fallback.proteinTargetMin).toBe(180);
  });

  it("parses 21-Week Training Plan spans, long-run miles, and Saturday race weeks", () => {
    expect(parseTrainingDateSpan("Nov 30 – Dec 6")).toEqual({
      startDate: "2026-11-30",
      endDate: "2026-12-06",
    });
    expect(parseTrainingDateSpan("Jan 25 - Jan 31")).toEqual({
      startDate: "2027-01-25",
      endDate: "2027-01-31",
    });

    const weeks = parseTrainingPlanRows([
      ["Week", "Stage", "Dates (Mon–Sun)", "Tue", "Thu", "Sat", "Sun", "Planned Miles"],
      [
        "2",
        "Base",
        "Dec 7 – Dec 13",
        "4 mi easy",
        "5 mi tempo",
        "3 mi easy",
        "10 mi long run",
        "22",
      ],
      [
        "9",
        "Peak",
        "Jan 25 – Jan 31",
        "5 mi",
        "4 mi",
        "Half Marathon Race (13.1 mi)",
        "Rest / Walk",
        "28",
      ],
      ["TOTAL", "", "", "", "", "", "", "500"],
    ]);

    expect(weeks).toHaveLength(2);
    expect(weeks[0].sunLongRunMiles).toBe(10);
    expect(weeks[0].isSaturdayRace).toBe(false);
    expect(weeks[1].isSaturdayRace).toBe(true);

    expect(findTrainingWeekForDate(weeks, "2026-12-11")?.weekNumber).toBe(2);
    expect(findTrainingWeekForDate(weeks, "2027-01-30")?.weekNumber).toBe(9);
  });

  it("parses Weekly Meal Plan rows by YYYY-MM-DD", () => {
    const rows = parseWeeklyMealPlanRows([
      ["Week / Date", "Day", "Training Load", "Fuel Tier", "Breakfast", "Lunch", "Dinner", "Source / Status", "Calendar Event / Notes"],
      ["2026-12-04", "Fri", "Rest / Cross-Train", "Rest/Cut", "Eggs", "Burrito", "Sheet Pan Fajitas", "Home Cooked", ""],
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].dateKey).toBe("2026-12-04");
    expect(rows[0].dinner).toBe("Sheet Pan Fajitas");
  });
});
