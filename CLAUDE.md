@AGENTS.md

# Recipe Book

A personal, single-household recipe web app for Courtney (primary user) and Davis. It holds our recipes, weekly meal plans, and auto-built grocery lists. Goal: keep it simple, keep hosting ~$0/month, and make it pleasant to use on an iPhone (added to the home screen) as well as on a laptop.

**This is a fun app for the two of us — not a production product with outside users.** Optimize for our convenience over ceremony.

## Working agreement

- **Claude may push directly.** Once a change is approved in chat, Claude can run database migrations/seeds (Neon) and deploy to Vercel **without additional permission prompts or asking us to run the commands ourselves.** No extra approval gates — the in-chat approval is the go-ahead. Just tell us what was pushed afterward.
- Still show the plan and get a "looks good" before making the change. Approval-then-push, not push-then-tell.
- Report outcomes honestly: if a deploy or migration fails, say so with the output.

## Stack

- **Framework:** Next.js (App Router) on Vercel. ⚠️ See `AGENTS.md` — this Next.js has breaking changes vs. training data; read `node_modules/next/dist/docs/` before writing code.
- **DB:** Neon Postgres + Prisma. Project `recipe-book` (id `nameless-sea-98143341`) in the "Pidgeon" org (`org-shy-pine-65372602`). Branches: `production` (default/live) and `dev` (local + tests). Local `.env` `DATABASE_URL` points at dev.
- **Hosting:** Vercel project `recipe-book` under the `fellowship81` team → https://recipe-book-seven-nu.vercel.app. Framework preset must stay `nextjs`. Node 24.x. Build runs `prisma generate && next build` (migrations are run manually for control, NOT in the build).
- **Auth:** single shared household session cookie (`SESSION_SECRET`, one-tap `"Go"` welcome screen — no password required).
- **Testing:** Vitest (unit) + Playwright (e2e).

## Deploy procedure (with a new migration)

1. Get prod URL: `npx neonctl connection-string production --project-id nameless-sea-98143341 --org-id org-shy-pine-65372602`
2. `DATABASE_URL=<prod> npx prisma migrate deploy`
3. `DATABASE_URL=<prod> npm run db:seed` (only if seeds changed)
4. Merge feature branch → `main` → Vercel auto-deploys.

## Credentials (audited 2026-08-01)

- ✅ Neon CLI authenticated (`davispidgeon81`) — can migrate/seed.
- ✅ Vercel CLI authenticated (`davis-pidgeon`) — can see/deploy `recipe-book`.
- ⚠️ Local repo not yet `vercel link`ed (`.vercel/project.json` absent). Deploys work via git push today; run `vercel link` once if we want direct `vercel` CLI deploys.

## Design language

- **Palette:** Canyon `#DF6D41`, Buttercream `#F7D89A`, Morning Sky `#8DA6CC`, Olive Grove `#AAA648`, cream bg `#FDF6E7`, ink `#2F2A24`.
- **Fonts:** Fredoka (headers), Nunito (body).
- **Nav:** 3 tabs — Recipes / Plan / Grocery. Bottom tab bar on phone, sidebar on desktop.
- **Art:** bold, flat, graphic illustration; flat colors, abstract shapes.
