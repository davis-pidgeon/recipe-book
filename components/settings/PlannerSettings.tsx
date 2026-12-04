"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

interface PlannerConfigData {
  autoDraftEnabled: boolean;
  autoDraftDayOfWeek: number;
  autoDraftHour: number;
  autoDraftMinute: number;
  timezone: string;
  windowStartDay: number;
  windowStartMeal: string;
  windowEndDay: number;
  windowEndMeal: string;
  sheetId: string;
  calendarIds: string[];
  lastAutoDraftWindowKey: string | null;
  lastAutoDraftAt: string | null;
}

interface GoogleStatusData {
  configured: boolean;
  clientEmail: string | null;
  error?: string;
}

const WEEKDAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const MEALS = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
];

function formatTimeValue(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export default function PlannerSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [config, setConfig] = useState<PlannerConfigData | null>(null);
  const [calendarText, setCalendarText] = useState("");
  const [googleStatus, setGoogleStatus] = useState<GoogleStatusData | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [draftWeekLink, setDraftWeekLink] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const res = await fetch("/api/settings/planner").catch(() => null);
      if (res && res.ok && active) {
        const data = (await res.json()) as {
          config: PlannerConfigData;
          googleStatus: GoogleStatusData;
          geminiConfigured: boolean;
        };
        setConfig(data.config);
        setCalendarText(data.config.calendarIds.join(", "));
        setGoogleStatus(data.googleStatus);
        setGeminiConfigured(data.geminiConfigured);
      }
      if (active) setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/settings/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...config,
          calendarIds: calendarText,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: PlannerConfigData;
        error?: string;
      };
      if (res.ok && data.ok && data.config) {
        setConfig(data.config);
        setCalendarText(data.config.calendarIds.join(", "));
        setStatusMessage("Planner schedule, window, and Google settings saved.");
      } else {
        setStatusMessage(data.error || "Failed to save planner settings.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function runAction(
    key: "export" | "import" | "draft",
    endpoint: string,
    onSuccess: (data: Record<string, unknown>) => string,
  ) {
    setBusyAction(key);
    setStatusMessage(null);
    setDraftWeekLink(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok && data.ok) {
        setStatusMessage(onSuccess(data));
      } else {
        setStatusMessage(
          typeof data.error === "string" ? data.error : "Action failed.",
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <section aria-label="Meal Planner & Google Sync" className="mt-8 max-w-lg">
        <h2 className="text-2xl text-canyon">Meal Planner &amp; Google Sync</h2>
        <p className="mt-2 text-sm text-ink/70">Loading planner settings…</p>
      </section>
    );
  }

  if (!config) return null;

  return (
    <section aria-label="Meal Planner & Google Sync" className="mt-8 max-w-lg space-y-4">
      <div>
        <h2 className="text-2xl text-canyon">Meal Planner &amp; Google Sync</h2>
        <p className="mt-1 text-sm text-ink/70">
          Configure weekly auto-drafting, your shopping window, and sync with your Marathon Nutrition Sheet &amp; Google Calendars.
        </p>
      </div>

      <div className="rounded-2xl border-2 border-buttercream bg-card p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">Google Service Account</span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-bold ${
              googleStatus?.configured
                ? "bg-olive/20 text-ink"
                : "bg-buttercream text-ink/80"
            }`}
          >
            {googleStatus?.configured ? "Connected" : "Needs Setup"}
          </span>
        </div>
        {googleStatus?.clientEmail ? (
          <p className="mt-1 break-all text-ink/80">
            Service email: <code>{googleStatus.clientEmail}</code>
          </p>
        ) : (
          <p className="mt-1 text-ink/70">
            Add <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> in Vercel env vars, then share your Sheet (Editor) and Calendars (Read-only).
          </p>
        )}
        <div className="mt-2 border-t border-buttercream/60 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ink">Meal Selector Mode</span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-bold ${
                geminiConfigured
                  ? "bg-sky/20 text-ink"
                  : "bg-buttercream text-ink/80"
              }`}
            >
              {geminiConfigured ? "AI Coach (Gemini Flash)" : "Needs GEMINI_API_KEY"}
            </span>
          </div>
          {!geminiConfigured && (
            <p className="mt-1 text-ink/70">
              Add <code>GEMINI_API_KEY</code> in Vercel env vars (Preview &amp; Production) so Gemini AI builds every weekly meal plan.
            </p>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border-2 border-buttercream bg-card p-4 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span className="font-bold text-ink">Enable scheduled weekly auto-draft</span>
          <input
            type="checkbox"
            checked={config.autoDraftEnabled}
            onChange={(e) =>
              setConfig({ ...config, autoDraftEnabled: e.target.checked })
            }
            className="h-5 w-5 accent-canyon"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="auto-draft-day" className="block text-xs font-bold text-ink/70">
              Auto-draft day
            </label>
            <select
              id="auto-draft-day"
              value={config.autoDraftDayOfWeek}
              onChange={(e) =>
                setConfig({ ...config, autoDraftDayOfWeek: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
            >
              {WEEKDAYS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="auto-draft-time" className="block text-xs font-bold text-ink/70">
              Auto-draft time ({config.timezone})
            </label>
            <input
              id="auto-draft-time"
              type="time"
              value={formatTimeValue(config.autoDraftHour, config.autoDraftMinute)}
              onChange={(e) => {
                const [hh, mm] = e.target.value.split(":").map(Number);
                if (Number.isFinite(hh) && Number.isFinite(mm)) {
                  setConfig({ ...config, autoDraftHour: hh, autoDraftMinute: mm });
                }
              }}
              className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
            />
          </div>
        </div>

        <div className="border-t border-buttercream/60 pt-3">
          <p className="text-xs font-bold uppercase text-ink/60">
            Shopping &amp; Planning Window
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="window-start-day" className="block text-xs font-bold text-ink/70">
                Window start day
              </label>
              <select
                id="window-start-day"
                value={config.windowStartDay}
                onChange={(e) =>
                  setConfig({ ...config, windowStartDay: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="window-start-meal" className="block text-xs font-bold text-ink/70">
                Window start meal
              </label>
              <select
                id="window-start-meal"
                value={config.windowStartMeal}
                onChange={(e) =>
                  setConfig({ ...config, windowStartMeal: e.target.value })
                }
                className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
              >
                {MEALS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="window-end-day" className="block text-xs font-bold text-ink/70">
                Window end day
              </label>
              <select
                id="window-end-day"
                value={config.windowEndDay}
                onChange={(e) =>
                  setConfig({ ...config, windowEndDay: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="window-end-meal" className="block text-xs font-bold text-ink/70">
                Window end meal
              </label>
              <select
                id="window-end-meal"
                value={config.windowEndMeal}
                onChange={(e) =>
                  setConfig({ ...config, windowEndMeal: e.target.value })
                }
                className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
              >
                {MEALS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-buttercream/60 pt-3">
          <div>
            <label htmlFor="google-sheet-id" className="block text-xs font-bold text-ink/70">
              Google Sheet ID
            </label>
            <input
              id="google-sheet-id"
              type="text"
              value={config.sheetId}
              onChange={(e) => setConfig({ ...config, sheetId: e.target.value })}
              className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="google-calendar-ids" className="block text-xs font-bold text-ink/70">
              Google Calendar IDs (comma-separated)
            </label>
            <input
              id="google-calendar-ids"
              type="text"
              value={calendarText}
              onChange={(e) => setCalendarText(e.target.value)}
              className="mt-1 w-full rounded-xl border-2 border-buttercream bg-cream px-3 py-2 text-base text-ink"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] w-full rounded-full bg-canyon px-4 py-2 font-bold text-cream disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save Planner Settings"}
        </button>
      </form>

      <div className="space-y-2 rounded-2xl border-2 border-buttercream bg-card p-4 text-sm">
        <p className="font-bold text-ink">Sync &amp; Run Actions</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              runAction("export", "/api/sync/recipes/export", (d) =>
                `Exported ${d.exportedTotal} recipes to Sheet (${d.updatedRows} updated, ${d.appendedRows} added).`,
              )
            }
            className="min-h-[44px] rounded-full border-2 border-buttercream bg-cream px-4 py-2 text-xs font-bold text-ink disabled:opacity-50"
          >
            {busyAction === "export" ? "Syncing…" : "Sync Recipes → Sheet"}
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              runAction("import", "/api/sync/recipes/import", (d) =>
                `Pulled Nutrition Coach data from Sheet: ${d.updatedRecipes} recipes updated.`,
              )
            }
            className="min-h-[44px] rounded-full border-2 border-buttercream bg-cream px-4 py-2 text-xs font-bold text-ink disabled:opacity-50"
          >
            {busyAction === "import" ? "Pulling…" : "Pull Nutrition ← Sheet"}
          </button>
        </div>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() =>
            runAction("draft", "/api/plan/draft", (d) => {
              const wk = typeof d.weekStartKey === "string" ? d.weekStartKey : "";
              if (wk) setDraftWeekLink(`/plan?week=${wk}`);
              const summary = d.summary as { plannerMode?: string } | undefined;
              const modeLabel =
                summary?.plannerMode === "gemini-flash"
                  ? "AI Coach (Gemini Flash)"
                  : "Deterministic Fallback (add GEMINI_API_KEY in Vercel for AI)";
              return `Drafted ${d.draftedSlotCount} meal slots (${d.calendarSlotCount} calendar eating-out slots) for week ${wk} using ${modeLabel}!`;
            })
          }
          className="min-h-[44px] w-full rounded-full bg-olive px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          {busyAction === "draft" ? "Drafting week…" : "Draft Next Week Now"}
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-xl bg-buttercream/60 px-3 py-2 text-xs font-bold text-ink">
          <p>{statusMessage}</p>
          {draftWeekLink && (
            <Link href={draftWeekLink} className="mt-1 inline-block text-canyon underline">
              Review drafted plan →
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
