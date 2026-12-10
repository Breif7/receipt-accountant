# Receipt Accountant

Your own personal AI accountant: snap a photo of a receipt, Claude reads it and sorts the spending into a category, and the dashboard shows where your money went this month. At month end it writes a short report with three savings tips.

![Concept](docs/concept.jpeg)

**Status:** MVP implemented; `npm run build`, `npx tsc --noEmit` and `npm test` pass. Not yet tried end to end against a live Supabase project (see Known issues). See [PLAN.md](PLAN.md) for the full feature list, data model and milestones.

## Stack
Next.js 15 (App Router, TypeScript) · Tailwind · Supabase (Auth, Postgres, Storage) · Claude API (`claude-sonnet-5-5`) · Recharts · Vercel + Vercel Cron.

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Create a Supabase project** (supabase.com) → Settings → API for the URL and keys.
3. **Create the `receipts` storage bucket** — SQL editor:
   ```sql
   insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false);
   ```
4. **Run the schema** — paste [`supabase/schema.sql`](supabase/schema.sql) into the Supabase SQL editor and run it (creates tables, RLS policies, storage policies).
5. **Enable email magic-link auth** — Supabase → Authentication → Providers → Email (on by default). Add `http://localhost:3000/auth/callback` to Authentication → URL Configuration → Redirect URLs (and your production URL once deployed).
6. **Environment variables**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `ANTHROPIC_API_KEY` (console.anthropic.com), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (used only by the monthly cron job), and a random `CRON_SECRET` string.
7. **Run it**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000, sign in with a magic link, and upload a receipt photo.

## Environment variables

| Variable | Where it runs | Used by | Secret |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | server | `lib/claude.ts` (receipt extraction, monthly report) | yes |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | `lib/supabase/*` | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | `lib/supabase/*` (row-level security limits it to the signed-in user) | no |
| `SUPABASE_SERVICE_ROLE_KEY` | server, cron only | `app/api/cron/monthly-report` | yes, bypasses RLS: never expose to the browser |
| `CRON_SECRET` | server | `app/api/cron/monthly-report` (bearer check) | yes |

Template: [.env.example](.env.example). Local values go in `.env.local` (gitignored); production values in Vercel. For a test or preview environment, use a separate Supabase project and Anthropic key, never the production ones.

## Tests

```bash
npm test
```

`node --test` (Node 23.6+ runs TypeScript directly) on `tests/`: the category classifier, upload and request validation (`lib/validate.ts`) and month maths (`lib/stats.ts`). The tests use synthetic data and touch no network, database or environment variable, so they need no `.env.local`. Type-check with `npx tsc --noEmit`.

## Input checks

Uploads must be a JPEG, PNG, WebP or GIF (decided from the file's bytes, not its name) of at most 4 MB, under Vercel's 4.5 MB request limit. Images are stored under a random name in the user's own folder. Claude's reply is parsed defensively: a field it can't read comes back blank for the user to fill in on the review screen. API routes reject bad dates, negative or non-numeric amounts and unknown currency codes with a 400, and a receipt can be confirmed only once.

## Category from your own history (Maestría IA)

Claude guesses a category from the image with generic knowledge. [`lib/merchant-classifier.ts`](lib/merchant-classifier.ts) adds a multinomial Naive Bayes over character trigrams of the merchant name, trained per user on their own confirmed expense transactions. In `app/api/receipts/extract/route.ts`, when it is confident (probability ≥ 0.8 and 3+ past examples of that category) and disagrees with Claude, its category wins; Claude's guess stays in `raw_extraction.claude_category` and `category_source` is `"history"`. The review screen still lets you change it. `looAccuracy()` measures leave-one-out accuracy against the majority baseline.

## Deploy
Push to GitHub (already done) → import into Vercel → set the same environment variables there → Vercel picks up `vercel.json`'s monthly cron automatically.

## Known issues / not verified
- Not yet run against a live Supabase project and Anthropic key, so the full upload → review → dashboard flow is unverified.
- Unit tests cover the pure logic in `lib/`; the API routes and pages have none.
- `npm run lint` needs ESLint, which is not installed yet (`next lint` offers to set it up on first run).
- Claude's receipt extraction can fail on blurry/handwritten receipts; the review screen lets you fill in blanks manually, but accuracy on real receipts is unverified.
