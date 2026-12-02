# Recipe Book — Evergreen Project Context

> Always read this file AND `AGENTS.md` / `CLAUDE.md` before implementing tickets in **Recipe Book**.

## 1. Product & Audience
- Personal, single-household recipe web app for **Courtney** (primary user) and **Davis** — recipes, weekly meal planning (Friday-first week), read-only CookSheet cooking mode, and auto-built grocery lists.
- **Mobile & PWA:** Mobile-first iPhone home-screen PWA (`https://recipe-book-seven-nu.vercel.app`) as well as laptop; respect iPhone safe-area insets (`viewportFit: "cover"`, `touch-action: manipulation`, Home Screen name `Recipe Book`).
- **Offline & Push:** `public/sw.js` (network-first for authenticated pages caching `200` responses only, cleared on `/api/logout`; `/offline` fallback), offline grocery check-off sync queue (`lib/pwa/offlineQueue.ts` + `/api/grocery/toggle`), `/settings` App & Notifications page (`PushSubscription` Prisma table + `web-push`), and daily `/api/cron/reminders` (`vercel.json`, `VAPID_*` + `CRON_SECRET`).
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
