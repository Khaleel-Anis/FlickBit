# AGENTS.md

## Project overview

FlickBit is a daily movie trivia game inspired by Krillion. It is a small, dependency-free Node.js application with a retro pixelated cinema presentation and a TMDB-backed question and answer system.

The product goal is to make questions broad and accessible: players should have many valid movies to choose from, while scoring rewards obscure answers rather than making the question itself unnecessarily difficult.

## Product requirements and invariants

- The game presents exactly seven questions per daily screening.
- The daily set is deterministic for a date and shared by all players using that server's saved challenge.
- Singapore time (`Asia/Singapore`) defines the daily rollover. Do not replace this with the host machine's local timezone.
- Each question has a 25-second round timer. Players may submit unlimited incorrect attempts until the round ends.
- Minor spelling, punctuation, article, accent, and title-format differences are handled where TMDB data supports the match. Harmless case, punctuation and accent differences are accepted immediately; substantive corrections are offered in the answer field and must be confirmed by another submission before the round deadline. Corrections do not reduce points.
- The first accepted answer (confirmed if a correction is offered) ends the round and awards points. Skipping or timing out awards zero.
- Rarity is currently estimated from TMDB `vote_count`: 20, 40, 60, 80, or 100 points. This is not yet player-based rarity.
- Credentials must remain server-side. Never put TMDB keys or tokens in `public/index.html`, API responses, saved challenge files, logs, commits, or client-side JavaScript.
- Preserve existing gameplay and API behavior when adding features unless the change explicitly updates the product contract.
- Run `npm test` after code changes.

## Repository map

- `game.mjs` — Core domain logic. Contains Singapore date calculation, deterministic date seeding, TMDB client creation, question generation, rule matching, rarity points, title normalization/fuzzy matching, and answer validation.
- `server.mjs` — Node HTTP server. Loads environment credentials, exposes the API, reports storage mode, serves `public/index.html`, and binds to `0.0.0.0` for Render.
- `storage.mjs` — Modular local JSON and Supabase persistence providers. Local JSON is development-only; production requires Supabase and database errors fail closed.
- `daily-service.mjs` — Daily challenge loading/generation, compatible cache import, and independently persisted validated answers.
- `screening-service.mjs` — Server-authoritative Daily and Free Screening sessions, deadlines, validation, autocorrection confirmation, scoring, and compare-and-swap updates.
- `session-store.mjs` — Supabase and development-memory repositories for guest screening sessions.
- `public/index.html` — Single-file frontend containing the animated pixel-art canvas world, inline CSS HUD overlays, and browser JavaScript. It controls the start, play, timer, feedback, score, end-credit, and share-result screens.
- `game.test.mjs` — Node built-in test suite. Uses simulated TMDB responses; live credentials are not required.
- `storage.test.mjs` — Storage, migration, concurrency, and HTTP contract tests.
- `screening.test.mjs` — Screening mode, deadline, guest isolation, duplicate submission, session restore, and HTTP tests.
- `supabase/001_daily_storage.sql` — Server-only Supabase schema for immutable daily challenges and validated answers.
- `supabase/002_screenings.sql` — Additive server-only schema for guest-owned screening sessions.
- `check-tmdb.mjs` — Credential/connectivity smoke check against TMDB movie 11.
- `data/YYYY-MM-DD-broad-v1.json` — Runtime-generated daily challenge cache. It contains question rules and cached answer candidates. Treat it as runtime state, not source code; do not publish credentials or rely on it for application logic.
- `README.md` — Local setup, current gameplay notes, TMDB attribution guidance, and known limitations.
- `README-update.md` — Release/deployment notes for the current broad-v1 Render cache behavior.
- `package.json` — Node engine and scripts. There are currently no third-party npm dependencies.

## Runtime architecture

### Server and API

`server.mjs` creates a native `node:http` server and uses the following routes. Local JSON is development-only; production/Render requires Supabase and database outages never trigger local fallback.

- `GET /` — Reads `public/index.html`, replaces the demo label with the current server version, and returns the page.
- `GET /api/version` — Returns application/question versions, Singapore date, and the optional Render commit identifier.
- `GET /api/daily` — Loads or creates today's challenge and returns only question IDs, categories, and prompts to the browser. Rules and answer caches stay server-side.
- `POST /api/answer` — Accepts a date, question ID, and answer; validates the date window, validates against the stored rule, saves newly discovered valid answers, and returns acceptance/points/canonical title or an error message.
- `GET /api/screenings/player` — Establishes an opaque HttpOnly guest cookie.
- `POST /api/screenings/start` — Starts or restores a Daily or Free Screening using a client request UUID.
- `POST /api/screenings/action` — Applies server-authoritative answer, skip, timeout, next, or status actions with revision checks.

The daily flow is concurrency-safe within one process through `pending` promises. Supabase uniqueness preserves the first saved challenge across processes. Compatible local broad-v1 caches can be imported only when a Supabase row is absent; validated answers are inserted independently with unique movie IDs. Official screening sessions are stored separately in `screening_sessions`; daily sessions are unique per guest/date and updates use revision compare-and-swap so duplicate or stale actions cannot award points twice.

Daily Screening uses the saved broad-v1 challenge and permits one official attempt per opaque guest cookie per Singapore date. Unfinished and completed daily sessions restore after reload. Free Screening generates seven newly seeded questions per request, blocks the previous free prompt set where possible, and permits unlimited games subject to the short start cooldown. Both modes keep seven rounds and 25-second server deadlines.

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

Answers consider cached examples and live TMDB search candidates with the same deterministic selection logic. Matching normalizes case, accents, punctuation, ampersands, articles, and small edit-distance typos, while numeric differences are guarded against. Candidates are filtered by the current question rule first, then exact normalized title matches outrank fuzzy matches; ties use highest TMDB `vote_count`, then lowest TMDB movie ID. A candidate must satisfy both title matching and the question rule. Valid uncached answers are appended to that question's cached answer list. Duplicate titles are accepted using the selected candidate rather than rejected as ambiguous, and multiple titles alone never require autocorrection confirmation.

`points()` maps TMDB vote counts to the current rarity tiers:

| TMDB vote count | Points |
| ---: | ---: |
| 10,000+ | 20 |
| 3,000–9,999 | 40 |
| 700–2,999 | 60 |
| 100–699 | 80 |
| under 100 | 100 |

Do not move answer validation into the browser: the browser must not receive rules, cached answer lists, or TMDB credentials.

Screening answer validation is server-authoritatively timed. Before awaiting TMDB, the service reserves validation with the session revision/CAS and persists the round's remaining milliseconds. While the reservation is active, the public session reports `validating: true` and the preserved `remainingMs`; correct answers submitted before the reservation are accepted even if the original wall-clock deadline passes during lookup. Incorrect answers, autocorrection suggestions, and validation/API failures clear the reservation and resume from the preserved time. Abandoned reservations recover after the bounded validation timeout; stale completions cannot change the session after recovery.

### Frontend — Beneath the Theatre (v0.9.2)

The frontend is self-contained in `public/index.html`. The approved theatre room images and Digger pose sprites are embedded as data URLs, so the existing server does not need static asset routes. Do not replace the artwork with procedural terrain or generic geometric sprites.

- Full-screen canvas with HTML/CSS HUD overlays; no ordinary gameplay page scrolling. Keep the burgundy, cream, amber and dark cinema palette and simple retro pixel-art look.
- Digger is a small suited cowboy with a burgundy hat, bolo tie, gold buckle and shovel, an unofficial homage to the film *Digger*. Use the supplied original artwork, not extracted film assets.
- The world is a continuous vertical cross-section of a movie theatre, not a generic mine. Digger begins in the lobby and digs down through its older basement rooms. The progression is a stylised homage to filmmaking technology, not a strict historical timeline.
- Depth equals cumulative score (1 point = 1 metre, maximum 700m). The seven milestones are 0m Modern Lobby, 100m Digital Basement, 200m Analogue Room, 300m Projection Floor, 400m Golden Age, 500m Silent Era, and 600m Birth of Cinema.
- Keep the camera following Digger and gradually revealing lower floors; maintain a world-aligned depth ruler and proportional motion. Rarer answers move farther. Shovelling, falling, blinking, celebration, and debris are presentation effects. Do not start the next 25-second timer until the animation has finished and the player continues.
- Correct-answer descent uses a five-part presentation sequence: wind-up, shovel impact, crack/debris burst, breakthrough/drop, and landing/recovery. The opening is created at impact with jagged edges and stronger rarity-scaled dust/rock particles; impact includes a subtle canvas shake and the camera follows after a short delay. This is presentation-only: scoring, depth, answer locking, and timer behavior remain server/game-flow controlled.
- Use compact top HUD (depth, score, seven scene markers), floating question, bottom answer controls, circular countdown and DIG button. Preserve the separate accessible skip control and desktop/mobile layout.
- Autocorrect: use the existing `/api/answer` response (`accepted`, `canonical`, `corrected`, `points`). If a substantive correction is returned, show original → canonical title, fill the input, and wait for Enter/DIG confirmation or editing. No points or movement until confirmation. Keep the original deadline; timeout/skip/new round clears the suggestion. Case, accents and punctuation alone do not require confirmation. Validation still happens server-side; the frontend holds the previously validated response only for that round.
- Incorrect answers permit retries without penalty. Keep the seven-question summary, depth reached, replay and clipboard sharing. Retain creator credit, TMDB attribution and unofficial homage acknowledgement.
- The production HTML must use the existing server endpoints. The separate offline preview is only for visual testing and must never be deployed as `public/index.html`.
- The v0.9 patch adds Daily Screening and Free Screening menu controls, next-daily countdown, Play Again for Free, Return to Lobby, server-session restoration, and server-managed round actions. It must not replace or alter the embedded art, sprites, terrain, camera, excavation animation, or renderer.

Keep accessibility behavior intact: semantic headings/labels, live regions, visible focus styles and keyboard focus transitions. Respect reduced-motion preferences.

## Environment and security

Required local configuration is supplied through an uncommitted `.env` file. Use one of:

- `TMDB_API_KEY` for a 32-character v3 API key.
- `TMDB_READ_TOKEN` for a TMDB read access token.

The TMDB client sends v3 keys as a query parameter and longer tokens as an `Authorization: Bearer` header. Error messages intentionally avoid exposing credentials. Keep `.env`, tokens, and generated `data/` files out of public repositories and deployment logs.

For v0.9.2 production, configure `FLICKBIT_STORAGE=supabase`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`), run `supabase/001_daily_storage.sql` and then `supabase/002_screenings.sql`. `GET /api/version` includes `storage`; screening state and results remain server-side.

## Commands

Run these from the repository root with Node.js 22.15 or later:

```powershell
npm test
npm start
npm run check:tmdb
```

No `npm install` is currently needed because the project uses only Node built-ins. The start and TMDB check scripts use Node's `--use-system-ca` mode so Windows and managed-network root certificates are trusted without disabling TLS verification. Open the running app through `http://localhost:3000`; do not open `public/index.html` directly because it needs the API server.

## Development workflow

1. Read `README.md`, this file, and the relevant implementation/tests before changing behavior.
2. Keep changes focused and preserve the existing API and frontend contracts.
3. Add or update tests in `game.test.mjs` for generation, rule matching, validation, scoring, time-zone, or credential behavior.
4. Run `npm test` after every implementation change. Use `npm run check:tmdb` only when a real local credential is configured and live TMDB access is intended. Exercise both screening modes when changing session behavior.
5. Do not commit secrets, generated challenge data, or temporary files. `.gitignore` covers `.env`, `data/*.json`, and `data/*.tmp`.
6. For Render changes, verify `/api/version` reports `0.9.2` and `storage: supabase`, apply migration 002, then verify both screening APIs and session restoration.
7. Do not deploy automatically. Run local syntax/tests and, when useful, a local browser smoke test at `http://localhost:3000`; leave deployment to the project owner.

## Deployment

The backend is hosted on Render through GitHub. The start command is `npm start`; Render supplies `PORT`, and the server listens on `0.0.0.0`. Configure TMDB credentials as Render environment variables, never in GitHub or frontend files. A deployment should be checked through `/api/version` and `/api/daily`, and the seven returned prompts should be confirmed before release.

## Future roadmap

The code should leave room for, but should not prematurely implement, these planned features:

- Player authentication, stronger anti-cheat, leaderboards, player-based rarity, and retention cleanup remain future work. Anonymous identity is cookie-based and is not a verified account.
- Actual player-based rarity scoring instead of TMDB vote-count estimates.
- Daily leaderboards, streaks, and player statistics.
- Movie poster reveals.
- One official scored attempt per player per day.

When these arrive, keep question generation/validation rules separate from persistence and session/account concerns, preserve server-side credential handling, and add migration/backward-compatibility coverage for saved challenges.

