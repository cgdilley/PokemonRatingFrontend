/*
 * Comparison-page bootstrap.
 *
 * Lifecycle:
 *   1. Make sure the anonymous client id exists (client-id.js does the work
 *      lazily on first use; we don't need an explicit call here).
 *   2. Mount the criteria control.
 *   3. Fetch the first prompt, with a visible loading state because the
 *      backend Lambda may cold-start on the first request.
 *   4. Render the prompt, wire Submit, and on submit:
 *        a. Build the response payload.
 *        b. POST it via api.submitVote (which injects client_id).
 *        c. Immediately fetch and render the next prompt.
 *
 * The page loop is single-flight: only one /vote request is in flight at
 * a time.  Submit is disabled while a request is pending so a fast user
 * can't accidentally double-submit.
 */

import { fetchPrompt, submitVote, ApiError } from "./api.js";
import { renderPrompt } from "./prompt.js";
import { mountCriteria, getWeights, resetCriteria } from "./criteria.js";

const promptRoot = document.getElementById("prompt-root");
const criteriaRoot = document.getElementById("criteria-root");
const criteriaReset = document.getElementById("criteria-reset");
const submitBtn = document.getElementById("submit-btn");
const statusEl = document.getElementById("status");

let currentPrompt = null;
let currentController = null;     // result of renderPrompt(): { buildResponse }
let busy = false;

function setStatus(message, kind = "") {
    statusEl.textContent = message || "";
    statusEl.className = `status ${kind}`.trim();
}

function setBusy(value) {
    busy = value;
    submitBtn.disabled = busy || !canSubmit();
}

let lastValid = false;
function onValidityChange(valid) {
    lastValid = valid;
    if (!busy) submitBtn.disabled = !valid;
}

function canSubmit() {
    return lastValid;
}

async function loadNext({ initial = false } = {}) {
    setBusy(true);
    if (initial) {
        // The placeholder copy is already in promptRoot from the HTML.
        setStatus("");
    } else {
        promptRoot.replaceChildren();
        promptRoot.appendChild(loadingNode("Loading next prompt…"));
        setStatus("");
    }
    try {
        const prompt = await fetchPrompt();
        currentPrompt = prompt;
        currentController = renderPrompt(prompt, promptRoot, {
            onValidityChange,
        });
        resetCriteria();
    } catch (e) {
        showError(e, "Could not load a prompt.");
        currentPrompt = null;
        currentController = null;
        lastValid = false;
    } finally {
        setBusy(false);
    }
}

async function onSubmit() {
    if (!currentController || busy || !lastValid) return;
    const response = currentController.buildResponse();
    if (!response) {
        setStatus("Please complete the prompt before submitting.", "warning");
        return;
    }
    setBusy(true);
    setStatus("Submitting…");
    try {
        await submitVote({
            prompt: currentPrompt,
            response,
            criteria: getWeights(),
        });
        setStatus("Thanks!", "ok");
        // Immediately request the next prompt; the brief "Thanks!" message
        // is overwritten by loadNext's status reset.
        await loadNext();
    } catch (e) {
        showError(e, "Could not submit your vote.");
        setBusy(false);
    }
}

function showError(err, fallback) {
    let message = fallback;
    if (err instanceof ApiError) {
        message = `${fallback} (${err.code}${err.status ? ` ${err.status}` : ""})`;
        if (err.message) message += `: ${err.message}`;
    } else if (err && err.message) {
        message = `${fallback}: ${err.message}`;
    }
    setStatus(message, "error");
}

function loadingNode(text) {
    const p = document.createElement("p");
    p.className = "loading";
    p.textContent = text;
    return p;
}

function init() {
    mountCriteria(criteriaRoot);
    criteriaReset.addEventListener("click", resetCriteria);
    submitBtn.addEventListener("click", onSubmit);
    loadNext({ initial: true });
}

init();
