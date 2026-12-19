import assert from "node:assert/strict";

export function assertNoInlineStyles(js) {
  // Catch style nodes even when populated later via textContent. Reject all
  // .style access, including CSP-safe el.style.setProperty calls, so standalone
  // entries use classes and shared sheets without having to classify CSSOM writes.
  assert.doesNotMatch(js, /<style|\bstyle\s*=|["'`]style["'`]|\.style\b/i);
}
