"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PlanSummaryJson } from "@/lib/plan/autoPlanner";

export interface PlanWeekSyncView {
  status: string;
  draftedAt: string | null;
  approvedAt: string | null;
  syncedAt: string | null;
  lastError: string | null;
  summary: Partial<PlanSummaryJson> | null;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft Ready", cls: "bg-buttercream text-ink" },
  approved: { label: "Approved", cls: "bg-sky/30 text-ink" },
  synced: { label: "Synced to Sheet", cls: "bg-olive/25 text-ink" },
};

export default function PlanDraftBanner({
  weekStartKey,
  windowLabel,
  weekSync,
}: {
  weekStartKey: string;
  windowLabel: string;
  weekSync: PlanWeekSyncView | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"draft" | "sync" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const statusMeta = weekSync
    ? STATUS_BADGE[weekSync.status] ?? { label: weekSync.status, cls: "bg-buttercream text-ink" }
    : { label: "Not Drafted Yet", cls: "bg-buttercream/50 text-ink/80" };

  const summary = weekSync?.summary ?? null;

  async function handleDraft() {
    setBusy("draft");
    setFeedback(null);
    try {
      const res = await fetch("/api/plan/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartKey, replaceAutoDrafts: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        draftedSlotCount?: number;
        calendarSlotCount?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setFeedback(
          `Draft updated (${data.draftedSlotCount ?? 0} meal slots, ${data.calendarSlotCount ?? 0} calendar events).`,
        );
        router.refresh();
      } else {
        setFeedback(data.error || "Could not generate draft.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleApproveAndSync() {
    setBusy("sync");
    setFeedback(null);
    try {
      const res = await fetch("/api/plan/approve-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartKey }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        syncedDays?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setFeedback(`Approved & synced ${data.syncedDays ?? 0} days to Weekly Meal Plan!`);
        router.refresh();
      } else {
        setFeedback(data.error || "Could not sync to Google Sheet.");
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-label="Nutrition Coach Draft"
      data-testid="plan-draft-banner"
      className="mt-4 rounded-2xl border-2 border-buttercream bg-card p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusMeta.cls}`}>
            {statusMeta.label}
          </span>
          {summary?.plannerMode && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                summary.plannerMode === "gemini-flash"
                  ? "bg-sky/20 text-ink"
                  : "bg-buttercream text-ink"
              }`}
            >
              {summary.plannerMode === "gemini-flash"
                ? "AI Coach (Gemini Flash)"
                : "Deterministic Fallback"}
            </span>
          )}
          <span className="text-xs font-bold text-ink/70">
            Window: {summary?.windowLabel || windowLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDraft}
            className="min-h-[40px] rounded-full border-2 border-buttercream bg-cream px-4 py-1.5 text-xs font-bold text-ink disabled:opacity-50"
          >
            {busy === "draft"
              ? "Drafting…"
              : weekSync
                ? "Re-draft Week"
                : "Auto-Draft Week"}
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleApproveAndSync}
            className="min-h-[40px] rounded-full bg-canyon px-4 py-1.5 text-xs font-bold text-cream disabled:opacity-50"
          >
            {busy === "sync" ? "Syncing…" : "Approve & Sync to Google Sheet"}
          </button>

          <Link
            href="/settings"
            className="min-h-[40px] inline-flex items-center rounded-full px-2 text-xs font-bold text-ink/70 underline"
          >
            Planner settings
          </Link>
        </div>
      </div>

      {summary && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {summary.trainingWeekNumber != null && (
              <span className="rounded-full bg-buttercream/60 px-2.5 py-0.5 font-bold text-ink">
                Training Week {summary.trainingWeekNumber}
                {summary.trainingStage ? ` (${summary.trainingStage})` : ""}
              </span>
            )}
            {summary.raceOverride && (
              <span className="rounded-full bg-canyon/15 px-2.5 py-0.5 font-bold text-canyon">
                Race Week Override (Fri Carb Load)
              </span>
            )}
            {summary.longRunFuelingAdded && (
              <span className="rounded-full bg-olive/20 px-2.5 py-0.5 font-bold text-ink">
                Long-Run Fueling Added ({summary.sunLongRunMiles} mi)
              </span>
            )}
            {Array.isArray(summary.calendarConflicts) &&
              summary.calendarConflicts.length > 0 && (
                <span className="rounded-full bg-sky/20 px-2.5 py-0.5 font-bold text-ink">
                  {summary.calendarConflicts.length} Calendar eating-out event
                  {summary.calendarConflicts.length === 1 ? "" : "s"}
                </span>
              )}
            {typeof summary.pantryNettedCount === "number" &&
              summary.pantryNettedCount > 0 && (
                <span className="rounded-full bg-olive/15 px-2.5 py-0.5 font-bold text-ink">
                  {summary.pantryNettedCount} pantry item
                  {summary.pantryNettedCount === 1 ? "" : "s"} netted
                </span>
              )}
          </div>

          {summary.coachSummary && (
            <p className="text-xs leading-relaxed text-ink/80">
              {summary.coachSummary}
            </p>
          )}

          {Array.isArray(summary.courtneyTrendHighlights) &&
            summary.courtneyTrendHighlights.length > 0 && (
              <p className="text-xs text-ink/70">
                <span className="font-bold">Household trends:</span>{" "}
                {summary.courtneyTrendHighlights.join(" · ")}
              </p>
            )}

          {Array.isArray(summary.warnings) && summary.warnings.length > 0 && (
            <div className="space-y-1">
              {summary.warnings.slice(0, 3).map((w, idx) => (
                <p
                  key={idx}
                  className="rounded-xl bg-buttercream/40 px-3 py-1.5 text-xs text-ink/75"
                >
                  {w}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {(feedback || weekSync?.lastError) && (
        <p className="mt-2 rounded-xl bg-buttercream/60 px-3 py-1.5 text-xs font-bold text-ink">
          {feedback || weekSync?.lastError}
        </p>
      )}
    </section>
  );
}
