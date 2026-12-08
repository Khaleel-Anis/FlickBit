# FlickBit v0.8.0 — Supabase persistence

Based on the v0.7.2 `main` server (blob `152b32c2bc89fdfe39c08e8a3e746d4904817e74`) and package (blob `4835dd905f45a98df273d19266a4ea45c877bcd9`). Merge against the current working tree, retaining any unrelated changes. No frontend replacement, new runtime dependencies, or credentials included.

## Apply
- Add `storage.mjs`, `daily-service.mjs`, `storage.test.mjs`, `supabase/001_daily_storage.sql`.
- Merge `server.mjs` and `package.json` (version 0.8.0, retain `--use-system-ca`). Preserve `game.mjs`, `game.test.mjs`, `check-tmdb.mjs`, `public/index.html`, `.env` and existing cache files.
- Update AGENTS.md and README.md in place: describe `storage.mjs`, `daily-service.mjs`, new tests and SQL; production requires Supabase, local fallback is development only. Note that `/api/version` now includes `storage`. Keep previous visual/gameplay requirements and v0.9 Free Screening roadmap.
- Update `.gitignore` if necessary to exclude `.env`, `.env.*` except `.env.example`, data/*.json, data/*.tmp. Add placeholder variables to `.env.example` if present, never real credentials.

## Supabase setup
1. Create a Supabase project, preferably Singapore. Keep Data API enabled.
2. Run `supabase/001_daily_storage.sql` in the project's SQL Editor. It creates `daily_challenges` and `validated_answers` with RLS enabled, no browser policies, and select/insert privileges for the server role only.
3. In the project Connect dialog or Settings > API Keys, get the project HTTPS URL and backend secret key (`sb_secret_...`). Add these to the existing local `.env` (retain the TMDB settings):

```
FLICKBIT_STORAGE=supabase
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SECRET_KEY=YOUR_SECRET_KEY
```

Legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported, but prefer the new secret key. No need to share either. Do not set both. `FLICKBIT_STORAGE=local` enables the dev-only local store. Without configuration the app defaults to local only outside production; Render and NODE_ENV=production require Supabase. Partial config fails closed in Supabase mode. Database errors never cause silent local fallback.

## Test
- `npm.cmd test` (13 original + 8 new tests passed in Node 22.16 using simulated Supabase responses and local filesystem; actual SQL and live API still need verification).
- `npm.cmd run check:tmdb`
- `npm.cmd start`, visit `http://localhost:3000/api/version`: version 0.8.0 and storage supabase.
- Open `/api/daily`; verify seven public question objects with IDs, categories, prompts only. Check Supabase Table Editor for one daily row. Play a round. Try a valid title not among the seeded candidates, check validated_answers. Restart the server and compare `/api/daily` responses. Check that yesterday's stored prompts are excluded from today's generation as before.
- Optional negative test: test without credentials in production locally; expect startup failure. Do not test by taking production down.

## Render
Add FLICKBIT_STORAGE, SUPABASE_URL and SUPABASE_SECRET_KEY to the existing service's Environment page before deploying this version. Preserve TMDB variables. If adding variables triggers an old-version deploy, wait until it finishes; do not publish v0.8 before the database is ready. Confirm automatic deployment settings. After local approval commit and push the intended files. Verify `/api/version`, `/api/daily`, actual gameplay and stored rows.

## Migration and concurrency
The existing broad-v1 question format is unchanged. For dates with no database row, the server checks for a matching broad-v1 JSON file on the current server and imports it if available; existing database rows always win. Older date-only cache files remain ignored. Local and Render caches may differ. To avoid changing an active challenge, perform cutover at the Singapore day boundary or migrate the authoritative current live cache before switching. If the live file has already been lost or is not accessible, the first v0.8 daily challenge can differ from the previous one. A local cache is not evidence of the live challenge. Do not seed the live database from unrelated local data.

Database uniqueness and insert-ignore preserve the first generated challenge across processes; simultaneous cold starts may still make duplicate TMDB discovery calls, but clients receive the winning saved set. Newly validated titles are added individually and cannot overwrite the questions or each other's entries. No player submissions, identity, authoritative score sessions, leaderboards, or Free Screening are added in this release. Those belong in subsequent releases. No secret in the browser.

Live Supabase setup/SQL execution, Render deployment and live TMDB testing require owner access and have not been performed. No GitHub write or deployment was performed.
