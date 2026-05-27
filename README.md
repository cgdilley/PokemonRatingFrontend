# Frontend

Vanilla HTML + CSS + ES-module JS. No build step. Two pages:

- `index.html` — main comparison page. Fetches a prompt, renders it, captures
  the user's response plus optional criteria weights, POSTs to `/vote`, and
  immediately requests the next prompt.
- `stats.html` — stats page. Reads precomputed leaderboards from `/stats` and
  renders a per-category leaderboard table.

## Files

- `index.html`, `stats.html` — page shells. Each loads `js/config.js` first,
  then a single entry-point module (`js/main.js` or `js/stats.js`) with
  `type="module"`.
- `css/styles.css` — shared styling.
- `js/config.js` — sets `window.API_BASE`. Edited / replaced per deploy.
- `js/api.js` — wraps `GET /prompt`, `POST /vote`, `GET /stats`. Reads
  `window.API_BASE` and injects the anonymous `client_id` on submits.
- `js/client-id.js` — persists a UUID v4 in `localStorage` under
  `sprelf.rating.clientId`. Used purely as lightweight identity.
- `js/sprites.js` — builds Pokémon sprite URLs from `nat_dex_number` using
  the public PokeAPI sprite mirror on GitHub.
- `js/criteria.js` — interactive SVG pentagon (5 axes: cuteness, coolness,
  nostalgia, iconicity, competitive). Exposes `mountCriteria(root)` and
  `getWeights()` / `reset()`.
- `js/prompt.js` — renders a backend prompt payload. Dispatches on
  `prompt.__name` (the AbstractJSONModel discriminator) to choose a layout:
  1v1, multi-select, ranking, single-metric, goofy. Returns a typed
  `Response` payload on submit.
- `js/main.js` — comparison page bootstrap: ensures the client id, fetches
  the first prompt (with a cold-start loading state), mounts the criteria
  control, wires the submit button, and loops.
- `js/stats.js` — stats page: category selector, fetch+render leaderboard.

## API contract

All payloads use the `SprelfJSON.AbstractJSONModel` `__name` discriminator
for polymorphic fields:

- `GET /prompt` → `Prompt` (`OneVOnePrompt`, `MultiSelectPrompt`,
  `RankingPrompt`, `SingleMetricPrompt`, or any `GoofyPrompt` subclass).
- `POST /vote` body → `VoteSubmission` (prompt echoed back, response,
  optional criteria, `client_id`).
- `GET /stats?category=...` → `Leaderboard` (rows sorted by rank).

Pokémon are always referenced by `name_id` (the canonical Showdown-style
identifier assigned by the backend). The frontend never invents Pokémon
data; everything it shows comes from the prompt payload.
