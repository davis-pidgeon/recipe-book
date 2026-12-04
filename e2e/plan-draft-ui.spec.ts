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

test.describe("PIDG-20: collapsible draft banner & post-draft meal glow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /^go$/i }).click();
    await expect(page).toHaveURL(/\/recipes/, { timeout: 15000 });
  });

  test("banner defaults collapsed on drafted week, persists toggle, and plays first-view glow once", async ({
    page,
  }) => {
    const suffix = Date.now();
    const recipeTitle = `Glow Pasta ${suffix}`;
    const weeksAhead = 910 + (suffix % 10000);
    const futureFriday = weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead));
    const futureWeekKey = weekKey(futureFriday);
    const weekDate = parseWeekKey(futureWeekKey);

    try {
      const recipe = await prisma.recipe.create({
        data: {
          title: recipeTitle,
          servings: 2,
          instructions: "Boil and toss.",
        },
      });

      const draftedAt = new Date();
      await prisma.planSlot.createMany({
        data: [
          {
            weekStart: weekDate,
            dayIndex: 0,
            slotKey: "dinner",
            label: "Dinner",
            sortOrder: 2,
            recipeId: recipe.id,
            scale: 1,
            sourceStatus: "Home Cooked",
          },
          {
            weekStart: weekDate,
            dayIndex: 1,
            slotKey: "dinner",
            label: "Dinner",
            sortOrder: 2,
            note: "Dinner Out @ Taco Spot",
            scale: 1,
            sourceStatus: "Eating Out / Calendar",
          },
          {
            weekStart: weekDate,
            dayIndex: 2,
            slotKey: "dinner",
            label: "Dinner",
            sortOrder: 2,
            note: "Manual Keep",
            scale: 1,
            sourceStatus: null,
          },
        ],
      });

      await prisma.planWeekSync.create({
        data: {
          weekStart: weekDate,
          status: "draft",
          draftedAt,
          summaryJson: {
            plannerMode: "gemini-flash",
            trainingWeekNumber: 14,
            trainingStage: "Peak",
            windowLabel: "Fri Dinner -> next Fri Lunch",
            coachSummary: "Balanced week with Saturday night out.",
            warnings: [],
          },
        },
      });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/plan?week=${futureWeekKey}`);

      const banner = page.getByTestId("plan-draft-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toHaveAttribute("data-collapsed", "true");
      await expect(banner.getByText("Draft Ready")).toBeVisible();
      await expect(banner.getByTestId("draft-banner-quick-meta")).toContainText("Wk 14 · 2 drafted");
      await expect(banner.getByRole("button", { name: "Approve & Sync" })).toBeVisible();
      await expect(banner.getByRole("button", { name: "Re-draft Week" })).toBeHidden();

      const bannerBox = await banner.boundingBox();
      expect(bannerBox).not.toBeNull();
      expect(bannerBox!.height).toBeLessThan(130);

      // Friday dinner appears above the fold on 390x844 phone
      const grid = page.locator(`[data-week="${futureWeekKey}"]`);
      const friDinner = grid.locator('[data-day="0"]').getByRole("button", { name: new RegExp(recipeTitle) });
      await expect(friDinner).toBeVisible();
      const friBox = await friDinner.boundingBox();
      expect(friBox).not.toBeNull();
      expect(friBox!.y + friBox!.height).toBeLessThan(844);

      // First visit: newly drafted slots glow; manual slot stays calm
      await expect(friDinner).toHaveAttribute("data-draft-slot", "true");
      await expect(friDinner).toHaveAttribute("data-draft-glow", "true");
      await expect(friDinner.getByTestId("draft-slot-badge")).toHaveText("✨ Draft");

      const satCalSlot = grid.locator('[data-day="1"]').getByRole("button", { name: /Dinner Out @ Taco Spot/i });
      await expect(satCalSlot).toHaveAttribute("data-draft-slot", "true");
      await expect(satCalSlot).toHaveAttribute("data-draft-glow", "true");
      await expect(satCalSlot.getByTestId("draft-slot-badge")).toHaveText("✨ Cal");

      const sunManualSlot = grid.locator('[data-day="2"]').getByRole("button", { name: /Manual Keep/i });
      await expect(sunManualSlot).not.toHaveAttribute("data-draft-slot", "true");
      await expect(sunManualSlot.getByTestId("draft-slot-badge")).toHaveCount(0);

      // Expand banner and verify persistence across reload
      const toggle = banner.getByTestId("draft-banner-toggle");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(banner).toHaveAttribute("data-collapsed", "false");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(banner.getByRole("button", { name: "Re-draft Week" })).toBeVisible();

      await page.reload();
      await expect(banner).toHaveAttribute("data-collapsed", "false");

      // Second visit: glow does NOT replay, calm indicator remains
      await expect(grid.locator('[data-draft-glow="true"]')).toHaveCount(0);
      await expect(friDinner).toHaveAttribute("data-draft-slot", "true");
      await expect(friDinner).toHaveAttribute("data-draft-glow", "false");
      await expect(friDinner.getByTestId("draft-slot-badge")).toHaveText("✨ Draft");

      // Collapse again and verify persistence
      await banner.getByTestId("draft-banner-toggle").click();
      await expect(banner).toHaveAttribute("data-collapsed", "true");
      await page.reload();
      await expect(banner).toHaveAttribute("data-collapsed", "true");

      // Manually editing a drafted slot clears its draft badge
      await friDinner.click();
      const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
      await expect(cookDialog).toBeVisible();
      await cookDialog.getByRole("button", { name: "Edit" }).click();
      const editDialog = page.getByRole("dialog", { name: /^Choose /i });
      await editDialog.getByRole("button", { name: /just a note instead/i }).click();
      await editDialog.getByLabel("Note").fill("Manual Swap");
      await editDialog.getByRole("button", { name: "Save" }).click();
      await expect(editDialog).not.toBeVisible();

      const swappedSlot = grid.locator('[data-day="0"]').getByRole("button", { name: /Manual Swap/i });
      await expect(swappedSlot).toBeVisible();
      await expect(swappedSlot).not.toHaveAttribute("data-draft-slot", "true");
      await expect(swappedSlot.getByTestId("draft-slot-badge")).toHaveCount(0);

      // Error state forces banner expanded even if localStorage preferred collapsed
      await prisma.planWeekSync.update({
        where: { weekStart: weekDate },
        data: { lastError: "Calendar permission error" },
      });
      await page.reload();
      await expect(banner).toHaveAttribute("data-collapsed", "false");
      await expect(banner.getByText("Calendar permission error")).toBeVisible();
    } finally {
      await cleanupWeek([futureWeekKey], [recipeTitle]);
    }
  });

  test("desktop layout defaults expanded when undrafted, collapsed when drafted, and clears badges once synced", async ({
    page,
  }) => {
    const suffix = Date.now() + 17;
    const recipeTitle = `Desktop Glow Soup ${suffix}`;
    const weeksAhead = 940 + (suffix % 10000);
    const futureFriday = weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead));
    const futureWeekKey = weekKey(futureFriday);
    const weekDate = parseWeekKey(futureWeekKey);

    try {
      await page.setViewportSize({ width: 1280, height: 800 });

      // 1) Undrafted week defaults expanded even if localStorage previously had collapsed=true
      await page.goto(`/plan?week=${futureWeekKey}`);
      await page.evaluate(() => {
        window.localStorage.setItem("recipe-book:draft-banner-collapsed", "true");
      });
      await page.reload();

      const banner = page.getByTestId("plan-draft-banner");
      await expect(banner).toHaveAttribute("data-collapsed", "false");
      await expect(banner.getByText("Not Drafted Yet")).toBeVisible();
      await expect(banner.getByRole("button", { name: "Auto-Draft Week" })).toBeVisible();

      // 2) Seed a drafted week and clear localStorage preference -> defaults collapsed on desktop with inline window label
      const recipe = await prisma.recipe.create({
        data: {
          title: recipeTitle,
          servings: 4,
          instructions: "Simmer for 20 minutes.",
        },
      });
      const draftedAt = new Date();
      await prisma.planSlot.create({
        data: {
          weekStart: weekDate,
          dayIndex: 0,
          slotKey: "dinner",
          label: "Dinner",
          sortOrder: 2,
          recipeId: recipe.id,
          scale: 1,
          sourceStatus: "Home Cooked",
        },
      });
      await prisma.planWeekSync.create({
        data: {
          weekStart: weekDate,
          status: "draft",
          draftedAt,
          summaryJson: {
            plannerMode: "gemini-flash",
            trainingWeekNumber: 15,
            windowLabel: "Fri Dinner -> next Fri Lunch",
            coachSummary: "High-carb Friday dinner before weekend long run.",
            warnings: [],
          },
        },
      });

      await page.evaluate(() => {
        window.localStorage.removeItem("recipe-book:draft-banner-collapsed");
      });
      await page.reload();

      await expect(banner).toHaveAttribute("data-collapsed", "true");
      await expect(banner.getByText(/Window: Fri Dinner -> next Fri Lunch/)).toBeVisible();
      await expect(banner.getByRole("button", { name: "Approve & Sync" })).toBeVisible();

      const grid = page.locator(`[data-week="${futureWeekKey}"]`);
      const friDinner = grid.locator('[data-day="0"]').getByRole("button", { name: new RegExp(recipeTitle) });
      await expect(friDinner).toHaveAttribute("data-draft-slot", "true");
      await expect(friDinner).toHaveAttribute("data-draft-glow", "true");
      await expect(friDinner.getByTestId("draft-slot-badge")).toHaveText("✨ Draft");

      // 3) Once synced to Google Sheets, the calm draft indicator clears automatically
      await prisma.planWeekSync.update({
        where: { weekStart: weekDate },
        data: { status: "synced", syncedAt: new Date() },
      });
      await page.reload();

      await expect(banner).toHaveAttribute("data-collapsed", "true");
      await expect(banner.getByText("Synced to Sheet")).toBeVisible();
      await expect(banner.getByRole("button", { name: "Approve & Sync" })).toHaveCount(0);
      await expect(friDinner).not.toHaveAttribute("data-draft-slot", "true");
      await expect(friDinner.getByTestId("draft-slot-badge")).toHaveCount(0);
    } finally {
      await cleanupWeek([futureWeekKey], [recipeTitle]);
    }
  });
});
