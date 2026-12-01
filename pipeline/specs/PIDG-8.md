# PIDG-8: Upgrade Recipe Book to Tier 1 Standalone PWA — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-8/upgrade-recipe-book-to-tier-1-standalone-pwa-app-like-experience-icon
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requesters:** Courtney (`@courtney.eagle.01`) & `@davispidgeon81`
- **Approver:** `@davispidgeon81`
- **Target Train:** `Recipe Book → Next Release`

## 1. Goal (Plain English)
Give **Recipe Book** the full **Tier 1 Standalone PWA** experience on iPhone and Android: fix the authentication bug that blocked Home Screen icons, update the Home Screen app name to **`Recipe Book`**, polish full-screen safe-area & touch ergonomics, add **offline viewing + offline grocery check-offs** for low-signal grocery stores, and add **Web Push reminders** (meal-plan dinner & grocery reminders) with an easy in-app toggle.

## 2. User Experience / Behavior
1. **Home Screen Icon & Name Fix (`proxy.ts` + `manifest.ts` + `layout.tsx`):**
   - Fixes `proxy.ts` so unauthenticated requests to `/apple-icon.png`, `/icon.png`, `/icon-192.png`, `/icon-512.png`, `/manifest.webmanifest`, and `/sw.js` return `200` directly instead of redirecting (`307 -> /login`). That ensures iPhone *"Add to Home Screen"* always loads Courtney's salsa & lime icon cleanly.
   - Changes the Home Screen short name from `Recipes` to **`Recipe Book`** in both `app/manifest.ts` (`name: "Recipe Book"`, `short_name: "Recipe Book"`) and `app/layout.tsx` (`appleWebApp.title: "Recipe Book"`).
2. **Native iPhone Standalone Polish:**
   - Adds `viewportFit: "cover"` in `app/layout.tsx` `viewport` export, plus consistent safe-area padding across `AppShell`, `BottomTabs`, headers, and modals.
   - Disables accidental text selection and double-tap zoom on navigation tabs, buttons, and checkboxes (`touch-action: manipulation`, selective `user-select: none` on UI chrome while keeping recipe notes/ingredients/inputs selectable).
   - Adds a subtle, dismissible **"Install App"** banner/button when opened in mobile Safari/Chrome outside standalone mode so Courtney & Davis can easily re-add or install the Home Screen app.
3. **Offline Viewing & Grocery Store Check-Offs:**
   - Registers `public/sw.js` (served with `Cache-Control: no-cache, no-store, must-revalidate` headers per Next.js 16 PWA guide) that pre-caches the offline fallback shell and caches visited **Recipes**, **Recipe Detail / CookSheet**, **Plan**, and **Grocery List** pages + static assets (`network-first` for app pages/data with instant cached fallback when offline; `cache-first` for static assets & illustrations).
   - Shows a subtle **"Offline — showing saved view"** banner when `navigator.onLine === false`.
   - **Grocery Store Check-Off Queue:** When offline on `/grocery`, checking/unchecking grocery items updates the UI immediately and queues the pending toggle in `localStorage` / IndexedDB, automatically syncing to the server as soon as connectivity returns.
4. **Web Push Reminders (with In-App Toggle):**
   - Adds an in-app **Notifications / App Settings** control (accessible from the navigation sidebar / mobile header) where each device can toggle **Push Reminders ON/OFF** (e.g., **Dinner Prep Reminder** for tonight's planned meal on `/plan` and **Grocery Reminder** when items remain unchecked).
   - Stores device push subscriptions and reminder preferences in Neon Postgres (`PushSubscription` model via Prisma migration) so reminders only fire for opted-in devices, plus a **"Send test notification"** button for instant QA verification.
   - Includes a scheduled daily check (Vercel Cron or lightweight trigger endpoint) that sends tonight's planned dinner reminder (when enabled and a meal is planned for today) without spamming when nothing is planned.

## 3. Scope & Non-Goals
- **In Scope:** `proxy.ts` public asset allowlist; `app/manifest.ts` + `app/layout.tsx` (`"Recipe Book"`, `viewportFit: "cover"`); safe-area & touch polish; dismissible in-browser install helper; `public/sw.js` offline caching + offline banner + offline grocery check-off sync queue; Prisma `PushSubscription` migration + `web-push` API routes + reminder settings UI + daily Vercel Cron reminder; unit (`npm test`), build (`npm run build`), and Playwright (`npm run e2e`) verification.
- **Out of Scope / Non-Goals:** Changing the salsa & lime artwork (already shipped in `PIDG-6`), per-user accounts/passwords (updated per Stage QA feedback to a passwordless one-tap `"Go"` welcome button that sets the shared session cookie), or offline creation/editing of new recipes.

## 4. Technical Plan & Atomic Tasks
> **Next.js 16 Requirement (`AGENTS.md`):** Read `node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md` and `proxy` / `headers` docs before editing `proxy.ts`, `next.config.ts`, `manifest.ts`, or `sw.js`.

1. **Task 1 (`t1`) — `proxy.ts` Icon/Manifest/SW Auth Fix + `"Recipe Book"` Naming + Viewport/Touch Polish:**
   - Update `proxy.ts` `PUBLIC_PATHS` / `matcher` so `/apple-icon.png`, `/icon.png`, `/icon-192.png`, `/icon-512.png`, `/manifest.webmanifest`, `/sw.js`, and `/offline` serve `200` without auth cookie.
   - Update `app/manifest.ts` (`name: "Recipe Book"`, `short_name: "Recipe Book"`) and `app/layout.tsx` (`appleWebApp.title: "Recipe Book"`, `viewportFit: "cover"`).
   - Add `sw.js` & manifest `Cache-Control` / security headers in `next.config.ts`, plus mobile safe-area & `touch-action` polish in `app/globals.css`, `AppShell.tsx`, `BottomTabs.tsx`. Add unit/e2e coverage verifying unauthenticated `200` for icons & manifest. Commit.
2. **Task 2 (`t2`) — Service Worker (`public/sw.js`), Offline Page & Offline Recipe/Grocery Viewing:**
   - Implement `public/sw.js` with clean cache versioning, static asset caching, and network-first runtime caching for authenticated `/recipes`, `/recipes/*`, `/plan`, `/grocery` navigations, plus `/offline` fallback page.
   - Add `OfflineBanner` + client SW registration + **offline grocery check-off queue** (persists pending toggles while offline and flushes via existing grocery actions/routes on `online` event). Add unit + Playwright offline tests. Commit.
3. **Task 3 (`t3`) — Install Helper + Prisma `PushSubscription` Migration & Web Push API:**
   - Add `PushSubscription` model to `prisma/schema.prisma` (`endpoint`, `p256dh`, `auth`, `dinnerReminderEnabled`, `dinnerReminderHour`, `groceryReminderEnabled`, `createdAt`, `updatedAt`) and create + apply migration to Neon `dev` branch.
   - Install `web-push` (`@types/web-push`), add `lib/push.ts`, and implement `/api/push/subscribe`, `/api/push/test`, and `/api/cron/reminders` (with `CRON_SECRET` auth + `vercel.json` schedule) + `sw.js` `push` & `notificationclick` handlers. Add unit tests. Commit.
4. **Task 4 (`t4`) — Reminder Settings UI & Install App Prompt:**
   - Add an accessible **App & Notifications** settings drawer/modal (reachable from `Sidebar` & mobile header) allowing device push opt-in/opt-out, dinner/grocery reminder toggles, **"Send test notification"**, and iOS standalone instructions when opened in Safari.
   - Add dismissible web-only **"Install Recipe Book"** prompt (native `beforeinstallprompt` on Android/Chrome, 2-step Share → Add to Home Screen guide on iOS Safari). Add tests. Commit.
5. **Task 5 (`t5`) — Full Verification (`npm test`, `npm run build`, `npm run e2e`) & Stage Preview:**
   - Verify `curl -sI` / Playwright checks return `200` (not `307`) on `/apple-icon.png`, `/icon-192.png`, `/icon-512.png`, `/manifest.webmanifest`, `/sw.js` without auth cookie.
   - Run `npm test`, `npm run build`, and `npm run e2e` against Neon `dev` branch, push `release/next` for Vercel Preview, and move `PIDG-8` to `pipeline:ready-for-qa`.
6. **Task 6 (`t6`) — Prod Promotion (Gated on `pipeline:ship`):**
   - Run `npx prisma migrate deploy` against Neon `production` branch, verify Prod VAPID & `CRON_SECRET` env vars in Vercel, merge `release/next` into `main` (auto-deploys to `https://recipe-book-seven-nu.vercel.app`), verify Prod endpoints, and move `PIDG-8` to `pipeline:released`.

## 5. QA & Rollout Plan
- **Stage QA Checklist (for `@davispidgeon81` & `@courtney.eagle.01`):**
  1. Open Vercel Preview in incognito or signed-out iPhone Safari → confirm `/apple-icon.png` and `/manifest.webmanifest` load directly (no `/login` redirect) and *"Add to Home Screen"* shows the salsa & lime icon labeled **`Recipe Book`**.
  2. Open from Home Screen → confirm full-screen launch, cream status bar, clean bottom tab safe-area spacing, and crisp touch feel.
  3. Open `/recipes` and `/grocery` once, turn on Airplane Mode → confirm saved recipes & grocery list still render with the Offline banner, check off a grocery item offline, turn Airplane Mode off, and confirm the check-off syncs to the server.
  4. In the Home Screen app, open **Notifications / App Settings** → enable Push Reminders → tap **"Send test notification"** and confirm the iOS push notification arrives.
- **Required Env Vars for Push & Cron (Preview & Prod):**
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`.

---

## Agent Handoff & Context
- **Repo:** `/Users/courtneyeaglepidgeon/Claude Code/Recipe Book`
- **Next.js 16 Reminder:** `proxy.ts` (NOT `middleware.ts`) handles auth redirects. Notice `proxy.ts` currently sits at repo root (`proxy.ts`), NOT `src/proxy.ts` (no `src/` dir in this repo — `app/`, `components/`, `lib/`, `prisma/`, `public/` are at repo root).
- **Neon Branches:** `nameless-sea-98143341` (`org-shy-pine-65372602`), `dev` for Stage/local, `production` for Prod (`npx neonctl connection-string production ...`).
- **Important Offline Caching Caveat:** Since `proxy.ts` protects `/recipes`, `/plan`, `/grocery` with the session cookie, `public/sw.js` MUST only cache responses with `status === 200` and `type === 'basic'` (never cache `307` redirects to `/login`), and should clear cached authenticated pages on `/api/logout`!
