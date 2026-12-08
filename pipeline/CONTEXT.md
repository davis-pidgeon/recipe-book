# Recipe Book — Evergreen Project Context

> Always read this file AND `AGENTS.md` / `CLAUDE.md` before implementing tickets in **Recipe Book**.

## 1. Product & Audience
- Personal, single-household recipe web app for **Courtney** (primary user) and **Davis** — recipes, weekly meal planning (Friday-first week), read-only CookSheet cooking mode, and auto-built grocery lists.
- **Mobile & PWA:** Mobile-first iPhone home-screen PWA (`https://recipe-book-seven-nu.vercel.app`) as well as laptop; respect iPhone safe-area insets (`viewportFit: "cover"`, `touch-action: manipulation`, Home Screen name `Recipe Book`).
- **Offline & Push:** `public/sw.js` (network-first for authenticated pages caching `200` responses only, cleared on `/api/logout`; `/offline` fallback), offline grocery check-off sync queue (`lib/pwa/offlineQueue.ts` + `/api/grocery/toggle`), `/settings` App & Notifications + Meal Planner & Google Sync page (`PushSubscription` + `PlannerConfig` Prisma tables + `web-push`), `/api/cron/reminders` (`vercel.json`, `VAPID_*` + `CRON_SECRET`), and idempotent `/api/cron/auto-plan` (configurable weekday/hour/minute in `America/New_York` firing `"Your week has been planned!"` Web Push when `autoPlanReminderEnabled = true`).
- **Marathon & Nutrition Coach Sync (`PIDG-10`):**
  - Google Service Account (`GOOGLE_SERVICE_ACCOUNT_JSON` env var, or 1-click `.json` key upload in `/settings` stored AES-256-GCM encrypted in `PlannerConfig.encryptedServiceAccountJson` via `SESSION_SECRET`; default Sheet `1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0`, default Calendars `davispidgeon81@gmail.com` & `Courtney.eagle.01@gmail.com`) via `lib/google/auth.ts`, `lib/google/sheets.ts`, `lib/google/calendar.ts` (with plain-English 403/404 calendar sharing warnings).
  - Recipe index export/import (`lib/google/recipeSync.ts`, `/api/sync/recipes/export`, `/api/sync/recipes/import`) preserving Nutrition Coach macro columns `D..J` and syncing `prepTimeMinutes`, `fuelTier`, `servingUnit`, `estCalories`, `estProteinG`, `estCarbsG`, `modularCarb`, `mealType` back to `Recipe` badges/details.
  - Configurable shopping/planning window (`lib/plan/window.ts`, default `Fri Dinner → next Fri Lunch`) used by both `/plan` (`PlanDraftBanner`, `PlanWeekSync`) and `/grocery` (`lib/grocery/queries.ts`).
  - `/plan` Draft UX (`PIDG-20`): `PlanDraftBanner` defaults collapsed when `PlanWeekSync` exists without errors (persisted in `localStorage` `recipe-book:draft-banner-collapsed`) with a compact `Approve & Sync` quick button; `PlanGrid`/`SlotCell` (`lib/plan/draftHighlight.ts`) highlight auto-drafted slots (`sourceStatus != null`) with a continuous Canyon/Buttercream glow pulse (`recipe-book:seen-draft:<week>`) that persists for the entire visit (or after re-draft) until the user leaves `/plan`, then settles into a calm `✨ Draft` / `✨ Cal` badge until manually edited or synced.
  - Hybrid auto-planner (`lib/plan/autoPlanner.ts` + `lib/plan/geminiSelector.ts` + `lib/plan/nutritionCoachRules.ts` + `lib/plan/trends.ts`): deterministic guardrails (`Daily Nutrition Log` Row 2 targets, `21-Week Training Plan` tiers + Saturday Race Week Friday carb-load shift + 8+/10+ mi fueling, Calendar meal-window conflicts, `<=25 min` weeknight filter, pantry netting & protein-bridge restocks) + 8-week `PlanSlot` trend analyzer (`courtney-trend` for `lunch-courtney` without forcing marathon carb-loading, `davis-marathon` for `lunch-davis`/`breakfast`, `household-modular` for shared dinners) + 1 compact Gemini Flash call (`GEMINI_API_KEY`, `gemini-3.5-flash-lite` with `thinkingLevel: "MINIMAL"`, strict `responseSchema`, `gemini-3-flash-preview` retry, and automatic deterministic fallback) + `/api/plan/approve-sync` (`lib/google/planSync.ts`) writing `Weekly Meal Plan` (`A1:I`) and `Pantry & Batch-Prep Inventory` timestamps.
- **Hosting goal:** ~$0/month.

## 2. Stack & Critical Gotchas
- **Next.js 16 (App Router) + React 19:** Has breaking changes vs. older Next.js conventions — ALWAYS check `node_modules/next/dist/docs/` before writing Next.js-specific code (`AGENTS.md`).
- **Database:** Neon Postgres + Prisma (`project-id: nameless-sea-98143341`, `org-id: org-shy-pine-65372602`). Branches: `production` (live) and `dev` (local `.env` + tests).
- **Auth:** Single shared household session cookie (`SESSION_SECRET`, one-tap `"Go"` welcome screen — no password required).
- **Build & Tests:**
  - `npm test` (Vitest unit tests)
  - `npm run e2e` (Playwright end-to-end tests)
  - `npm run build` (`prisma generate && next build` — migrations are run manually, NOT inside the build).
- **Deploy (Prod — strictly gated on `pipeline:ship` from `@davispidgeon81`):**
  1. `npx neonctl connection-string production --project-id nameless-sea-98143341 --org-id org-shy-pine-65372602`
  2. `DATABASE_URL=<prod> npx prisma migrate deploy` (if new migration)
  3. `DATABASE_URL=<prod> npm run db:seed` (only if seeds changed)
  4. Merge release branch → `main` (Vercel auto-deploys `recipe-book`).

## 3. Design Language
- **Palette:** Canyon `#DF6D41`, Buttercream `#F7D89A`, Morning Sky `#8DA6CC`, Olive Grove `#AAA648`, cream bg `#FDF6E7`, ink `#2F2A24`.
- **Fonts:** Fredoka (headers), Nunito (body).
- **Nav:** 3 tabs — Recipes / Plan / Grocery (bottom tab bar on phone, sidebar on desktop).
- **Modals & Z-Index:** `BottomTabs` (`z-10`), `CookSheet` (`z-20`), and viewport-fixed floating `RecipePickerSheet` (`z-30`, `max-h-[85dvh]`, safe-area insets).
- **Art:** Bold, flat, graphic illustration; flat colors, abstract shapes (`public/illustrations/`).
- **Seasonal / Event Mode (`PIDG-26`, Shipped 2026-12-08):** Config-driven `ACTIVE_EVENT` (`lib/events.ts`, currently `christmas`) + reactive `localStorage` client store (`lib/eventMode.ts`, key `recipe-book:event-effects`, default ON while active) powering `FestiveHeaderTrim` (5.6s gentle bulb sway), `SnowOverlay` (automatically paused while `CookSheet` is open or under `prefers-reduced-motion`), `WelcomeHolidayAccent`, `FestiveSparkle` on grocery check-off & `Surprise me`, and `/settings` → **Events** toggle (`EventSettings.tsx`).
