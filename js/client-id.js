/*
 * Anonymous, persistent client identity.
 *
 * The first time this module is used on a given browser, it generates a
 * UUID v4 and stores it in localStorage under STORAGE_KEY.  Every later
 * load reads the same value.  The id is sent with every /vote submission
 * so the backend can do lightweight rate-limiting and duplicate
 * detection — it is not a security boundary, and there is no link to
 * any account.
 *
 * localStorage may be unavailable (private mode in some browsers, or
 * disabled by the user); in that case we fall back to an in-memory id
 * that lasts for the lifetime of the tab.  That degrades gracefully:
 * the user can still vote, the backend just sees them as a new client
 * on every reload.
 */

const STORAGE_KEY = "sprelf.rating.clientId";

let memoryFallback = null;

function readStored() {
    try {
        return window.localStorage.getItem(STORAGE_KEY);
    } catch (_e) {
        return null;
    }
}

function writeStored(value) {
    try {
        window.localStorage.setItem(STORAGE_KEY, value);
    } catch (_e) {
        // Storage unavailable — keep the in-memory copy instead.
        memoryFallback = value;
    }
}

function generateId() {
    // Prefer the platform UUID generator when present; otherwise build a
    // UUID v4 by hand from crypto.getRandomValues.  Both produce a
    // canonical dashed UUID string which the backend's client-id regex
    // accepts.
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // Per RFC 4122 §4.4: set the version and variant bits.
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return (
        hex.slice(0, 4).join("") + "-" +
        hex.slice(4, 6).join("") + "-" +
        hex.slice(6, 8).join("") + "-" +
        hex.slice(8, 10).join("") + "-" +
        hex.slice(10, 16).join("")
    );
}

/**
 * Return the current client id, generating and persisting one if needed.
 * Safe to call repeatedly; the result is stable across the page lifetime.
 */
export function getClientId() {
    if (memoryFallback) {
        return memoryFallback;
    }
    let id = readStored();
    if (!id) {
        id = generateId();
        writeStored(id);
        if (!readStored()) {
            // Confirm the write actually persisted; otherwise hold in memory.
            memoryFallback = id;
        }
    }
    return id;
}
