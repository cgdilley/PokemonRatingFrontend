/*
 * The five-axis criteria control.
 *
 * Renders an SVG pentagon (cuteness, coolness, nostalgia, iconicity,
 * competitive design — matching the backend Metric enum order) and lets
 * the user place a single draggable handle inside it.  The handle's
 * position is decomposed onto each axis: the projection of the handle
 * vector onto each axis unit vector, clamped to [0, 1], becomes that
 * axis' weight.
 *
 * The control is optional from the backend's perspective: getWeights()
 * returns `null` until the user actually interacts, so a vote submitted
 * without touching this control sends no criteria field at all (which
 * the backend treats as "no decision-context provided").
 *
 * Public API:
 *   mountCriteria(rootEl)  -> attaches the SVG to rootEl
 *   getWeights()           -> {cuteness, coolness, ...} or null
 *   resetCriteria()        -> clears the handle and reverts to null
 */

// Axis order must match the backend Metric enum (Models/Criteria.py).
const AXES = [
    { key: "cuteness",    label: "Cuteness" },
    { key: "coolness",    label: "Coolness" },
    { key: "nostalgia",   label: "Nostalgia" },
    { key: "iconicity",   label: "Iconicity" },
    { key: "competitive", label: "Competitive" },
];

// SVG geometry.  Coordinates are in an abstract viewBox space; CSS scales
// the SVG to whatever size its container provides.
const SIZE = 220;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R  = SIZE * 0.42;

const SVG_NS = "http://www.w3.org/2000/svg";

let svgEl = null;
let handleEl = null;
let weights = null;       // null until first interaction; otherwise {axis: 0..1}.
let axisUnits = [];       // [{ux, uy}] precomputed unit vectors per axis.
let axisPoints = [];      // [{x, y}] pentagon vertices.

function polar(i) {
    // Top vertex (i=0) points straight up; subsequent vertices clockwise.
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    return { x: CX + R * Math.cos(angle), y: CY + R * Math.sin(angle) };
}

function svg(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    return el;
}

function buildSvg() {
    const root = svg("svg", {
        viewBox: `0 0 ${SIZE} ${SIZE}`,
        class: "criteria-svg",
        role: "img",
        "aria-label": "Decision criteria pentagon",
    });

    // Background grid: nested pentagons at 25/50/75/100% of the radius.
    for (const frac of [0.25, 0.5, 0.75, 1.0]) {
        const pts = AXES.map((_a, i) => {
            const p = polar(i);
            return {
                x: CX + (p.x - CX) * frac,
                y: CY + (p.y - CY) * frac,
            };
        });
        const poly = svg("polygon", {
            points: pts.map((p) => `${p.x},${p.y}`).join(" "),
            class: "criteria-grid",
        });
        root.appendChild(poly);
    }

    // Axis spokes + labels.
    axisPoints = AXES.map((_a, i) => polar(i));
    axisUnits = axisPoints.map((p) => {
        const dx = p.x - CX;
        const dy = p.y - CY;
        const len = Math.hypot(dx, dy) || 1;
        return { ux: dx / len, uy: dy / len };
    });

    AXES.forEach((axis, i) => {
        const p = axisPoints[i];
        root.appendChild(svg("line", {
            x1: CX, y1: CY, x2: p.x, y2: p.y, class: "criteria-spoke",
        }));
        // Place the label just outside the vertex.
        const u = axisUnits[i];
        const lx = CX + u.ux * (R + 18);
        const ly = CY + u.uy * (R + 18);
        const text = svg("text", {
            x: lx, y: ly, class: "criteria-label",
            "text-anchor": "middle", "dominant-baseline": "middle",
        });
        text.textContent = axis.label;
        root.appendChild(text);
    });

    // The draggable handle.  Hidden (zero radius) until first interaction.
    handleEl = svg("circle", {
        cx: CX, cy: CY, r: 0, class: "criteria-handle",
    });
    root.appendChild(handleEl);

    return root;
}

function projectToWeights(x, y) {
    // Decompose the (x,y) offset from center onto each axis unit vector,
    // normalized so that "the vertex itself" corresponds to weight 1.0
    // on that axis.  Negative projections (handle on the opposite side
    // of the pentagon from an axis) clamp to 0.
    const dx = x - CX;
    const dy = y - CY;
    const out = {};
    for (let i = 0; i < AXES.length; i += 1) {
        const { ux, uy } = axisUnits[i];
        const proj = (dx * ux + dy * uy) / R;
        out[AXES[i].key] = Math.max(0, Math.min(1, proj));
    }
    return out;
}

function clampToPentagon(x, y) {
    // Keep the handle inside the pentagon by clamping to the inscribed
    // circle of radius R.  Not geometrically perfect (the pentagon is
    // not a circle) but visually close enough and trivial to compute.
    const dx = x - CX;
    const dy = y - CY;
    const dist = Math.hypot(dx, dy);
    if (dist <= R) return { x, y };
    const k = R / dist;
    return { x: CX + dx * k, y: CY + dy * k };
}

function pointFromEvent(evt) {
    // Convert a pointer event to SVG-space coordinates.
    const pt = svgEl.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return { x: CX, y: CY };
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
}

function setHandle(x, y) {
    const clamped = clampToPentagon(x, y);
    handleEl.setAttribute("cx", String(clamped.x));
    handleEl.setAttribute("cy", String(clamped.y));
    handleEl.setAttribute("r", "8");
    weights = projectToWeights(clamped.x, clamped.y);
    svgEl.dispatchEvent(new CustomEvent("criteria:change", { detail: weights }));
}

function onPointerDown(evt) {
    evt.preventDefault();
    svgEl.setPointerCapture(evt.pointerId);
    const { x, y } = pointFromEvent(evt);
    setHandle(x, y);
}

function onPointerMove(evt) {
    if (!svgEl.hasPointerCapture(evt.pointerId)) return;
    const { x, y } = pointFromEvent(evt);
    setHandle(x, y);
}

function onPointerUp(evt) {
    if (svgEl.hasPointerCapture(evt.pointerId)) {
        svgEl.releasePointerCapture(evt.pointerId);
    }
}

/**
 * Build and attach the SVG control to the given root element.
 * Replaces any existing content of the root.
 */
export function mountCriteria(rootEl) {
    svgEl = buildSvg();
    svgEl.addEventListener("pointerdown", onPointerDown);
    svgEl.addEventListener("pointermove", onPointerMove);
    svgEl.addEventListener("pointerup", onPointerUp);
    svgEl.addEventListener("pointercancel", onPointerUp);
    rootEl.replaceChildren(svgEl);
    weights = null;
}

/**
 * Return a plain object {cuteness, coolness, nostalgia, iconicity,
 * competitive} of numbers in [0, 1] if the user has interacted with the
 * control, otherwise `null` (meaning "user did not express criteria").
 */
export function getWeights() {
    if (weights === null) return null;
    return { ...weights };
}

/**
 * Clear the handle and revert to the "no opinion" state.
 */
export function resetCriteria() {
    weights = null;
    if (handleEl) {
        handleEl.setAttribute("r", "0");
        handleEl.setAttribute("cx", String(CX));
        handleEl.setAttribute("cy", String(CY));
    }
    if (svgEl) {
        svgEl.dispatchEvent(new CustomEvent("criteria:change", { detail: null }));
    }
}
