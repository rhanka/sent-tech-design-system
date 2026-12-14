/**
 * The Accordion chevron, as ONE fact the five ports are compared on.
 *
 * Each port's browser witness measures its own chevron; this module holds the
 * numbers and the comparison, so the four compiled ports (`dev-mount.mjs`) and
 * the Svelte one (`packages/components-svelte/tests/packaging/dev-mount.mjs`)
 * are checked against the same expectations instead of five hand-copied
 * literals that can drift apart. `scripts/consumer-witness/parity.mjs` runs the
 * five of them and compares the measurements side by side.
 *
 * Two things are asserted:
 *
 * 1. **the render** — 18px box, lucide's `chevron-down` path, 2.25 stroke.
 *    The path is what makes the five ports the same control; a port that
 *    hand-writes its `<svg>` (Angular did, before #449) renders a different
 *    one.
 * 2. **the theming** — where the chevron IS the package's `Icon` component, it
 *    must carry `st-icon` and no `data-st-icon-stroke`, which is the pair the
 *    `@layer st-icon` rule keys on: then setting
 *    `--st-component-icon-strokeWidth: 3px` moves the chevron's computed
 *    stroke to 3px. Vue passes no `strokeWidth` and therefore themes; Angular
 *    passed an explicit `2.25`, which marks the SVG `data-st-icon-stroke="prop"`
 *    and opts the chevron out of the token — the same visual number, a
 *    different theme. That is the divergence this comparison exists to catch.
 *
 * `themed: false` is a MEASURED declaration, not an exemption: React, Preact
 * and Svelte render lucide's own component (`lucide-react`, `lucide-preact`,
 * and the Svelte package's in-repo lucide copy), whose SVG carries no
 * `st-icon` class, so the token rule cannot reach it and the chevron keeps its
 * `strokeWidth={2.25}` prop. Their computed stroke must still be 2.25px, and
 * that is asserted; only the themed step is out of the rule's reach.
 */

/** The render every port must produce. */
export const CHEVRON = {
  box: "18",
  path: "m6 9 6 6 6-6",
  stroke: "2.25px"
};

/** The token value the comparison sets, and what it must do where it applies. */
export const THEME_STROKE = "3px";
export const UNTHEMED_STROKE = "2.25px";

/**
 * Which component draws the chevron in each port, and whether that component
 * is the package's own `Icon` — the only case the stroke token is defined for.
 */
export const CHEVRON_PORTS = {
  react: { drawnBy: "lucide-react", themed: false },
  preact: { drawnBy: "lucide-preact", themed: false },
  svelte: { drawnBy: "the in-repo lucide copy", themed: false },
  vue: { drawnBy: "Icon", themed: true },
  angular: { drawnBy: "Icon (st-icon)", themed: true }
};

/**
 * Compare one port's measured chevron against the shared expectation.
 * `measured` is what a browser reported: box, path, stroke, tokenStroke, the
 * svg's class list and whether it carries the `data-st-icon-stroke` marker.
 */
export function chevronProblems(framework, measured) {
  const port = CHEVRON_PORTS[framework];
  if (!port) throw new Error(`no chevron expectation for ${framework}`);
  const problems = [];
  if (measured.box !== CHEVRON.box) problems.push(`chevron box: expected ${CHEVRON.box}, got ${JSON.stringify(measured.box)}`);
  if (measured.path !== CHEVRON.path) problems.push(`chevron path: expected ${JSON.stringify(CHEVRON.path)}, got ${JSON.stringify(measured.path)}`);
  if (measured.stroke !== CHEVRON.stroke) problems.push(`chevron stroke: expected ${CHEVRON.stroke}, got ${JSON.stringify(measured.stroke)}`);
  const expectedThemed = port.themed ? THEME_STROKE : UNTHEMED_STROKE;
  if (measured.tokenStroke !== expectedThemed) {
    problems.push(
      `chevron token stroke: ${port.drawnBy} ${port.themed ? "follows" : "cannot follow"} ` +
        `--st-component-icon-strokeWidth, expected ${expectedThemed}, got ${JSON.stringify(measured.tokenStroke)}`
    );
  }
  if (port.themed) {
    if (!/st-icon/.test(measured.class ?? "")) problems.push(`chevron class: the Icon's st-icon class is missing from ${JSON.stringify(measured.class)}`);
    if (measured.marker) {
      problems.push(
        `chevron marker: the chevron carries data-st-icon-stroke=${JSON.stringify(measured.marker)}, ` +
          "which opts it out of the stroke token — pass no strokeWidth so the token applies (Vue does not)"
      );
    }
  }
  return problems;
}

/** The cross-port table, for the runner's summary and the report. */
export function chevronRow(framework, measured) {
  const port = CHEVRON_PORTS[framework];
  return {
    port: framework,
    drawnBy: port.drawnBy,
    box: measured.box,
    path: measured.path,
    stroke: measured.stroke,
    tokenStroke: measured.tokenStroke,
    themed: port.themed
  };
}
