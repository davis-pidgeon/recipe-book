# PIDG-10: Integrate with Marathon & Nutrition Coach to Plan Meals — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-10/integrate-with-marathon-and-nutrients-coach-to-plan-meals
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requester & Approver:** `@davispidgeon81`
- **Target Train:** `Recipe Book → Next Release`

---

## 1. Goal (Plain English)
Connect **Recipe Book** to Davis's **`Nashville_Marathon_2027_Training_Tracker`** Google Sheet and **Davis + Courtney's Google Calendars** so the household meal plan, training fuel tiers, pantry inventory, and grocery list stay seamlessly in sync with the Gemini mobile **Marathon Coach** & **Nutrition Coach** skills.

Specifically:
1. **Recipe Index Handshake (No Macro Guessing):** Export Recipe Book's recipes to the Google Sheet's `Meal Prep & Recipe Index` tab so the Gemini Nutrition Coach skill can assign calories, protein, carbs, prep time, serving unit, fuel tier, and modular-carb flags — then sync those verified nutrition attributes back into Recipe Book.
2. **Configurable Auto-Planner + Dynamic Web Push:** Automatically draft the upcoming week's meal plan (default **Fri Dinner → next Fri Lunch**, with both the **planning window** and the **auto-draft day of week & time** configurable in `/settings`), then fire an exciting Web Push notification as soon as the draft lands (*"Your week has been planned! Check & approve your meals to sync to Google Sheets."*).
3. **Training-Load + Calendar + Pantry Intelligence (Hybrid Option 1: Deterministic Guardrails + 1 Compact Gemini Flash Call):**
   - **Deterministic Prep:** Reads the `21-Week Training Plan`, `Daily Nutrition Log` targets banner, `Pantry & Batch-Prep Inventory`, and both Google Calendars (`davispidgeon81@gmail.com`, `Courtney.eagle.01@gmail.com` in `America/New_York`) to detect eating-out nights, assign `Rest/Cut`, `Run/Strength`, and `Long-Run Carb` tiers (including Race Week Saturday overrides and 8+/10+ mile long-run fueling), filter out disliked / >25-min weekday recipes, and net on-hand pantry/batch-prep stock.
   - **Compact Gemini Flash Meal Selection (`GEMINI_API_KEY`):** Sends one compact JSON payload of eligible recipes, open slots, pantry stock, and Davis's **Nutrition Coach** rules (`nutrition-coach` skill: modular base meals for 6'6" cut + 5'4" maintenance, 180–195g protein priority, 1-hr weekend batch prep + 15–25 min weeknights + 1–2 upgraded quick-staple nights, ingredient reuse, and fueling protection before 10+ mi / Week 18 25-mi runs) to **Gemini Flash** to pick the week's meals + short coaching notes — with automatic fallback to the deterministic scorer if `GEMINI_API_KEY` is unavailable or fails. Zero Antigravity tokens used.
4. **Approve & Sync to Google Sheet:** Review/swap the drafted meals in `/plan`, tap **"Approve & Sync to Google Sheet"**, and write the finalized plan + updated pantry/batch-prep timestamps back to the Sheet for Gemini mobile to reference all week.

---

## 2. User Experience / Behavior

### A. Recipe Index Export & Nutrition Sync (`/recipes` & `/settings`)
- **Export Recipes → Sheet (`Meal Prep & Recipe Index`):**
  - Pushes Recipe Book recipes (`dislike = false`, or all with `Status`) to `Meal Prep & Recipe Index` (`A1:L`, header Row 1, data Row 2+), matching rows by `B: Meal Name` so existing Nutrition Coach-populated columns (`D: Prep Time`, `E: Fuel Tier`, `F: Serving Unit`, `G: Est. Calories`, `H: Est. Protein (g)`, `I: Est. Carbs (g)`, `J: Modular Carb? (Y/N)`) are **never overwritten**.
  - Maps Recipe Book tags/flags into `C: Meal Type` (`Breakfast`, `Lunch`, `Dinner`, `Batch Prep`, `Snack`) and `L: Notes` (helpful context/ingredients summary for Nutrition Coach).
- **Pull Nutrition ← Sheet (`Meal Prep & Recipe Index`):**
  - Reads `D..J` from `Meal Prep & Recipe Index` back into Postgres `Recipe` records (`prepTimeMinutes`, `fuelTier`, `servingUnit`, `estCalories`, `estProteinG`, `estCarbsG`, `modularCarb`).
  - Displays synced nutrition badges & fuel tier on `/recipes` and `/recipes/[id]`, with optional editable fields on `/recipes/[id]/edit` (never auto-estimated by code).

### B. Configurable Planning Window & Auto-Draft Schedule (`/settings`)
- Adds a **Meal Planner & Google Sync** section to `/settings` (alongside existing App & Notifications settings):
  - **Auto-Draft Schedule:** Toggle ON/OFF, **Day of Week** (`Sun–Sat`, default `Thursday`), **Time** (hour/minute in `America/New_York`, default `7:00 PM`), and **"Draft Next Week Now"** button for instant manual testing/runs.
  - **Shopping / Planning Window:** Configurable start (`Fri Dinner` default) and end (`Fri Lunch` default) — supporting any start/end day & meal (`Breakfast`, `Lunch`, `Dinner`) so `/plan` auto-draft and `/grocery` aggregation match the household's actual shopping cycle.
  - **Google Connections Status:** Shows configured Sheet ID (`1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0`), Calendar IDs (`davispidgeon81@gmail.com`, `Courtney.eagle.01@gmail.com`), Service Account connection health check, and **"Sync Recipes → Sheet"** / **"Pull Nutrition ← Sheet"** buttons.
  - **Dynamic Auto-Draft Web Push Preference:** New per-device toggle in `NotificationSettings` (`autoPlanReminderEnabled`, default `true`) that fires when the scheduled auto-draft completes:
    - **Title:** `Your week has been planned!`
    - **Body:** `Check & approve your meals for <window>, then sync to Google Sheets.` (opens `/plan?week=<targetWeek>`).

### C. Smart Draft Generation (`Draft → Review → Approve & Sync` on `/plan` & `/grocery`)
When triggered automatically at the configured day/time or manually via **"Draft Next Week Now"**:
1. **Calendar Meal-Conflict Detection (`America/New_York`):**
   - Queries events across `davispidgeon81@gmail.com` and `Courtney.eagle.01@gmail.com` for the target planning window.
   - Only treats events as meal-covering (`Eating Out / Calendar`) when they overlap a meal window (Breakfast `06:30–10:30`, Lunch `11:00–14:30`, Dinner `17:00–21:30`) **and** match meal/social/travel keywords (`dinner`, `lunch`, `breakfast`, `brunch`, `date night`, `eating out`, `restaurant`, `party`, `wedding`, `potluck`, `cookout`, `bbq`, `travel`, `flight`, `hotel`, `hosted`, `supper`, `[meal]`, `[eating out]`) — ignoring non-meal events (`run`, `workout`, `strength`, `meeting`, `call`, `dentist`, `doctor`, `errand`, `gym`, `strava`, etc.).
   - Marks those slots with `Eating Out: <Event Title>` without overwriting any slot already manually filled by Davis or Courtney.
2. **Training-Load & Macro Target Reading (Google Sheet):**
   - Reads active calorie/protein targets dynamically from `Daily Nutrition Log` **Row 2** (`A2:H2` merged targets banner) — never hardcoding targets.
   - Reads `21-Week Training Plan` (Header Row 4, Weeks 1–21 in Rows 5–25) to inspect the upcoming week's `F: Sat (Easy / Race)`, `G: Sun (Long Run)`, `H: Planned Miles`, and `N: Notes`:
     - **Mon / Wed / Fri:** `Rest/Cut` tier.
     - **Tue / Thu:** `Run/Strength` tier.
     - **Saturday Dinner:** `Long-Run Carb` tier (scaled up if Sunday's planned run is **10+ miles**).
     - **Race Week Override:** Detects Saturday races (e.g., Week 9 Jan 30 Half, Week 21 Apr 24 Full, or `"Race"` in `Sat (Easy / Race)` / `Notes`) and shifts the `Long-Run Carb` dinner to **Friday night**, leaving Saturday night open/recovery (`Quick Staple` / recovery note).
     - **Long-Run Fueling (8+ miles):** When Sunday's planned run is **8+ miles**, automatically ensures running fuel (`Caffeinated gels`, `Electrolytes`, `Quick carbs`) is added to the target week's grocery list (without duplicating across re-drafts).
3. **Household, Convenience & Nutrition Coach Alignment (`nutrition-coach` Skill Rules):**
   - **Athlete & Household Sizing:** Aligned with Davis's `nutrition-coach` skill (6'6", cutting 250 → 230/225 lb; Courtney 5'4", maintaining). Prioritizes **modular base meals** (`modularCarb`, `scale`) where Davis prioritizes protein/veggies and measures his carb portion while Courtney portions to appetite.
   - **Daily Macro & Fuel Guardrails (read from `Daily Nutrition Log` Row 2, defaulting to Nutrition Coach skill tiers):**
     - `Rest/Cut` (Mon, Wed, Fri): ~2,300–2,450 kcal | 180–195g protein | moderate carbs, high veggies.
     - `Run/Strength` (Tue, Thu): ~2,500–2,650 kcal | 180–195g protein | +1–2 fist-sized carb portions around workout.
     - `Long-Run` (Sat, Sun): ~2,650–2,900 kcal | 180g+ protein | easy-to-digest carbs Saturday night (or Friday night on Saturday Race Weeks) & Sunday pre-/intra-run; never cut carbs before 10+ mile runs or Week 18's 25-miler.
   - **Convenience-First Filter (Deterministic Guardrails):**
     - Excludes `dislike = true` recipes.
     - Caps Mon–Fri dinners at `<= 25 min` prep time (`prepTimeMinutes <= 25`), slow-cooker / sheet-pan / one-pot meals, or upgraded staples (e.g., boosted frozen/ramen nights). Avoids elaborate, multi-hour recipes.
     - Allocates 1 weekend **Batch Prep** slot (e.g., freezer breakfast burritos for weekday lunches + 1–2 sheet-pan/slow-cooker proteins) and 1–2 **Quick Staple** nights.
   - **Hybrid Final Meal Selection (1 Compact Gemini Flash Call + Deterministic Fallback):**
     - After deterministic filtering, queries **8 weeks of `PlanSlot` history** to build **Courtney's 4–8 week trend profile** (recurring `lunch-courtney` picks, manually kept/swapped slots, shared `dinner` preferences, `courtneyFavorite`, and `tasteRating`) separately from **Davis's Marathon/Nutrition profile** (`21-Week Training Plan` Fuel Tiers + `Daily Nutrition Log` targets + `davisFavorite` + anti-repeat on recent dinners).
     - Sends one compact JSON prompt (eligible recipes with macros/tags/favorites/ratings, open slots with `preferenceProfile`, Courtney's 8-week trend summary, previous week's meals to prevent dinner repeats, `Pantry & Batch-Prep Inventory`, and distilled `nutrition-coach` rules) to **Gemini Flash** (`GEMINI_API_KEY`) using structured JSON output (`responseMimeType: "application/json"`).
     - Picks the optimal recipe/staple per open slot prioritizing protein density, Courtney's learned lunch rotations (without forcing marathon carb-loading onto `lunch-courtney`), Davis's training fuel tiers, ingredient overlap across adjacent nights, pantry/batch-prep usage, and variety, returning a brief coaching note per day/week.
     - If `GEMINI_API_KEY` is missing or the Gemini API call fails/times out, automatically falls back to the deterministic Nutrition-Coach-scored picker (and surfaces a clear warning on `/plan` & `/settings` prompting to configure `GEMINI_API_KEY` so AI builds every plan).
4. **Pantry Netting & Protein-Bridge Replenishment (`/grocery`):**
   - Reads `Pantry & Batch-Prep Inventory` (`A1:J`, Header Row 1, Data Row 2+).
   - If a recipe/ingredient matches an in-stock item (`Qty Remaining > 0`) or available `Batch Prep`, flags it as in-pantry (`GroceryLineFlag.pantry = true`) so it isn't double-ordered unless below threshold.
   - Checks core **protein-bridge staples** (`eggs`, `nonfat Greek yogurt`, `protein granola`, `fruit`, `milk`, `deli meat`, `rotisserie chicken`, plus any `Pantry & Batch-Prep Inventory` row where `Qty Remaining <= Restock Threshold`) and adds needed restock items to the week's grocery list.
5. **Review, Swap & Approve Banner on `/plan`:**
   - Displays draft status (`Draft Ready` / `Approved` / `Synced to Sheet`), planner mode badge (`AI Coach (Gemini Flash)` or `Deterministic Fallback`), summary pills (Calendar eating-out nights detected, Training Week & Race Override status, Long-Run Fueling added, Pantry items netted), short Nutrition Coach rationale for the week's picks, and an **"Approve & Sync to Google Sheet"** CTA.
   - Clicking **"Approve & Sync to Google Sheet"** writes the finalized window's daily meals (`Breakfast`, `Lunch`, `Dinner`, `Source / Status`, `Calendar Event / Notes`, `Training Load`, `Fuel Tier`) by `YYYY-MM-DD` to **`Weekly Meal Plan`** (`A1:I`) and updates `Last Updated` on any restocked `Pantry & Batch-Prep Inventory` rows.

---

## 3. Scope & Non-Goals
- **In Scope:**
  - Google Service Account (`GOOGLE_SERVICE_ACCOUNT_JSON`) integration for Google Sheets API v4 & Google Calendar API v3 (`googleapis` or lightweight `jose` JWT + `fetch` — prefer lightweight zero-bloat JWT/REST or `googleapis` scoped cleanly).
  - Exact 8-tab schema contract for `Nashville_Marathon_2027_Training_Tracker` (`1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0`) respecting all read-only/formula tabs (`Dashboard`, `Daily Metrics`, `Daily Nutrition Log` SUMIF rows, `Paces, Prehab & Club Rules`).
  - Prisma schema migration for `Recipe` nutrition/fuel fields, `PlannerConfig`, `PlanWeekSync`, and `PushSubscription.autoPlanReminderEnabled`.
  - Hybrid auto-planner (`lib/plan/autoPlanner.ts` + `lib/plan/geminiSelector.ts` + `lib/plan/nutritionCoachRules.ts`) with 1 compact Gemini Flash call (`GEMINI_API_KEY`, free-tier friendly, zero Antigravity tokens) and automatic deterministic fallback.
  - Configurable planning window (default `Fri Dinner → next Fri Lunch`) & configurable auto-draft schedule + dynamic Web Push.
  - `/settings`, `/plan`, `/grocery`, and `/recipes` UI additions + API routes + cron endpoints.
  - Unit (`npm test`), build (`npm run build`), and E2E (`npm run e2e`) tests with mocked Google API responses.
- **Out of Scope / Non-Goals:**
  - **Estimating macros in code** (Davis explicitly requested Nutrition Coach populates calories/protein/carbs/fuel tiers in the Sheet).
  - Writing to `Daily Nutrition Log` meal logs, `Daily Metrics`, `Dashboard`, or `21-Week Training Plan` (Strava/Coach owns those).
  - OAuth per-user login UI (Option A Service Account chosen).
  - Modifying the existing Kroger button or household auth flow.

---

## 4. Technical Design & Atomic Tasks

> **Next.js 16 Requirement (`AGENTS.md`):** Before editing route handlers, server actions, `proxy.ts`, or `next.config.ts`, read the relevant guides in `node_modules/next/dist/docs/`.
> **Note on Google Auth Setup:** Implementation supports both `GOOGLE_SERVICE_ACCOUNT_JSON` env var and 1-click encrypted `.json` key upload directly in `/settings` (`/api/settings/planner/google-key` -> AES-256-GCM in `PlannerConfig.encryptedServiceAccountJson`), plus `GOOGLE_SHEET_ID`, `GOOGLE_CALENDAR_IDS`. Once uploaded or configured, `/settings` displays the Service Account's `client_email` with a Copy button so `@davispidgeon81` can share the Sheet (Editor) and Calendars (Read-only).
> **Note on Cron Cadence at ~$0/mo:** `vercel.json` currently runs `/api/cron/reminders` daily (`0 21 * * *`). To support any configurable day & hour in `/settings` at $0/mo (even on Vercel Hobby's 1-cron-run/day limit), `/api/cron/auto-plan` will be idempotent (`lastAutoDraftWindowKey`) and can be pinged hourly by a free scheduler (GitHub Actions / Pidgeon-AI station / Vercel Cron if upgraded), while `/api/cron/reminders` also checks if an auto-draft is due.

### Database Changes (`prisma/schema.prisma` — Neon `dev` for Stage, `production` gated on `pipeline:ship`)
1. **`Recipe` additions (all nullable/defaulted so existing recipes remain valid):**
   - `prepTimeMinutes Int?`
   - `fuelTier String?` (`"Rest/Cut" | "Run/Strength" | "Long-Run Carb"`)
   - `servingUnit String?`
   - `estCalories Int?`
   - `estProteinG Int?`
   - `estCarbsG Int?`
   - `modularCarb Boolean @default(false)`
   - `mealType String?` (`"Breakfast" | "Lunch" | "Dinner" | "Batch Prep" | "Snack"`)
2. **`PlannerConfig` (singleton household config):**
   - `id String @id @default("default")`
   - `autoDraftEnabled Boolean @default(true)`
   - `autoDraftDayOfWeek Int @default(4)` (`0=Sun..6=Sat`, default `4=Thu`)
   - `autoDraftHour Int @default(19)` (`0..23`)
   - `autoDraftMinute Int @default(0)` (`0..59`)
   - `timezone String @default("America/New_York")`
   - `windowStartDay Int @default(5)` (`0=Sun..6=Sat`, default `5=Fri`)
   - `windowStartMeal String @default("dinner")`
   - `windowEndDay Int @default(5)` (`0=Sun..6=Sat`, default `5=Fri`)
   - `windowEndMeal String @default("lunch")`
   - `sheetId String @default("1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0")`
   - `calendarIds String[] @default(["davispidgeon81@gmail.com", "Courtney.eagle.01@gmail.com"])`
   - `lastAutoDraftWindowKey String?`
   - `lastAutoDraftAt DateTime?`
   - `updatedAt DateTime @updatedAt`
3. **`PlanWeekSync` (draft/approval/sheet-sync state per planning window):**
   - `id String @id @default(cuid())`
   - `weekStart DateTime @unique @db.Date`
   - `status String @default("draft")` (`"draft" | "approved" | "synced"`)
   - `draftedAt DateTime?`
   - `approvedAt DateTime?`
   - `syncedAt DateTime?`
   - `summaryJson Json?` (calendar conflicts, training week/tier map, race override flag, long-run fueling, pantry netting summary, `plannerMode: "gemini-flash" | "deterministic-fallback"`, `coachSummary`, per-slot coaching notes)
   - `lastError String?`
4. **`PlanSlot` addition:**
   - `sourceStatus String?` (`"Home Cooked" | "Batch Prep" | "Eating Out / Calendar" | "Quick Staple"`)
5. **`GroceryItem` addition:**
   - `autoTag String?` (e.g., `"long-run-fuel"`, `"protein-bridge"` — enables clean idempotent updates on re-draft without duplicating manual items).
6. **`PushSubscription` addition:**
   - `autoPlanReminderEnabled Boolean @default(true)`

### Atomic Implementation Tasks
1. **Task 1 (`t1`) — Prisma Schema Migration & Google Auth / Sheets / Calendar Client:**
   - Update `prisma/schema.prisma`, create and apply migration on Neon `dev` branch.
   - Implement `lib/google/auth.ts` (Service Account JWT signing via Node `crypto` or `jose`, zero heavy deps), `lib/google/sheets.ts` (typed read/write helpers for `Meal Prep & Recipe Index`, `Weekly Meal Plan`, `Pantry & Batch-Prep Inventory`, `21-Week Training Plan`, `Daily Nutrition Log` Row 2), and `lib/google/calendar.ts` (FreeBusy/Events query + meal-window & keyword classifier).
   - Add thorough unit tests (`lib/google/sheets.test.ts`, `lib/google/calendar.test.ts`). Commit.
2. **Task 2 (`t2`) — Configurable Planning Window + Recipe Sheet Sync:**
   - Implement `lib/plan/window.ts` (resolves configured `windowStartDay/Meal → windowEndDay/Meal` across `weekStart` and `weekStart + 7d`, mapping every slot to exact `YYYY-MM-DD` dates in `America/New_York`).
   - Update `lib/grocery/queries.ts` so `/grocery` aggregates ingredients across the configured planning window (default `Fri Dinner → next Fri Lunch`) rather than strictly `Fri Breakfast → Thu Dinner`.
   - Implement `lib/google/recipeSync.ts` + API routes (`/api/sync/recipes/export`, `/api/sync/recipes/import`) to export recipes to `Meal Prep & Recipe Index` (preserving existing macro columns) and import Nutrition Coach attributes back into Postgres `Recipe` rows.
   - Surface synced nutrition/fuel tier fields on `/recipes`, `/recipes/[id]`, and `/recipes/[id]/edit`. Add unit tests. Commit.
3. **Task 3 (`t3`) — Hybrid Nutrition-Coach Auto-Planner Engine + Sheet Plan Sync:**
   - Store distilled Nutrition Coach guidelines in `lib/plan/nutritionCoachRules.ts` (matching Davis's `nutrition-coach` skill `.md`: modular meals for 6'6" cut + 5'4" maintenance, 180–195g protein, weekend batch prep + <=25 min weeknights + 1–2 upgraded staples, 10+ mi / Week 18 carb protection).
   - Implement `lib/plan/geminiSelector.ts` (1 compact REST `fetch` call to Gemini Flash `generateContent` with structured JSON output via `GEMINI_API_KEY`, returning recipe selections + short coaching notes) and deterministic fallback scorer.
   - Implement `lib/plan/autoPlanner.ts`:
     - Reads `Daily Nutrition Log` Row 2 targets, `21-Week Training Plan` (including Saturday Race override & Sunday 8+/10+ mile detection), Calendar meal conflicts, and `Pantry & Batch-Prep Inventory`.
     - Applies hard guardrails (`dislike = false`, Mon–Fri `<= 25 min` or slow-cooker/sheet-pan/one-pot, never overwriting manually filled slots), invokes `geminiSelector` (falling back cleanly to deterministic scoring on missing key or API error), and builds the week's draft + `summaryJson`.
     - Nets pantry/batch-prep stock (`GroceryLineFlag.pantry = true`) and adds needed `long-run-fuel` & `protein-bridge` `GroceryItem`s idempotently via `autoTag`.
   - Implement `lib/google/planSync.ts` + `/api/plan/draft`, `/api/plan/approve-sync` to write `Weekly Meal Plan` (`A1:I`) by `YYYY-MM-DD` and update `Pantry & Batch-Prep Inventory` `Last Updated` on approval. Add unit tests (including mocked Gemini Flash success + fallback). Commit.
4. **Task 4 (`t4`) — Dynamic Auto-Draft Cron + Web Push + `/settings` & `/plan` UI:**
   - Update `lib/push.ts`, `prisma/schema.prisma` (`autoPlanReminderEnabled`), `NotificationSettings.tsx`, and `/api/push/subscribe` so devices receive the exciting auto-plan Web Push (`"Your week has been planned!"`).
   - Add `/api/cron/auto-plan` (and wire check into `/api/cron/reminders` + `CRON_SECRET` in `proxy.ts`), respecting `PlannerConfig` day/time/timezone and `lastAutoDraftWindowKey` idempotency.
   - Build `/settings` **Meal Planner & Google Sync** form (schedule day/time, planning window, Sheet/Calendar info, manual sync buttons, **"Draft Next Week Now"**) and `/plan` **Draft Review & Approve/Sync** banner. Add unit tests. Commit.
5. **Task 5 (`t5`) — Full Verification (`npm test`, `npm run build`, `npm run e2e`) & Stage Preview:**
   - Add Playwright E2E coverage for `/settings` planner configuration, `/plan` draft/approve banner (mocked Google APIs), and `/grocery` Fri-Dinner→Fri-Lunch window behavior.
   - Verify `npm test`, `npm run build`, and `npm run e2e` pass cleanly on Neon `dev`. Push `release/next`, confirm Vercel Preview builds, and move `PIDG-10` to `pipeline:ready-for-qa` with Stage QA checklist & Service Account sharing instructions.
6. **Task 6 (`t6`) — Prod Promotion (Gated on `pipeline:ship`):**
   - Run `npx prisma migrate deploy` on Neon `production` branch, verify Vercel Prod env vars (`GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEET_ID`, `GOOGLE_CALENDAR_IDS`, `GEMINI_API_KEY`, `CRON_SECRET`, `VAPID_*`), merge `release/next` into `main`, verify live deployment, and move `PIDG-10` to `pipeline:released`.

---

## 5. Visual Sign-Off Plan
- **N/A** — No custom illustrations, sprites, or artwork assets are created or modified. New UI cards, banners, and settings controls strictly reuse Recipe Book's existing Canyon/Buttercream/Olive/Cream Tailwind design tokens and `Fredoka`/`Nunito` typography.

---

## 6. Verification Plan
- **Automated:**
  - `npm test` (Vitest unit tests covering Google JWT auth, Sheet range parsing/writing without clobbering formulas, Calendar meal-event filtering, Fri-Dinner→Fri-Lunch window mapping, training-tier & Race Week overrides, 8+/10+ mile fueling, pantry netting, Gemini Flash JSON selector + deterministic fallback, and dynamic cron schedule matching).
  - `npm run build` (`prisma generate && next build` with zero Next.js 16 type/lint/server-action errors).
  - `npm run e2e` (Playwright end-to-end tests against Neon `dev`).
- **Stage QA Checklist (for `@davispidgeon81` & `@courtney.eagle.01`):**
  1. Share `Nashville_Marathon_2027_Training_Tracker` (Editor) and both Google Calendars (Read-only) with the provided Service Account email.
  2. In `/settings`, verify Google connection, tap **"Sync Recipes → Sheet"**, confirm `Meal Prep & Recipe Index` populates cleanly without touching other tabs, run your **Nutrition Coach** skill on the Sheet, then tap **"Pull Nutrition ← Sheet"** and verify calories/protein/carbs/fuel tier appear in Recipe Book.
  3. Configure your preferred **Auto-Draft Day/Time** and **Planning Window** (default `Fri Dinner → Fri Lunch`), tap **"Draft Next Week Now"**, and confirm your iPhone/browser receives the Web Push notification (*"Your week has been planned!"*).
  4. Open `/plan`, confirm Calendar eating-out events and Training Fuel Tiers / Race overrides look right, swap any meal you want, tap **"Approve & Sync to Google Sheet"**, and verify `Weekly Meal Plan` in Google Sheets + `/grocery` list items (including pantry netting & long-run fuel if 8+ mi).
