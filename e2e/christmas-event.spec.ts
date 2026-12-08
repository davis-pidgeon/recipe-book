import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { addWeeks, parseWeekKey, weekKey, weekStartOf } from "@/lib/plan/week";

const prisma = new PrismaClient();

async function cleanupWeek(weekKeys: string[], recipeTitles: string[]) {
  if (weekKeys.length > 0) {
    const dates = weekKeys.map((k) => parseWeekKey(k));
    await prisma.groceryItem.deleteMany({ where: { weekStart: { in: dates } } });
    await prisma.groceryLineFlag.deleteMany({ where: { weekStart: { in: dates } } });
    await prisma.planSlot.deleteMany({ where: { weekStart: { in: dates } } });
    await prisma.planWeekSync.deleteMany({ where: { weekStart: { in: dates } } });
  }
  if (recipeTitles.length > 0) {
    await prisma.recipe.deleteMany({ where: { title: { in: recipeTitles } } });
  }
}

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.describe("PIDG-26: Christmas edition & reusable Event Effects toggle", () => {
  test("renders festive welcome, header lights, snowfall, CookSheet snow pause, grocery sparkles, and Settings toggle", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const suffix = Date.now();
    const recipeTitle = `Holiday Cocoa Oats ${suffix}`;
    const weeksAhead = 1400 + (suffix % 10000);
    const futureFriday = weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead));
    const futureWeekKey = weekKey(futureFriday);
    const weekDate = parseWeekKey(futureWeekKey);

    try {
      const recipe = await prisma.recipe.create({
        data: {
          title: recipeTitle,
          servings: 2,
          instructions: "Warm gently and stir in cocoa.",
          ingredients: {
            create: [
              {
                name: "Rolled oats",
                quantity: 1,
                unit: "cup",
                position: 0,
              },
            ],
          },
        },
      });

      await prisma.planSlot.create({
        data: {
          weekStart: weekDate,
          dayIndex: 0,
          slotKey: "dinner",
          label: "Dinner",
          sortOrder: 2,
          recipeId: recipe.id,
          scale: 1,
        },
      });

      // 1. Mobile viewport: /login welcome accent + snowfall, then sign in
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/login");
      await expect(page.getByTestId("welcome-holiday-badge")).toBeVisible();
      await expect(page.getByTestId("snow-overlay")).toBeVisible();
      await expect(page.getByTestId("snow-overlay")).toHaveAttribute("data-paused", "false");

      await page.getByRole("button", { name: /^go$/i }).click();
      await expect(page).toHaveURL(/\/recipes/, { timeout: 15000 });

      // Mobile header holly & string lights render without blowing up header height
      const mobileHeader = page.locator("header").first();
      await expect(mobileHeader.getByTestId("festive-holly")).toBeVisible();
      await expect(mobileHeader.getByTestId("festive-header-lights")).toBeVisible();
      const headerBox = await mobileHeader.boundingBox();
      expect(headerBox).not.toBeNull();
      expect(headerBox!.height).toBeLessThanOrEqual(68);

      // 2. Desktop viewport: Sidebar holly & string lights
      await page.setViewportSize({ width: 1280, height: 800 });
      const sidebar = page.locator("aside").first();
      await expect(sidebar.getByTestId("festive-holly")).toBeVisible();
      await expect(sidebar.getByTestId("festive-header-lights")).toBeVisible();

      // 3. Plan + CookSheet pauses snowfall while cooking
      await page.goto(`/plan?week=${futureWeekKey}`);
      await expect(page.getByTestId("snow-overlay")).toHaveAttribute("data-paused", "false");
      await page.getByRole("button", { name: new RegExp(recipeTitle) }).click();
      await expect(page.getByRole("dialog", { name: "Cooking view" })).toBeVisible();
      await expect(page.getByTestId("snow-overlay")).toHaveAttribute("data-paused", "true");
      await page.getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("dialog", { name: "Cooking view" })).not.toBeVisible();
      await expect(page.getByTestId("snow-overlay")).toHaveAttribute("data-paused", "false");

      // 4. Grocery check-off triggers brief non-blocking sparkle
      await page.goto(`/grocery?week=${futureWeekKey}`);
      const oatsCheckbox = page.getByRole("checkbox", { name: /rolled oats/i });
      await expect(oatsCheckbox).toBeVisible();
      await oatsCheckbox.check();
      await expect(oatsCheckbox).toBeChecked();
      await expect(page.getByTestId("festive-sparkle").first()).toBeVisible();

      // 5. Settings -> Events toggle disables/enables effects live and persists
      await page.goto("/settings");
      await expect(page.getByTestId("active-event-badge")).toContainText("Christmas Edition");
      const eventSwitch = page.getByRole("switch", { name: "Event Effects" });
      await expect(eventSwitch).toHaveAttribute("aria-checked", "true");

      await eventSwitch.click();
      await expect(eventSwitch).toHaveAttribute("aria-checked", "false");
      await expect(page.getByTestId("snow-overlay")).toHaveCount(0);
      await expect(page.getByTestId("festive-header-lights")).toHaveCount(0);
      await expect(page.getByTestId("festive-holly")).toHaveCount(0);

      await page.reload();
      await expect(page.getByRole("switch", { name: "Event Effects" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      await expect(page.getByTestId("snow-overlay")).toHaveCount(0);

      // Re-enable Event Effects and verify instant restore
      await page.getByRole("switch", { name: "Event Effects" }).click();
      await expect(page.getByRole("switch", { name: "Event Effects" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(page.getByTestId("snow-overlay")).toBeVisible();
      await expect(sidebar.getByTestId("festive-header-lights")).toBeVisible();

      expect(consoleErrors).toEqual([]);
    } finally {
      await cleanupWeek([futureWeekKey], [recipeTitle]);
    }
  });
});
