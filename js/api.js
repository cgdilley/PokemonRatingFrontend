/*
 * Thin wrapper around the three backend endpoints.
 *
 * Centralizes:
 *  - reading window.API_BASE (set in config.js) so the URL appears in one place
 *  - JSON parsing and error normalization, so callers always get either a
 *    parsed body or an ApiError they can `instanceof`-check
 *  - injecting the anonymous client_id on /vote submissions, so callers
 *    never have to remember to add it
 *
 * The backend uses SprelfJSON's AbstractJSONModel discriminator (`__name`)
 * for polymorphic fields like `prompt` and `response`.  We pass the JSON
 * through verbatim — there's no client-side schema translation; the data
 * the frontend receives is the data it echoes back on submit.
 */

import { getClientId } from "./client-id.js";

/** Error thrown for any non-2xx response or transport failure. */
export class ApiError extends Error {
    constructor(message, { status = 0, code = "transport_error", body = null } = {}) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.body = body;
    }
}

function baseUrl() {
    const base = (typeof window !== "undefined" && window.API_BASE) || "";
    if (!base) {
        throw new ApiError(
            "API base URL is not configured (window.API_BASE is empty). " +
            "Check js/config.js.",
            { code: "missing_api_base" },
        );
    }
    // Strip a trailing slash so we can join with a leading-slash route.
    return base.endsWith("/") ? base.slice(0, -1) : base;
}

async function request(path, { method = "GET", body = null, query = null } = {}) {
    let url = `${baseUrl()}${path}`;
    if (query) {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(query)) {
            if (v !== undefined && v !== null) {
                params.append(k, String(v));
            }
        }
        const qs = params.toString();
        if (qs) url += `?${qs}`;
    }

    const init = { method, headers: { "Accept": "application/json" } };
    if (body !== null) {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
    }

    let resp;
    try {
        resp = await fetch(url, init);
    } catch (e) {
        throw new ApiError(`Network error contacting ${url}: ${e.message}`, {
            code: "network_error",
        });
    }

    let parsed = null;
    const text = await resp.text();
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch (_e) {
            // Non-JSON body; keep as raw text on the error path.
            parsed = { raw: text };
        }
    }

    if (!resp.ok) {
        const code = (parsed && parsed.code) || "http_error";
        const message =
            (parsed && (parsed.message || parsed.error)) ||
            `HTTP ${resp.status} from ${path}`;
        throw new ApiError(message, { status: resp.status, code, body: parsed });
    }

    return parsed;
}

/**
 * GET /prompt — returns a backend `Prompt` JSON payload (polymorphic;
 * the concrete subclass is identified by the `__name` field).
 */
export function fetchPrompt() {
    return request("/prompt");
}

/**
 * POST /vote — submit a `VoteSubmission`-shaped object.  The caller
 * supplies the `prompt`, `response`, and optional `criteria`; this
 * function injects `client_id` from client-id.js.
 */
export function submitVote({ prompt, response, criteria = null }) {
    const body = {
        prompt,
        response,
        client_id: getClientId(),
        client_submitted_at: new Date().toISOString(),
    };
    if (criteria) body.criteria = criteria;
    return request("/vote", { method: "POST", body });
}

/**
 * GET /stats?category=... — returns a `Leaderboard` payload for one
 * RatingCategory.  Defaults to "global".
 */
export function fetchStats(category = "global") {
    return request("/stats", { query: { category } });
}
