# FlickBit v0.5.1 — TMDB edition

## Windows setup
1. Install Node.js 22 LTS or later from https://nodejs.org/ (22.13+ recommended).
2. Create a TMDB account: https://www.themoviedb.org/signup . Open https://www.themoviedb.org/settings/api and request developer API access. Accept the API terms, then copy either the **API Key** (32 characters) or the **API Read Access Token**.
3. Extract this ZIP. Open the extracted folder in VS Code. Open Terminal > New Terminal.
4. Run `Copy-Item .env.example .env` in PowerShell. Open `.env`, enter your 32-character key after `TMDB_API_KEY=` or your longer access token after `TMDB_READ_TOKEN=` and save. Leave the other field blank. Keep it private. Do not put it in public/index.html or commit it.
5. Run `npm run check:tmdb` (or `npm.cmd run check:tmdb`) to verify your credential, then run `npm start` (if PowerShell blocks npm.ps1, use `npm.cmd start`). No npm install is required; this version uses built-in Node modules.
6. Open http://localhost:3000 and press Begin Screening. First daily generation may take a while. Do not open index.html directly.
7. To stop the server, press Ctrl+C. To test, run `npm test` or `npm.cmd test`.

## How it works
- `game.mjs`: date-seeded templates, TMDB discover/search/details, typo matching, validation, rarity points.
- `server.mjs`: local HTTP server, daily cache and answer endpoints. Token remains on server.
- `public/index.html`: existing pixel cinema UI, 25-second timer, retries, share results.
- `data/YYYY-MM-DD.json`: generated on the first request after Singapore midnight; contains questions and cached answers. Keep this directory across restarts. Do not publish it. Yesterday's saved questions are excluded from today's generation when available. Older questions may repeat.
- `game.test.mjs`: tests with simulated TMDB responses. No live token is needed for tests.

## Scoring and limitations
Rarity is estimated from TMDB vote counts (20–100 points), not from actual FlickBit submissions. Cached exact answers are fast; unfamiliar titles use live TMDB search and details, with limited fuzzy matching. Misspellings outside the returned candidates and missing/incorrect TMDB metadata may still be rejected. The timer continues during lookup, but a submission made before expiry can finish checking afterwards. API/network failures are displayed separately; if time expires during a failure the round can still time out. No leaderboards, account system, anti-cheat, server-enforced timers, or public hosting are included. The server listens on localhost only. For public deployment use shared persistent storage, rate limiting, server-managed sessions and timing, and appropriate hosting configuration. Live TMDB connectivity must be tested on your computer; the development environment could not resolve the TMDB hostname.

## Credits
This product uses the TMDB API but is not endorsed or certified by TMDB. https://www.themoviedb.org
Before public release, include an approved TMDB logo in Credits using https://www.themoviedb.org/about/logos-attribution and follow the TMDB terms; the prototype includes the text attribution but not an approved logo. Non-commercial developer access requires attribution; contact TMDB about commercial use.
