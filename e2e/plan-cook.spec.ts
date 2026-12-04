import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { addWeeks, parseWeekKey, weekKey, weekStartOf } from "@/lib/plan/week";

const prisma = new PrismaClient();

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /^go$/i }).click();
  await expect(page).toHaveURL(/\/recipes/);
});

test("tapping a planned recipe opens a read-only cook view; Edit opens the picker", async ({
  page,
}) => {
  const suffix = Date.now();
  const title = `Cook view test ${suffix}`;
  const instructions = "Simmer the broth for twenty minutes, then serve hot.";
  const weeksAhead = 1200 + (suffix % 150);
  const futureWeekKey = weekKey(weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead)));

  try {
    await page.goto("/recipes/new");
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Servings").fill("2");
    await page.getByLabel("Paste ingredients").fill("1 cup rice");
    await page.getByRole("button", { name: /split into rows/i }).click();
    await page.getByLabel("Instructions").fill(instructions);
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    // Add it to a plan slot at 2x scale in an isolated future week.
    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);
    const dinnerSlot = grid.getByText("Dinner", { exact: true }).first();
    await dinnerSlot.click();
    const pickerDialog = page.getByRole("dialog");
    await expect(pickerDialog).toBeVisible();

    // The picker defaults to biasing toward the day's meal tag (e.g. "Weekend
    // dinner"), which can hide a brand-new, untagged recipe if other recipes
    // in this dev DB already carry that tag. Turn the bias off so the search
    // below is over the full recipe list, independent of tag data.
    const biasButton = pickerDialog.getByRole("button", { name: /^Showing: /i });
    if (await biasButton.count()) {
      await biasButton.click();
    }

    await pickerDialog.getByLabel("Search recipes").fill(title);
    await pickerDialog.getByRole("button", { name: "2x", exact: true }).click();
    await pickerDialog.getByRole("button", { name: title }).click();
    await expect(pickerDialog).not.toBeVisible();

    const slotButton = grid.getByRole("button", { name: new RegExp(title) });
    await expect(slotButton).toBeVisible();

    // Tapping the now-filled slot opens the read-only cook view, not the picker.
    await slotButton.click();
    const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
    await expect(cookDialog).toBeVisible();
    await expect(cookDialog.getByText(instructions)).toBeVisible();
    // "1 cup rice" scaled 2x -> "2 cup rice".
    await expect(cookDialog.getByText("2 cup rice")).toBeVisible();

    // Edit button in the cook view header swaps to the editor (picker) dialog.
    await cookDialog.getByRole("button", { name: "Edit" }).click();
    await expect(cookDialog).not.toBeVisible();
    const editDialog = page.getByRole("dialog", { name: /^Choose /i });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole("button", { name: "Close" }).click();
    await expect(editDialog).not.toBeVisible();

    // Reopen the cook view and confirm Escape closes it.
    await slotButton.click();
    await expect(cookDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cookDialog).not.toBeVisible();

    // Clean up so repeated runs don't leave stale data for other slots/tests.
    await slotButton.click();
    await expect(cookDialog).toBeVisible();
    await cookDialog.getByRole("button", { name: "Edit" }).click();
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole("button", { name: /just a note instead/i }).click();
    await editDialog.getByRole("button", { name: "Clear" }).click();
    await expect(editDialog).not.toBeVisible();
    await expect(grid.getByText(title)).not.toBeVisible();
  } finally {
    const weekDate = parseWeekKey(futureWeekKey);
    await prisma.groceryItem.deleteMany({ where: { weekStart: weekDate } });
    await prisma.groceryLineFlag.deleteMany({ where: { weekStart: weekDate } });
    await prisma.planSlot.deleteMany({ where: { weekStart: weekDate } });
    await prisma.planWeekSync.deleteMany({ where: { weekStart: weekDate } });
    await prisma.recipe.deleteMany({ where: { title } });
  }
});
