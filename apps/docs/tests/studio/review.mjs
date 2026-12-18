import assert from "node:assert/strict";

export async function checkReview(page, name) {
  await page.evaluate(name => {
    const pair = { rowId: "one", leftId: "A", rightId: "B", score: 1,
      probability: null, reasons: ["Alias only"], observations: [{ id: "O1", score: null }, { id: "O2", score: null }] };
    const links = [["R8", "G9"], ["R3", "G7"], ["R8", "G7"], ["R3", "G9"]].map(([leftId, rightId], i) =>
      ({ rowId: String(i), leftId, rightId, ambiguousGroup: "Crossing", evidence_refs: ["ref-" + i] }));
    const dataset = { id: "atlas", label: "Atlas", revision: "1", queue: { items: [pair, ...links], total: 5 } };
    window.stopStudio = window.start(name, { dataset, state: { activeView: "reconciliation", active: "one" } });
  }, name);
  const inspector = page.getByRole("complementary", { name: "Compare" });
  const content = await inspector.innerText();
  for (const label of ["Linkage score · 1", "Grade · Not supplied", "Alias only", "O1 · Unscored", "O2 · Unscored"])
    assert(content.includes(label), name + " missing " + label);
  assert.doesNotMatch(content, /%|Verified|Supported|Tentative|Unknown/);
  assert.equal(await page.getByRole("button", { name: /^(Accept|Reject)$/ }).count(), 0);
  const alternatives = page.getByRole("button", { name: /^R[38] ↔ G[79]$/ });
  assert.deepEqual(await alternatives.allInnerTexts(), ["R8 ↔ G9", "R3 ↔ G7", "R8 ↔ G7", "R3 ↔ G9"]);
  for (let i = 0; i < 4; i++) {
    const choice = alternatives.nth(i);
    assert.equal(await choice.getAttribute("aria-pressed"), "false");
    await choice.press("Enter");
    const table = page.getByRole("table", { name: "Citations" });
    await table.getByText("ref-" + i).waitFor();
    assert.equal(await table.getByRole("row").count(), 2);
  }
  await page.evaluate(() => window.stopStudio());
  for (const label of ["Accept", "Reject"]) {
    await page.evaluate(name => {
      window.decisions = [];
      const pair = { rowId: "p", leftId: "X", rightId: "Y" };
      window.stopStudio = window.start(name, { state: { activeView: "reconciliation" },
        dataset: { id: "demo", revision: "2", label: "Demo", queue: { items: [pair], total: 1 } },
        review: { authorized: true, async decide(request) {
          window.decisions.push(request);
          return { stale: true };
        } },
      });
    }, name);
    await page.getByRole("button", { name: label, exact: true }).press("Enter");
    await inspector.getByRole("status").filter({ hasText: "Stale candidates" }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.decisions), [{ leftId: "X", rightId: "Y", verdict: label.toLowerCase() }]);
    assert.equal(await inspector.getByRole("button", { name: /Accept|Reject/ }).count(), 0);
    await page.evaluate(() => window.stopStudio());
  }
}
