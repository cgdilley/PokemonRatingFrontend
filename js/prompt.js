/*
 * Prompt rendering and response collection.
 *
 * Dispatches on the backend Prompt subclass (identified by the
 * AbstractJSONModel `__name` discriminator) to render one of five
 * layouts: 1v1, multi-select, ranking, single-metric, or goofy.  Each
 * layout collects the user's input locally and exposes a single
 * `buildResponse()` function that produces the matching backend
 * Response payload (also tagged with `__name`) ready for /vote.
 *
 * The renderer is intentionally state-light: nothing leaks across
 * prompts.  `renderPrompt(prompt, rootEl, { onValidityChange })` mounts
 * the new prompt into `rootEl`, replacing any prior content, and calls
 * `onValidityChange(isValid)` whenever the response becomes complete or
 * incomplete (so main.js can enable/disable the Submit button).
 */

import { spriteUrl } from "./sprites.js";

const PROMPT_TYPES = {
    OneVOnePrompt: renderOneVOne,
    MultiSelectPrompt: renderMultiSelect,
    RankingPrompt: renderRanking,
    SingleMetricPrompt: renderSingleMetric,
    // Goofy prompts dispatch by the concrete subclass name on the wire;
    // every concrete goofy subclass should be registered here.  The
    // current backend ships one example (FavoriteTypeGoofyPrompt); add
    // more entries below as new goofy subclasses arrive.
    FavoriteTypeGoofyPrompt: renderFavoriteTypeGoofy,
};

/**
 * Render `prompt` into `rootEl`, replacing its contents.  Returns a
 * controller object with a `buildResponse()` method (returns the
 * matching backend Response payload, or null if the response is not yet
 * complete).
 *
 * Calls onValidityChange(true/false) whenever validity changes, so the
 * page can enable/disable the Submit button.
 */
export function renderPrompt(prompt, rootEl, { onValidityChange = () => {} } = {}) {
    const name = prompt && prompt.__name;
    const renderer = PROMPT_TYPES[name];
    if (!renderer) {
        rootEl.replaceChildren(textBlock(`Unsupported prompt type: ${name}`, "error"));
        return { buildResponse: () => null };
    }
    rootEl.replaceChildren();
    return renderer(prompt, rootEl, onValidityChange);
}

//
// Shared building blocks
//

function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === "class") node.className = v;
        else if (k === "dataset") {
            for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
        } else if (k.startsWith("on") && typeof v === "function") {
            node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v !== null && v !== undefined) {
            node.setAttribute(k, String(v));
        }
    }
    for (const child of children) {
        if (child == null) continue;
        node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
}

function textBlock(message, cls = "") {
    return el("p", { class: cls }, message);
}

function pokemonTile(display, { onClick = null, draggable = false } = {}) {
    const img = el("img", {
        class: "pokemon-sprite",
        src: spriteUrl(display),
        alt: display.display_name,
        loading: "lazy",
    });
    const tile = el(
        "button",
        {
            type: "button",
            class: "pokemon-tile",
            dataset: { nameId: display.name_id },
            "aria-pressed": "false",
        },
        img,
        el("span", { class: "pokemon-name" }, display.display_name),
    );
    if (draggable) {
        tile.setAttribute("draggable", "true");
    }
    if (onClick) tile.addEventListener("click", onClick);
    return tile;
}

function questionHeader(text) {
    return el("h2", { class: "prompt-question" }, text);
}

//
// 1v1
//

function renderOneVOne(prompt, rootEl, onValidityChange) {
    let chosen = null;
    const tiles = [];

    function setChosen(nameId) {
        chosen = nameId;
        for (const tile of tiles) {
            const isChosen = tile.dataset.nameId === nameId;
            tile.classList.toggle("selected", isChosen);
            tile.setAttribute("aria-pressed", isChosen ? "true" : "false");
        }
        onValidityChange(true);
    }

    const grid = el("div", { class: "pokemon-grid grid-2" });
    for (const p of prompt.pokemon) {
        const tile = pokemonTile(p, { onClick: () => setChosen(p.name_id) });
        tiles.push(tile);
        grid.appendChild(tile);
    }

    rootEl.appendChild(questionHeader("Which do you prefer?"));
    rootEl.appendChild(grid);

    return {
        buildResponse: () => (chosen ? { __name: "OneVOneResponse", chosen } : null),
    };
}

//
// Multi-select
//

function renderMultiSelect(prompt, rootEl, onValidityChange) {
    const selected = new Set();
    const tiles = [];

    function updateValidity() {
        // Backend enforces at least min_selected and no more than
        // max_selected (or len-1).  Mirror that here so Submit is
        // accurate without an extra round-trip.
        const total = prompt.pokemon.length;
        const min = prompt.min_selected ?? 1;
        const max = prompt.max_selected ?? total - 1;
        const valid = selected.size >= min && selected.size <= max && selected.size < total;
        onValidityChange(valid);
    }

    function toggle(nameId, tile) {
        if (selected.has(nameId)) selected.delete(nameId);
        else selected.add(nameId);
        const on = selected.has(nameId);
        tile.classList.toggle("selected", on);
        tile.setAttribute("aria-pressed", on ? "true" : "false");
        updateValidity();
    }

    const grid = el("div", { class: `pokemon-grid grid-${gridClass(prompt.pokemon.length)}` });
    for (const p of prompt.pokemon) {
        const tile = pokemonTile(p, {});
        tile.addEventListener("click", () => toggle(p.name_id, tile));
        tiles.push(tile);
        grid.appendChild(tile);
    }

    rootEl.appendChild(questionHeader("Pick the ones you like best."));
    rootEl.appendChild(grid);
    updateValidity();

    return {
        buildResponse: () =>
            selected.size > 0
                ? { __name: "MultiSelectResponse", selected: Array.from(selected) }
                : null,
    };
}

//
// Ranking
//

function renderRanking(prompt, rootEl, onValidityChange) {
    // The order array IS the response; clicking up/down arrows on a tile
    // moves it within the list.  Drag-and-drop is intentionally omitted
    // for first version because it adds touch/keyboard complications;
    // arrows are simple and keyboard-accessible by default.
    const order = prompt.pokemon.map((p) => p.name_id);

    const list = el("ol", { class: "ranking-list" });

    function rebuild() {
        list.replaceChildren();
        order.forEach((nameId, idx) => {
            const display = prompt.pokemon.find((p) => p.name_id === nameId);
            const upBtn = el(
                "button",
                {
                    type: "button",
                    class: "ranking-move",
                    "aria-label": `Move ${display.display_name} up`,
                    disabled: idx === 0 ? "" : null,
                    onclick: () => move(idx, idx - 1),
                },
                "▲",
            );
            const downBtn = el(
                "button",
                {
                    type: "button",
                    class: "ranking-move",
                    "aria-label": `Move ${display.display_name} down`,
                    disabled: idx === order.length - 1 ? "" : null,
                    onclick: () => move(idx, idx + 1),
                },
                "▼",
            );
            const tile = pokemonTile(display, {});
            tile.classList.add("ranking-tile");
            const li = el(
                "li",
                { class: "ranking-row" },
                el("span", { class: "ranking-index" }, String(idx + 1)),
                tile,
                el("span", { class: "ranking-controls" }, upBtn, downBtn),
            );
            list.appendChild(li);
        });
    }

    function move(fromIdx, toIdx) {
        if (toIdx < 0 || toIdx >= order.length) return;
        const [item] = order.splice(fromIdx, 1);
        order.splice(toIdx, 0, item);
        rebuild();
    }

    rootEl.appendChild(
        questionHeader("Rank these from your favorite (top) to least favorite (bottom)."),
    );
    rootEl.appendChild(list);
    rebuild();
    // Ranking is always valid once mounted (every Pokémon is already in
    // the list); arrow clicks just rearrange.
    onValidityChange(true);

    return {
        buildResponse: () => ({ __name: "RankingResponse", ranking: order.slice() }),
    };
}

//
// Single-metric
//

function renderSingleMetric(prompt, rootEl, onValidityChange) {
    let chosen = null;
    const tiles = [];

    function setChosen(nameId) {
        chosen = nameId;
        for (const tile of tiles) {
            const isChosen = tile.dataset.nameId === nameId;
            tile.classList.toggle("selected", isChosen);
            tile.setAttribute("aria-pressed", isChosen ? "true" : "false");
        }
        onValidityChange(true);
    }

    const grid = el("div", { class: `pokemon-grid grid-${gridClass(prompt.pokemon.length)}` });
    for (const p of prompt.pokemon) {
        const tile = pokemonTile(p, { onClick: () => setChosen(p.name_id) });
        tiles.push(tile);
        grid.appendChild(tile);
    }

    const question = prompt.question || `Which is best for ${prompt.metric}?`;
    rootEl.appendChild(questionHeader(question));
    rootEl.appendChild(grid);

    return {
        buildResponse: () =>
            chosen
                ? {
                      __name: "SingleMetricResponse",
                      metric: prompt.metric,
                      chosen,
                  }
                : null,
    };
}

//
// Goofy: FavoriteTypeGoofyPrompt
//

function renderFavoriteTypeGoofy(prompt, rootEl, onValidityChange) {
    const selected = new Set();
    const tiles = [];

    function toggle(nameId, tile) {
        if (selected.has(nameId)) selected.delete(nameId);
        else selected.add(nameId);
        const on = selected.has(nameId);
        tile.classList.toggle("selected", on);
        tile.setAttribute("aria-pressed", on ? "true" : "false");
        // Goofy requires >=1 selection and must leave at least one
        // Pokémon unselected, matching the backend GoofyResponse rules.
        const valid = selected.size > 0 && selected.size < prompt.pokemon.length;
        onValidityChange(valid);
    }

    const grid = el("div", { class: `pokemon-grid grid-${gridClass(prompt.pokemon.length)}` });
    for (const p of prompt.pokemon) {
        const tile = pokemonTile(p, {});
        tile.addEventListener("click", () => toggle(p.name_id, tile));
        tiles.push(tile);
        grid.appendChild(tile);
    }

    rootEl.appendChild(questionHeader(prompt.question));
    rootEl.appendChild(grid);

    return {
        buildResponse: () =>
            selected.size > 0
                ? {
                      __name: "FavoriteTypeGoofyResponse",
                      selected: Array.from(selected),
                      type_name: prompt.type_name,
                  }
                : null,
    };
}

//
// Helpers
//

function gridClass(n) {
    // Map a Pokémon count to a coarse CSS grid-column class.
    if (n <= 2) return 2;
    if (n <= 4) return 4;
    if (n <= 6) return 6;
    return 8;
}
