import assert from "node:assert/strict";

export async function checkReview(page, name) {
  await page.evaluate(name => {
    const pair = { rowId: "one", leftId: "A", rightId: "B", score: 1,
      probability: null, reasons: ["Alias only"], observations: [{ id: "O1", score: null }, { id: "O2", score: null }] };
    const dataset = { id: "atlas", label: "Atlas", revision: "1", queue: { items: [pair], total: 1 } };
    window.stopStudio = window.start(name, { dataset, state: { activeView: "reconciliation" } });
  }, name);
  const inspector = page.getByRole("complementary", { name: "Compare" });
  const content = await inspector.innerText();
  for (const label of ["Linkage score · 1", "Grade · Not supplied", "Alias only", "O1 · Unscored", "O2 · Unscored"])
    assert(content.includes(label), name + " missing " + label);
  assert.doesNotMatch(content, /%|Verified|Supported|Tentative|Unknown/);
  await page.evaluate(() => window.stopStudio());
}
