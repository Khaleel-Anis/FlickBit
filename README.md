# FlickBit v0.6.1 — TMDB edition

## Windows setup
1. Install Node.js 22 LTS or later from https://nodejs.org/ (22.15+ recommended; FlickBit uses Node's system CA store for secure HTTPS connections on Windows and managed networks).
2. Create a TMDB account: https://www.themoviedb.org/signup . Open https://www.themoviedb.org/settings/api and request developer API access. Accept the API terms, then copy either the **API Key** (32 characters) or the **API Read Access Token**.
3. Extract this ZIP. Open the extracted folder in VS Code. Open Terminal > New Terminal.
4. Run `Copy-Item .env.example .env` in PowerShell. Open `.env`, enter your 32-character key after `TMDB_API_KEY=` or your longer access token after `TMDB_READ_TOKEN=` and save. Leave the other field blank. Keep it private. Do not put it in public/index.html or commit it.
5. Run `npm run check:tmdb` (or `npm.cmd run check:tmdb`) to verify your credential, then run `npm start` (if PowerShell blocks npm.ps1, use `npm.cmd start`). No npm install is required; this version uses built-in Node modules.
6. Open http://localhost:3000 and press Begin Screening. First daily generation may take a while. Do not open index.html directly.
7. To stop the server, press Ctrl+C. To test, run `npm test` or `npm.cmd test`.

## How it works
- `game.mjs`: broad date-seeded templates, TMDB discover/search/details, typo matching, validation, rarity points.
- `server.mjs`: local HTTP server, daily cache and answer endpoints. Token remains on server.
- `public/index.html`: existing pixel cinema UI, 25-second timer, retries, share results.
- `data/YYYY-MM-DD.json`: generated on the first request after Singapore midnight; contains questions and cached answers. Keep this directory across restarts. Do not publish it. Yesterday's saved questions are excluded from today's generation when available. Older questions may repeat.
- `game.test.mjs`: tests with simulated TMDB responses. No live token is needed for tests.

## Broad questions (v0.6.1)
- Daily mix: two release decades, two standalone genres, one original language, one genre + decade, and one optional actor/studio question. If a category cannot meet the minimum, a different broad question is used.
- Broad questions require at least 100 results reported by TMDB; optional actor/studio questions require 50. The first page must also contain at least 10 eligible examples. Counts are approximate catalog sizes, not a guarantee of perfect metadata or successful title matching for every film.
- Single-year and mixed-genre questions, and director questions, are no longer generated. Existing saved daily challenges remain playable and retain their original rules. To test the new generator immediately, stop the server and delete only today's data/YYYY-MM-DD.json (Singapore date), then restart. Do not do this if other players have already started today's challenge; wait until the next daily rollover instead.
- Existing players: replace game.mjs for the gameplay change; retain .env and data/. For the full release replace the project files but do not overwrite your private configuration or saved challenges. If already hosted, commit and push the changed files. Render free filesystems are temporary; shared persistent storage is still recommended.

## Scoring and limitations
Rarity is estimated from TMDB vote counts (20–100 points), not from actual FlickBit submissions. Cached exact answers are fast; unfamiliar titles use live TMDB search and details, with limited fuzzy matching. Misspellings outside the returned candidates and missing/incorrect TMDB metadata may still be rejected. The timer continues during lookup, but a submission made before expiry can finish checking afterwards. API/network failures are displayed separately; if time expires during a failure the round can still time out. No leaderboards, account system, anti-cheat, server-enforced timers, or public hosting are included. The server binds to 0.0.0.0 for Render compatibility; open http://localhost:3000 locally. For public deployment use shared persistent storage, rate limiting, server-managed sessions and timing, and appropriate hosting configuration. Live TMDB connectivity must be tested on your computer; the development environment could not resolve the TMDB hostname.

## Credits
This product uses the TMDB API but is not endorsed or certified by TMDB. https://www.themoviedb.org
Before public release, include an approved TMDB logo in Credits using https://www.themoviedb.org/about/logos-attribution and follow the TMDB terms; the prototype includes the text attribution but not an approved logo. Non-commercial developer access requires attribution; contact TMDB about commercial use.
