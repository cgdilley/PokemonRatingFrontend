/*
 * Stats-page logic.
 *
 * Loads precomputed leaderboards from the backend's /stats endpoint and
 * renders them as a simple table.  The backend returns rows already
 * sorted by rank, so this module does not re-sort — it only formats and
 * displays.
 *
 * The category selector mirrors the backend RatingCategory enum
 * (global + the five criteria axes).  Changing the selector triggers a
 * fresh fetch; results are not cached because leaderboards are cheap to
 * read and the user expects to see fresh data when they switch tabs.
 */

import { fetchStats, ApiError } from "./api.js";

const selectEl = document.getElementById("category");
const rootEl = document.getElementById("leaderboard-root");
const metaEl = document.getElementById("stats-meta");

async function load(category) {
    rootEl.replaceChildren(loadingNode("Loading leaderboard…"));
    metaEl.textContent = "";
    try {
        const board = await fetchStats(category);
        render(board);
    } catch (e) {
        showError(e);
    }
}

function render(board) {
    const rows = Array.isArray(board.rows) ? board.rows : [];
    if (rows.length === 0) {
        rootEl.replaceChildren(emptyNode("No data yet for this category."));
        return;
    }

    const table = document.createElement("table");
    table.className = "leaderboard";

    const thead = document.createElement("thead");
    thead.appendChild(rowEl("th", ["#", "Pokémon", "ELO", "Glicko", "Samples"]));
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of rows) {
        tbody.appendChild(rowEl("td", [
            String(r.rank),
            r.pokemon_name_id,
            formatRating(r.elo),
            formatGlicko(r.glicko_rating, r.glicko_rd),
            String(r.sample_size ?? 0),
        ]));
    }
    table.appendChild(tbody);

    rootEl.replaceChildren(table);

    const computedAt = board.computed_at ? ` · computed ${board.computed_at}` : "";
    const total = board.total_events ?? 0;
    metaEl.textContent = `${rows.length} entries · ${total} events${computedAt}`;
}

function rowEl(cellTag, cells) {
    const tr = document.createElement("tr");
    for (const text of cells) {
        const td = document.createElement(cellTag);
        td.textContent = text;
        tr.appendChild(td);
    }
    return tr;
}

function formatRating(v) {
    if (v === null || v === undefined) return "—";
    return Number(v).toFixed(0);
}

function formatGlicko(rating, rd) {
    if (rating === null || rating === undefined) return "—";
    if (rd === null || rd === undefined) return Number(rating).toFixed(0);
    return `${Number(rating).toFixed(0)} ± ${Number(rd).toFixed(0)}`;
}

function loadingNode(text) {
    const p = document.createElement("p");
    p.className = "loading";
    p.textContent = text;
    return p;
}

function emptyNode(text) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = text;
    return p;
}

function showError(err) {
    const p = document.createElement("p");
    p.className = "status error";
    if (err instanceof ApiError) {
        p.textContent = `Could not load stats (${err.code}${
            err.status ? ` ${err.status}` : ""
        }): ${err.message}`;
    } else {
        p.textContent = `Could not load stats: ${err && err.message ? err.message : err}`;
    }
    rootEl.replaceChildren(p);
}

selectEl.addEventListener("change", () => load(selectEl.value));
load(selectEl.value);
