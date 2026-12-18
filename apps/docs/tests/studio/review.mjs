import assert from "node:assert/strict";

export async function checkReview(page, name) {
  await page.evaluate(name => {
    const pair = { rowId: "one", leftId: "A", rightId: "B", score: 1,
      probability: null, reasons: ["Alias only"], observations: [{ id: "O1", score: null }, { id: "O2", score: null }] };
    const links = [["R8", "G9"], ["R3", "G7"], ["R8", "G7"], ["R3", "G9"]].map(([leftId, rightId], i) =>
      ({ rowId: String(i), leftId, rightId, ambiguousGroup: "Crossing", evidence_refs: ["ref-" + i] }));
    const graph = { nodes: [{ id: "A", label: "Amber", type: "Colour" }, { id: "B", label: "Gold", type: "Colour" }] };
    const dataset = { id: "atlas", label: "Atlas", revision: "1", graph, queue: { items: [pair, ...links], total: 5 } };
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
      const pair = { rowId: "p", leftId: "X", rightId: "Y", score: 0.73, grade: "tentative", reasons: ["Shared alias"] };
      const graph = { nodes: [{ id: "X", label: "Lake", type: "Place" }, { id: "Y", label: "Pond", type: "Place" }] };
      window.stopStudio = window.start(name, { state: { activeView: "reconciliation" },
        dataset: { id: "demo", revision: "2", label: "Demo", graph, queue: { items: [pair], total: 1 } },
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
  await page.evaluate(name => {
    const bytes = new Uint8Array([0, 255, 17]);
    window.exportsSeen = [];
    window.saves = [];
    window.stopStudio = window.start(name, { download: {
      scope: "All sources", evolutionEligible: true, omissions: ["Notes omitted"],
      async exportOntology(include) {
        window.exportsSeen.push(include);
        return window.exportsSeen.length < 3 ? { bytes } : { refusal: "Scope changed" };
      },
      save(result) { window.saves.push(result === bytes); },
    } });
  }, name);
  const checkbox = page.getByRole("checkbox", { name: "Include evolution graph" });
  const download = page.getByRole("button", { name: "Download ontology", exact: true });
  assert.equal(await checkbox.isChecked(), false);
  await download.press("Enter");
  await checkbox.press("Space");
  assert.equal(await checkbox.isChecked(), true);
  await download.press("Enter");
  await download.press("Enter");
  await page.getByRole("status").filter({ hasText: "Scope changed" }).waitFor();
  assert.deepEqual(await page.evaluate(() => [window.exportsSeen, window.saves]), [[false, true, true], [true, true]]);
  await page.evaluate(() => window.stopStudio());
  for (const coverage of ["partial", "complete"]) {
    await page.evaluate(({ name, coverage }) => {
      const comparisonSummary = { coverage, items: [], total: 0, reason: coverage === "partial" ? "Inventory pending" : undefined };
      window.stopStudio = window.start(name, { state: { activeView: "reconciliation" },
        dataset: { id: "demo", revision: "3", label: "Demo", comparisonSummary } });
    }, { name, coverage });
    const panel = page.locator(".st-studio__main");
    if (coverage === "partial") {
      await panel.getByRole("status").filter({ hasText: "Inventory pending" }).waitFor();
      assert.match(await panel.innerText(), /— Unknown/);
      assert.doesNotMatch(await panel.innerText(), /0/);
    } else await panel.getByRole("heading", { name: "Gaps · 0" }).waitFor();
    await page.evaluate(() => window.stopStudio());
  }
  await page.evaluate(name => {
    const comparisonSummary = { coverage: "complete", total: 2, items: [
      { findingId: "f-2", change: "Retarget", before: "D1 —R2→ B0", after: "D1 —R2→ B1", grade: "verified" },
      { findingId: "f-9", change: "Difference", left: "Amber", right: "Gold", grade: "tentative", reason: "Shared alias", evidence_refs: ["Source C · 12"] },
    ] };
    window.finding = null;
    window.stopStudio = window.start(name, { state: { activeView: "reconciliation" },
      dataset: { id: "demo", revision: "4", label: "Demo", comparisonSummary, queue: { items: [], total: 0 } },
      onInspectFinding: id => { window.finding = id; } });
  }, name);
  await page.getByRole("button", { name: "Gaps", exact: true }).press("Enter");
  const changes = page.getByRole("table", { name: "Revision changes" });
  assert.equal(await changes.getByRole("row").count(), 2);
  assert.match(await changes.innerText(), /D1 —R2→ B0.*D1 —R2→ B1.*✓ Verified/s);
  const peers = page.getByRole("table", { name: "Peer differences" });
  assert.doesNotMatch(await peers.innerText(), /→|before|after/i);
  await peers.getByRole("button", { name: "Inspect f-9" }).press("Enter");
  assert.equal(await page.evaluate(() => window.finding), "f-9");
  await page.getByRole("complementary", { name: "Evidence" }).getByText("Source C · 12").waitFor();
  await page.evaluate(() => window.stopStudio());
}

export async function checkFrenchTables(page, name) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(name => {
    const comparisonSummary = { coverage: "complete", items: [
      { findingId: "C1", change: "Réorientation", before: "Source initiale", after: "Source révisée", grade: "verified" },
      { findingId: "ConstatInventaireComparatif02", change: "Réorientation", left: "Inventaire de référence", right: "Inventaire actualisé", grade: "tentative" },
    ] };
    document.documentElement.lang = "fr";
    window.stopStudio = window.start(name, { locale: "fr", state: { activeView: "reconciliation" },
      dataset: { id: "atlas", revision: "1", label: "Atlas", comparisonSummary } });
  }, name);
  try {
    for (const [caption, columns] of [
      ["Modifications de révision", ["Avant", "Après"]],
      ["Écarts entre pairs", ["Gauche", "Droite"]],
    ]) {
      const table = page.getByRole("table", { name: caption });
      assert.deepEqual(await table.getByRole("columnheader").allTextContents(),
        ["Constat", "Modification", ...columns, "Niveau"]);
      await table.getByText("Réorientation", { exact: true }).waitFor();
      const wrappedWords = await table.evaluate(el => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        const broken = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (const word of node.data.matchAll(/\S+/gu)) {
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            if (range.getClientRects().length > 1) broken.push(word[0]);
          }
        }
        return broken;
      });
      assert.deepEqual(wrappedWords, [], name + " split French text in " + caption);
    }
    const region = page.getByRole("region", { name: "Écarts entre pairs" });
    const overflow = await region.evaluate(el => ({
      table: el.scrollWidth > el.clientWidth,
      page: document.documentElement.scrollWidth > 390,
      pane: el.closest(".st-studio__main").scrollWidth > el.closest(".st-studio__main").clientWidth,
    }));
    assert.deepEqual(overflow, { table: true, page: false, pane: false }, name);
    await region.focus();
    await region.press("ArrowRight");
    await page.waitForFunction(() => document.activeElement?.scrollLeft > 0);
  } finally {
    await page.evaluate(() => {
      document.documentElement.removeAttribute("lang");
      window.stopStudio();
    });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}
