/*
 * Sprite URL builder.
 *
 * Pokémon sprite images come from the public PokeAPI mirror on GitHub,
 * keyed by National Pokédex number — the backend includes
 * nat_dex_number on every PokemonDisplay payload, so the frontend can
 * resolve a URL without any extra round-trip.
 *
 * We use the "official artwork" set because it covers every species,
 * scales well, and has a transparent background.  For Pokémon without
 * a National dex number (rare regional/edge entries), we fall back to
 * a placeholder data URL so the UI still has something to lay out.
 */

const ARTWORK_BASE =
    "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork";

// Tiny transparent 1x1 PNG used when a Pokémon has no nat_dex_number.
const PLACEHOLDER_DATA_URL =
    "data:image/png;base64," +
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/**
 * Return the artwork URL for a `PokemonDisplay`-shaped object, or the
 * placeholder data URL if there is no nat_dex_number to key on.
 */
export function spriteUrl(display) {
    const num = display && display.nat_dex_number;
    if (typeof num !== "number" || num <= 0) {
        return PLACEHOLDER_DATA_URL;
    }
    return `${ARTWORK_BASE}/${num}.png`;
}
