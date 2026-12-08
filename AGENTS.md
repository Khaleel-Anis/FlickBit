# AGENTS.md

## Project overview

FlickBit is a daily movie trivia game inspired by Krillion. It is a small, dependency-free Node.js application with a retro pixelated cinema presentation and a TMDB-backed question and answer system.

The product goal is to make questions broad and accessible: players should have many valid movies to choose from, while scoring rewards obscure answers rather than making the question itself unnecessarily difficult.

## Product requirements and invariants

- The game presents exactly seven questions per daily screening.
- The daily set is deterministic for a date and shared by all players using that server's saved challenge.
- Singapore time (`Asia/Singapore`) defines the daily rollover. Do not replace this with the host machine's local timezone.
- Each question has a 25-second round timer. Players may submit unlimited incorrect attempts until the round ends.
- Minor spelling, punctuation, article, accent, and title-format differences are handled automatically where TMDB data supports the match. A corrected title does not lose points.
- The first accepted answer ends the round and awards points. Skipping or timing out awards zero.
- Rarity is currently estimated from TMDB `vote_count`: 20, 40, 60, 80, or 100 points. This is not yet player-based rarity.
- Credentials must remain server-side. Never put TMDB keys or tokens in `public/index.html`, API responses, saved challenge files, logs, commits, or client-side JavaScript.
- Preserve existing gameplay and API behavior when adding features unless the change explicitly updates the product contract.
- Run `npm test` after code changes.

## Repository map

- `game.mjs` — Core domain logic. Contains Singapore date calculation, deterministic date seeding, TMDB client creation, question generation, rule matching, rarity points, title normalization/fuzzy matching, and answer validation.
- `server.mjs` — Node HTTP server. Loads environment credentials, owns the daily cache, exposes the API, serves `public/index.html`, and binds to `0.0.0.0` for Render.
- `public/index.html` — Single-file frontend containing the animated pixel-art canvas world, inline CSS HUD overlays, and browser JavaScript. It controls the start, play, timer, feedback, score, end-credit, and share-result screens.
- `game.test.mjs` — Node built-in test suite. Uses simulated TMDB responses; live credentials are not required.
- `check-tmdb.mjs` — Credential/connectivity smoke check against TMDB movie 11.
- `data/YYYY-MM-DD-broad-v1.json` — Runtime-generated daily challenge cache. It contains question rules and cached answer candidates. Treat it as runtime state, not source code; do not publish credentials or rely on it for application logic.
- `README.md` — Local setup, current gameplay notes, TMDB attribution guidance, and known limitations.
- `README-update.md` — Release/deployment notes for the current broad-v1 Render cache behavior.
- `package.json` — Node engine and scripts. There are currently no third-party npm dependencies.

## Runtime architecture

### Server and API

`server.mjs` creates a native `node:http` server and uses the following routes:

- `GET /` — Reads `public/index.html`, replaces the demo label with the current server version, and returns the page.
- `GET /api/version` — Returns application/question versions, Singapore date, and the optional Render commit identifier.
- `GET /api/daily` — Loads or creates today's challenge and returns only question IDs, categories, and prompts to the browser. Rules and answer caches stay server-side.
- `POST /api/answer` — Accepts a date, question ID, and answer; validates the date window, validates against the stored rule, saves newly discovered valid answers, and returns acceptance/points/canonical title or an error message.

The daily flow is concurrency-safe within one process through `pending` promises. The in-memory cache avoids repeated reads, while atomic temp-file-plus-rename saves reduce the risk of partially written challenge files. The filesystem is not durable on all Render plans, so persistent storage is still required for stable shared daily challenges across restarts.

### Question generation

`generateDaily` uses a SHA-256-derived deterministic pseudo-random stream from the date. The current broad-v1 mix targets:

- Two release-decade questions.
- Two standalone genre questions.
- One original-language question.
- One genre-plus-decade question.
- One optional actor or production-company question, falling back to another broad question when the catalogue is too small.

TMDB discovery filters are used to select candidates. Broad templates require a sufficiently large reported `total_results` and at least ten returned eligible examples; optional person/company templates use a smaller threshold. The previous day's prompts are blocked when available, and generated prompts must be unique within the day.

Question rules currently include `period`, `genre`, `language`, `decade`, `actor`, and `studio`. Legacy `year`, `releaseDecade`, and `genres` rules remain matchable so existing saved challenges can continue to be played. Do not remove legacy rule support without a migration plan.

### Answer validation and scoring

Answers first check cached examples, then use TMDB search and limited detail lookups for uncached titles. Matching normalizes case, accents, punctuation, ampersands, articles, and small edit-distance typos, while numeric differences are guarded against. A candidate must satisfy both title matching and the question rule. Valid uncached answers are appended to that question's cached answer list.

`points()` maps TMDB vote counts to the current rarity tiers:

| TMDB vote count | Points |
| ---: | ---: |
| 10,000+ | 20 |
| 3,000–9,999 | 40 |
| 700–2,999 | 60 |
| 100–699 | 80 |
| under 100 | 100 |

Do not move answer validation into the browser: the browser must not receive rules, cached answer lists, or TMDB credentials.

### Frontend

The UI is intentionally self-contained in `public/index.html`:

- Full-screen canvas world (`100vw` × `100dvh`) with HTML/CSS overlays for accessible controls; normal gameplay must not scroll the page.
- Dark plum/gold/red palette, monospace typography, CRT scanlines, vignette, atmospheric lighting, and compact arcade-style HUD.
- Seven progress markers, 25-second countdown, progress bar, input form, submit/skip actions, feedback, score/rank, end summary, and clipboard sharing.
- The Digger's Cut progression presents an original 16-bit suited cowboy character with a cowboy hat, bolo tie, oversized formal suit, large buckle, stocky silhouette, and shovel. It is not a hard-hat miner design.
- The canvas world is a continuous vertical surface-to-core environment. It starts beside a small cinema with western sunset and distant mountain silhouettes, then transitions through irregular dirt, rocks, caverns, roots, fossils, film reels, VHS tapes, clapperboards, projectors, and glowing Cinema Core artefacts. Avoid replacing it with repetitive straight bands or large empty colour blocks.
- Cumulative score is depth: one point equals one metre, capped at 700m. Milestones are 0m The Surface, 100m Blockbuster Territory, 200m Cinephile Territory, 300m The Film Archive, 400m Cult Cinema, 500m The Forgotten Films, and 600m The Cinema Core.
- The player character is deliberately small relative to the world and is drawn as original pixel art on the canvas. It has a cowboy hat, oversized formal suit, bolo tie, large belt buckle, stocky silhouette, and shovel; it must not become a generic hard-hat miner.
- The canvas render loop uses `requestAnimationFrame` for camera movement, parallax, particles, lighting, and character animation. Character states include idle, falling, digging, shovel swing/impact, and celebration.
- A correct answer triggers a camera-following digging animation whose duration and visible travel scale with the awarded rarity points. Dirt particles, shovel impacts, depth markers, territory feedback, and a celebratory shovel dance are presentation-only effects.
- The next question's timer does not start until digging finishes. Incorrect answers, skips, and timeouts never move the character backward.
- The question is shown in a small upper-middle floating overlay. The answer field, compact circular countdown, thin timer bar, and DIG button live at the bottom centre; the skip control remains small and accessible.
- The page receives only the public daily prompt metadata and submits answers to the server. The canvas never owns answer validation or credentials.
- The creator credit and a subtle unofficial fan-made homage acknowledgement are displayed in the footer. Do not use ripped movie artwork or imply official endorsement.

Keep accessibility behavior intact: use semantic headings/labels, preserve `role="status"` live regions, retain keyboard focus transitions, and keep visible focus styles.

## Environment and security

Required local configuration is supplied through an uncommitted `.env` file. Use one of:

- `TMDB_API_KEY` for a 32-character v3 API key.
- `TMDB_READ_TOKEN` for a TMDB read access token.

The TMDB client sends v3 keys as a query parameter and longer tokens as an `Authorization: Bearer` header. Error messages intentionally avoid exposing credentials. Keep `.env`, tokens, and generated `data/` files out of public repositories and deployment logs.

## Commands

Run these from the repository root with Node.js 22 or later:

```powershell
npm test
npm start
npm run check:tmdb
```

No `npm install` is currently needed because the project uses only Node built-ins. Open the running app through `http://localhost:3000`; do not open `public/index.html` directly because it needs the API server.

## Development workflow

1. Read `README.md`, this file, and the relevant implementation/tests before changing behavior.
2. Keep changes focused and preserve the existing API and frontend contracts.
3. Add or update tests in `game.test.mjs` for generation, rule matching, validation, scoring, time-zone, or credential behavior.
4. Run `npm test` after every implementation change. Use `npm run check:tmdb` only when a real local credential is configured and live TMDB access is intended.
5. Do not commit secrets, generated challenge data, or temporary files.
6. For Render changes, verify `/api/version`, `/api/daily`, and the deployed environment configuration after deployment. Render's ephemeral filesystem means a durable shared store is needed for production-grade persistence.
7. Do not deploy automatically. Run local syntax/tests and, when useful, a local browser smoke test at `http://localhost:3000`; leave deployment to the project owner.

## Deployment

The backend is hosted on Render through GitHub. The start command is `npm start`; Render supplies `PORT`, and the server listens on `0.0.0.0`. Configure TMDB credentials as Render environment variables, never in GitHub or frontend files. A deployment should be checked through `/api/version` and `/api/daily`, and the seven returned prompts should be confirmed before release.

## Future roadmap

The code should leave room for, but should not prematurely implement, these planned features:

- Supabase database integration for durable shared challenge/player data.
- Actual player-based rarity scoring instead of TMDB vote-count estimates.
- Daily leaderboards, streaks, and player statistics.
- Movie poster reveals.
- One official scored attempt per player per day.

When these arrive, keep question generation/validation rules separate from persistence and session/account concerns, preserve server-side credential handling, and add migration/backward-compatibility coverage for saved challenges.

