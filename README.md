# FlickBit v0.8.0 — TMDB edition

## Windows setup
1. Install Node.js 22 LTS or later from https://nodejs.org/ (22.15+ recommended; FlickBit uses Node's system CA store for secure HTTPS connections on Windows and managed networks).
2. Create a TMDB account: https://www.themoviedb.org/signup . Open https://www.themoviedb.org/settings/api and request developer API access. Accept the API terms, then copy either the **API Key** (32 characters) or the **API Read Access Token**.
3. Extract this ZIP. Open the extracted folder in VS Code. Open Terminal > New Terminal.
4. Run `Copy-Item .env.example .env` in PowerShell. Open `.env`, enter your 32-character key after `TMDB_API_KEY=` or your longer access token after `TMDB_READ_TOKEN=` and save. Leave the other field blank. Keep it private. Do not put it in public/index.html or commit it.
5. Run `npm run check:tmdb` (or `npm.cmd run check:tmdb`) to verify your credential, then run `npm start` (if PowerShell blocks npm.ps1, use `npm.cmd start`). No npm install is required; this version uses built-in Node modules.
6. Open http://localhost:3000 and press Begin Screening. First daily generation may take a while. Do not open index.html directly.
7. To stop the server, press Ctrl+C. To test, run `npm test` or `npm.cmd test`.

## Supabase setup
1. Create a Supabase project, preferably in Singapore, with the Data API enabled.
2. Run `supabase/001_daily_storage.sql`, then `supabase/002_screenings.sql` in the SQL Editor.
3. Configure `FLICKBIT_STORAGE=supabase`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY` in `.env` and Render. The legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported.

Production requires Supabase. `FLICKBIT_STORAGE=local` is development-only. Existing database rows always win; uniqueness preserves the first daily challenge and validated answers are inserted independently. Screening sessions are stored separately and are not exposed to browser clients.

## How it works
- `game.mjs`: broad date-seeded templates, TMDB discover/search/details, typo matching, validation, rarity points.
- `server.mjs`: local HTTP server and API endpoints. Credentials remain server-side; `/api/version` reports the active storage mode.
- `storage.mjs`: modular local JSON and Supabase persistence providers. Database errors never silently fall back to local storage.
- `daily-service.mjs`: daily challenge loading/generation, compatible cache import, and independently persisted validated answers.
- `screening-service.mjs`: server-authoritative Daily and Free Screening sessions, deadlines, scoring, autocorrection confirmation, and stale-action protection.
- `session-store.mjs`: Supabase and local development session repositories.
- `public/index.html`: existing pixel cinema UI, 25-second timer, retries, share results.
- `data/YYYY-MM-DD-broad-v1.json`: development-only local cache. Compatible caches are imported only when Supabase has no row for that date; the first saved daily challenge remains authoritative.
- `game.test.mjs`: tests with simulated TMDB responses. No live token is needed for tests.
- `storage.test.mjs`: storage, migration, concurrency, and HTTP contract tests.
- `supabase/001_daily_storage.sql`: server-only schema for daily challenges and validated answers.
- `supabase/002_screenings.sql`: additive server-only schema for screening sessions.

## Broad questions (broad-v1)
- Daily mix: two release decades, two standalone genres, one original language, one genre + decade, and one optional actor/studio question. If a category cannot meet the minimum, a different broad question is used.
- Broad questions require at least 100 results reported by TMDB; optional actor/studio questions require 50. The first page must also contain at least 10 eligible examples. Counts are approximate catalog sizes, not a guarantee of perfect metadata or successful title matching for every film.
- Single-year and mixed-genre questions, and director questions, are no longer generated. Existing saved daily challenges remain playable and retain their original rules. To test the new generator immediately, stop the server and delete only today's data/YYYY-MM-DD.json (Singapore date), then restart. Do not do this if other players have already started today's challenge; wait until the next daily rollover instead.
- Existing players: retain `.env` and `data/`. Do not seed production from unrelated local data. Render filesystems are temporary, so Supabase is required for stable shared challenges.

## Game modes
- **Daily Screening** uses the shared Singapore-date challenge and permits one official attempt per anonymous browser guest per day. Reloading restores an unfinished session or completed result; a new Singapore date creates a new attempt.
- **Free Screening** creates seven freshly seeded broad questions each time a game begins, avoids the previous free prompt set where possible, and supports unlimited replays with a short start cooldown.
- Both modes use seven questions, 25-second server deadlines, unlimited incorrect attempts, TMDB validation, rarity scoring, and server-confirmed autocorrection. Scores and results are not accepted from the browser.
- `GET /api/screenings/player`, `POST /api/screenings/start`, and `POST /api/screenings/action` implement the session flow. The legacy `/api/daily` and `/api/answer` endpoints remain available for compatibility and do not modify official session scores.

## Scoring and limitations
Rarity is estimated from TMDB vote counts (20–100 points), not from actual FlickBit submissions. Cached exact answers are fast; unfamiliar titles use live TMDB search and details, with limited fuzzy matching. Misspellings outside the returned candidates and missing/incorrect TMDB metadata may still be rejected. The timer continues during lookup, but a submission made before expiry can finish checking afterwards. API/network failures are displayed separately; if time expires during a failure the round can still time out. No leaderboards, account system, anti-cheat, server-enforced timers, or public hosting are included. The server binds to 0.0.0.0 for Render compatibility; open http://localhost:3000 locally. For public deployment use shared persistent storage, rate limiting, server-managed sessions and timing, and appropriate hosting configuration. Live TMDB connectivity must be tested on your computer; the development environment could not resolve the TMDB hostname.

## v0.9 security and limits
Guest identity is an opaque HttpOnly cookie; only its SHA-256 hash is stored. Deleting cookies or using private browsing creates a new guest. Supabase RLS has no browser policies, and the backend uses only the server secret. This is not a verified-account or strong anti-cheat system.

## Credits
This product uses the TMDB API but is not endorsed or certified by TMDB. https://www.themoviedb.org
Before public release, include an approved TMDB logo in Credits using https://www.themoviedb.org/about/logos-attribution and follow the TMDB terms; the prototype includes the text attribution but not an approved logo. Non-commercial developer access requires attribution; contact TMDB about commercial use.
