// True text metrics for slot sizing (RECIPE §3).
//
// The width estimate of draw.cjs (`widthOf`) is only a pre-check: it is a
// rough per-character model and it errs in both directions (measured −15 % to
// +8 % on the RD-03 strings). RECIPE §3 makes Chromium's
// `getComputedTextLength()` the authority, so every slot is sized from a
// measurement table built in ONE headless pass, before the plates are laid out.
//
// API:
//   const M = measure.table()      // empty table, records misses as estimates
//   M.width(s, px, weight, space)  // estimate + record a miss
//   await measure.fill(M, browser) // measure every recorded miss in Chromium
//                                  // (after this, M.width returns exact values)
//   M.misses()                     // keys still unmeasured (must be 0)
const { widthOf } = require('./draw.cjs');

const key = (s, px, weight, space) => px + '|' + weight + '|' + (space || 0) + '|' + s;

function estimate(s, px, weight, space) {
  // RECIPE §3: widthOf(s, px); × 1.06 for weight 700; + 0.04·px per character
  // when letter-spaced.
  const w = widthOf(s, px) * (weight === 700 ? 1.06 : 1);
  return w + (space || 0) * px * Array.from(s).length;
}

function table() {
  const exact = new Map();
  const wanted = new Map(); // key -> {s, px, weight, space}
  const M = {
    width(s, px, weight = 400, space = 0) {
      const k = key(s, px, weight, space);
      if (exact.has(k)) return exact.get(k);
      if (!wanted.has(k)) wanted.set(k, { s, px, weight, space: space || 0 });
      return estimate(s, px, weight, space);
    },
    set(s, px, weight, space, w) { exact.set(key(s, px, weight, space), w); },
    size() { return exact.size; },
    misses() { return [...wanted.keys()].filter(k => !exact.has(k)); },
    wanted() { return wanted; },
    exact() { return exact; },
    estimate
  };
  return M;
}

// Measures every pending string in one headless pass. Strings are painted in a
// single SVG, one per row, and read back with getComputedTextLength().
async function fill(M, pageFor) {
  const pending = [...M.wanted().entries()].filter(([k]) => true);
  const todo = pending.filter(([k, v]) => !M.exact().has(k));
  if (!todo.length) return 0;
  const CHUNK = 400;
  for (let i = 0; i < todo.length; i += CHUNK) {
    const batch = todo.slice(i, i + CHUNK);
    const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const body = batch.map(([k, v]) =>
      '<text data-k="' + esc(k) + '" x="0" y="0" font-size="' + v.px + '" font-weight="' + v.weight +
      '" letter-spacing="' + (v.space || 0) + 'em">' + esc(v.s) + '</text>').join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" font-family="Arial, sans-serif">' + body + '</svg>';
    await pageFor.setContent('<style>body{margin:0}</style>' + svg);
    const widths = await pageFor.evaluate(() =>
      [...document.querySelectorAll('text')].map(t => [t.getAttribute('data-k'), t.getComputedTextLength()]));
    for (const [k, w] of widths) {
      const v = M.wanted().get(k);
      M.set(v.s, v.px, v.weight, v.space, w);
    }
  }
  return todo.length;
}

module.exports = { table, fill, estimate };
