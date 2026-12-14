// The consumer side of scripts/verify-citation-core-consumer.mjs: runs in a
// throwaway project where `@sentropic/design-system-citation-core` was installed
// from its packed tarball — no workspace, no symlink, no monorepo.
//
// Every assertion is chosen so that a BROKEN engine fails it. "It imported and
// returned something" is not a gate; the numbers below are.
import assert from "node:assert/strict";

const core = await import("@sentropic/design-system-citation-core");

const page =
  "ATTENDU QUE la municipalité a adopté le règlement de zonage 2024-17;\n" +
  "CONSIDÉRANT l'avis du comité consultatif d'urbanisme rendu le 4 mars,\n" +
  "le conseil autorise la dérogation mineure pour le lot 5 431 220.";

// 1. The quote is found, and the interval is the RAW one: slicing the original
//    text with it returns the quote itself, accents included.
const quote = "le conseil autorise la dérogation mineure";
const match = core.findCitationInPage(page, quote);
assert.ok(match, "findCitationInPage returned null for a quote that is on the page");
assert.equal(match.coverage, 1, `expected full coverage, got ${match.coverage}`);
assert.equal(page.slice(match.start, match.end), quote, "the interval must index the RAW text, not a normalized copy");

// 2. Folding still works: an unaccented, space-collapsed quote matches the
//    accented original, and the interval still lands on the accented text.
const foldedQuote = "considerant   l'avis du comite consultatif d'urbanisme";
assert.equal(
  core.normalizeForMatch(foldedQuote),
  "considerant l'avis du comite consultatif d'urbanisme",
  "normalizeForMatch must fold whitespace, accents and ligatures",
);
const folded = core.findCitationInPage(page, foldedQuote);
assert.ok(folded, "normalized matching is gone: an unaccented quote must still find the accented passage");
assert.equal(
  page.slice(folded.start, folded.end),
  "CONSIDÉRANT l'avis du comité consultatif d'urbanisme",
  "a normalized match must report the original accented interval",
);

// 3. No fake highlight: an absent quote is null, never a spatial guess.
assert.equal(core.findCitationInPage(page, "a sentence that is nowhere in this document"), null);

// 4. buildPageText concatenates items with a separator and keeps raw offsets.
const { pageText, offsets } = core.buildPageText([
  { str: "Hello", transform: [1, 0, 0, 1, 0, 0], width: 10, height: 10 },
  { type: "beginMarkedContent" },
  { str: "world", transform: [1, 0, 0, 1, 20, 0], width: 10, height: 10 },
]);
assert.equal(pageText, "Hello world ", `unexpected page text ${JSON.stringify(pageText)}`);
assert.equal(offsets.length, 2, "one offset entry per text item, and none for a marked-content item");
assert.deepEqual([offsets[0].start, offsets[0].end], [0, 5]);
assert.deepEqual([offsets[1].start, offsets[1].end], [6, 11]);

// 5. Markdown: the quote is marked, headings and bold survive, and the source
//    is escaped (this string reaches {@html} in the Svelte body of lot 01b).
//    escapeHtml is also part of the published surface, so it is called directly:
//    a consumer that emits its own HTML needs exactly this.
assert.equal(core.escapeHtml('<a href="x">&</a>'), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
const md = "# Blue Study\n\nHolmes examined the **ledger**.\n\n## Chapter 2\n\nThe coronet had vanished overnight.";
const rendered = core.renderSourceHtml(md, "the coronet had vanished overnight");
assert.equal(rendered.found, true, "renderSourceHtml must report found=true for a quote on the page");
assert.match(rendered.html, /<mark class="csv-mark"/, "the quote must be wrapped in the csv-mark");
assert.match(rendered.html, /<strong>ledger<\/strong>/, "bold outside the mark must survive");
const hostile = core.renderSourceHtml("evil <script>alert(1)</script> text", null);
assert.ok(!hostile.html.includes("<script>"), "hostile source text must be escaped, never passed through");
assert.equal(hostile.found, false);

// 6. Lot 03: the legacy mapper keeps the caller's id and anchors a PDF ref by its page.
const mapped = core.citedSourceRefToResolvedCitation({ rawRef: "raw/a.pdf", page: 2, excerpt: quote }, "c-1");
assert.deepEqual([mapped.citationId, mapped.sourceId, mapped.citedAnchor], ["c-1", "raw/a.pdf", { kind: "pdf", page: 2, quote: { exact: quote } }]);

// 7. Lot 03 guards: untrusted bundle JSON is reported, never thrown, and a mapped citation passes.
assert.equal(core.guardCitations([mapped]).ok, true);
assert.deepEqual(core.guardCitations([mapped, mapped]).problems, ["citations[1]: duplicate citationId"]);
assert.equal(core.guardSources([{ sourceId: "s", chain: [{ artifactId: "a", linkKind: "file", kind: "pdf", mediaType: "application/pdf", available: true, locator: "/etc/passwd" }] }]).ok, false);
assert.equal(core.guardSourcePayload({ kind: "html", assets: { a: { mediaType: "image/svg+xml" } } }).ok, false);
assert.equal(core.guardValidatorEntity({
  entityId: "e1",
  label: "Entity",
  sourceIds: [],
  groups: [{
    groupId: "g1",
    label: "G",
    occurrence: 0,
    fields: [{
      fieldKey: "name",
      fieldPath: "name",
      label: "Name",
      stream: { scopeRef: "s", subjectRef: "e", slot: "name" },
      subjectVersion: "v1",
      expectedRevision: 1,
      proposed: { value: "A", valueRef: { revision: 1 } },
      effective: null,
      humanDecisionRevision: null,
      humanSelectedValueRef: null,
      allowedActions: ["confirm"],
      readOnly: false,
      rejectReasons: [],
      citationIds: [],
      status: "undecided",
    }],
  }],
}).ok, true);
assert.equal(core.guardValidatorEntity({ entityId: "e1", groups: [{ groupId: "g1", fields: [{ fieldKey: "f", stream: "bad" }] }] }).ok, false);

// 8. Lots 12 and 12b: one verdict, decided end to end from the tarball. A veto
//    on the presence field leaves only enter-value and takes the group's member
//    out of the count.
const field = (fieldKey, over = {}) => ({
  fieldKey,
  fieldPath: fieldKey,
  label: fieldKey,
  stream: { scopeRef: "s", subjectRef: "e1", slot: fieldKey },
  groupRole: "member",
  subjectVersion: "v1",
  expectedRevision: 1,
  proposed: { value: "A", valueRef: { revision: 1 } },
  effective: { value: "A", valueRef: { revision: 1 }, by: "ai" },
  humanDecisionRevision: null,
  humanSelectedValueRef: null,
  allowedActions: ["confirm", "correct", "reject", "uncertain", "ask"],
  readOnly: false,
  rejectReasons: [{ code: "contradicted", label: "Contradicted" }],
  citationIds: [],
  status: "undecided",
  ...over,
});
const presence = field("office[0].__presence", { groupRole: "presence", allowedActions: ["confirm", "reject", "uncertain", "ask"] });
const entity = {
  entityId: "e1",
  label: "Entity",
  sourceIds: [],
  groups: [{ groupId: "office[0]", label: "Office", occurrence: 0, fields: [presence, field("office[0].title")] }],
};
const ungrounded = { ...mapped, citationId: "c-2", sourceId: null, citedAnchor: null };
const bundleCitations = [mapped, ungrounded];
assert.deepEqual(core.judgedTarget(presence), { valueRef: { revision: 1 }, value: "A" });
assert.deepEqual(core.intentTarget(presence, "enter-value"), { judgedValueRef: null, replacesHuman: null });
const draft = core.freezeDraft("e1", presence, "reject");
assert.ok(Object.isFrozen(draft), "a draft must be frozen when editing starts");
const veto = core.buildIntent(draft, { reason: "contradicted", rationale: "  ", citationIds: ["c-1", "c-2"] }, bundleCitations);
assert.deepEqual([veto.citationIds, "rationale" in veto, veto.replacesHuman], [["c-1"], false, null]);
assert.deepEqual(core.validateIntent(presence, veto, { entityId: "e1", citations: bundleCitations }).problems, []);
assert.equal(core.validateIntent(presence, { ...veto, reason: "made-up" }, { entityId: "e1", citations: [] }).ok, false);
const vetoed = core.projectField(presence, veto, 2);
assert.deepEqual([vetoed.allowedActions, vetoed.effective, vetoed.humanDecisionRevision], [["enter-value"], null, 2]);
assert.equal(core.countedFields(entity).length, 2);
const afterVeto = { ...entity, groups: [{ ...entity.groups[0], fields: [vetoed, field("office[0].title")] }] };
assert.deepEqual(core.entityProgress(afterVeto), { fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" });
assert.deepEqual(core.queueOf([entity]).map((item) => [item.position, item.total, item.status]), [[1, 1, "todo"]]);
assert.equal(core.nextUnreviewedIndex(core.queueOf([entity, entity]), 0), 1);
const resolveSource = async () => {
  throw new Error("no source in this fixture");
};
const host = core.createBundleHost({ entities: [entity], sources: [], citations: bundleCitations }, { resolveSource });
assert.deepEqual(await host.submitVerdict(veto, new AbortController().signal), { status: "accepted", revision: 2 });
assert.deepEqual(await host.submitVerdict(veto, new AbortController().signal), { status: "conflict", currentRevision: 2 });
assert.equal(host.queue[0].status, "reviewed");
assert.equal(host.serializeLedger(), core.serializeLedger([veto]));
assert.deepEqual(JSON.parse(core.serializeLedger([veto])), [veto]);
assert.deepEqual([core.ONTOLOGY_ACTION_KIND["enter-value"], core.INTENT_KEYS.length], ["assert", 15]);

// 9. The `./dom` subpath resolves from the tarball and holds the download helper.
const dom = await import("@sentropic/design-system-citation-core/dom");
assert.deepEqual(Object.keys(dom), ["downloadLedger"]);
assert.equal(typeof dom.downloadLedger, "function");

console.log("OK clean consumer: the engines, the validator logic and the bundle host behave from the installed tarball");
