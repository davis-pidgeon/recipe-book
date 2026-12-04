import prisma from "@/lib/db";
import { getWeekPlan } from "@/lib/plan/queries";
import { parseWeekKey, weekStartOf, weekKey } from "@/lib/plan/week";
import { computeEmptyCoords } from "@/lib/plan/slots";
import { resolvePlanningWindow } from "@/lib/plan/window";
import { getPlannerWindowConfig } from "@/lib/grocery/queries";
import { listRecipes, listTags } from "@/lib/recipes/queries";
import type { PlanSummaryJson } from "@/lib/plan/autoPlanner";
import WeekNav from "@/components/plan/WeekNav";
import PlanGrid from "@/components/plan/PlanGrid";
import SurpriseButton from "@/components/plan/SurpriseButton";
import PlanDraftBanner, { type PlanWeekSyncView } from "@/components/plan/PlanDraftBanner";

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const sp = await searchParams;
  const weekStartKey = sp.week ?? weekKey(weekStartOf(new Date()));
  const weekStartDate = parseWeekKey(weekStartKey);

  const [{ slots }, windowConfig, weekSyncRow, recipeRows, tags] = await Promise.all([
    getWeekPlan(weekStartKey),
    getPlannerWindowConfig(),
    prisma.planWeekSync.findUnique({ where: { weekStart: weekStartDate } }),
    listRecipes({}),
    listTags(),
  ]);

  const resolvedWindow = resolvePlanningWindow(weekStartKey, windowConfig);
  const weekSync: PlanWeekSyncView | null = weekSyncRow
    ? {
        status: weekSyncRow.status,
        draftedAt: weekSyncRow.draftedAt?.toISOString() ?? null,
        approvedAt: weekSyncRow.approvedAt?.toISOString() ?? null,
        syncedAt: weekSyncRow.syncedAt?.toISOString() ?? null,
        lastError: weekSyncRow.lastError,
        summary: (weekSyncRow.summaryJson ?? null) as Partial<PlanSummaryJson> | null,
      }
    : null;

  const data = slots.map((s) => ({
    dayIndex: s.dayIndex,
    slotKey: s.slotKey,
    label: s.label,
    sortOrder: s.sortOrder,
    note: s.note,
    recipe: s.recipe ? { id: s.recipe.id, title: s.recipe.title } : null,
    scale: s.recipe ? s.scale : 1,
    sourceStatus: s.sourceStatus ?? null,
    updatedAt: s.updatedAt.toISOString(),
  }));
  const draftedSlotCount = slots.filter((s) => s.sourceStatus != null).length;
  const recipes = recipeRows.map((r) => ({
    id: r.id,
    title: r.title,
    tags: r.tags.map((t) => ({ id: t.id, name: t.name, group: t.group })),
  }));
  const emptyCoords = computeEmptyCoords(data);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl text-canyon">This week</h1>
        <div className="flex flex-wrap items-center justify-end gap-4">
          <WeekNav weekStartKey={weekStartKey} />
          <SurpriseButton
            weekStartKey={weekStartKey}
            emptyCoords={emptyCoords}
            tags={tags.map((t) => ({ id: t.id, name: t.name, group: t.group }))}
          />
        </div>
      </div>

      <PlanDraftBanner
        weekStartKey={weekStartKey}
        windowLabel={resolvedWindow.label}
        weekSync={weekSync}
        draftedSlotCount={draftedSlotCount}
      />

      {slots.length === 0 && (
        <p className="mt-4 text-ink/70">
          Nothing planned yet — tap a slot to add a meal, or hit surprise me.
        </p>
      )}
      <div className="mt-6 overflow-x-auto">
        <PlanGrid
          weekStartKey={weekStartKey}
          slots={data}
          recipes={recipes}
          weekSyncStatus={weekSync?.status ?? null}
          weekDraftedAt={weekSync?.draftedAt ?? null}
        />
      </div>
    </div>
  );
}
