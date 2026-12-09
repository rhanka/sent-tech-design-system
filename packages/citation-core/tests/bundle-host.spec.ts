import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIntent, createBundleHost, freezeDraft, nextUnreviewedIndex, projectField, serializeLedger } from "../src/index.js";
import type { BundleHost, ResolvedCitation, ValidatorBundle, ValidatorField, VerdictAction, VerdictIntent } from "../src/index.js";
import { downloadLedger } from "../src/dom/index.js";

const SHA = "b".repeat(64);
const field = (fieldKey: string, over: Partial<ValidatorField> = {}): ValidatorField => ({
  fieldKey,
  fieldPath: fieldKey,
  label: fieldKey,
  stream: { scopeRef: "case:1", subjectRef: "e1", slot: fieldKey },
  groupRole: "member",
  subjectVersion: "v1",
  expectedRevision: 1,
  proposed: { value: "Mayor", valueRef: { revision: 1, digest: SHA } },
  effective: { value: "Mayor", valueRef: { revision: 1, digest: SHA }, by: "ai" },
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
const citations: ResolvedCitation[] = [];
const bundle = (): ValidatorBundle => ({
  entities: [
    { entityId: "e1", label: "Entity 1", groups: [{ groupId: "office[0]", label: "Office", occurrence: 0, fields: [presence, field("office[0].title"), field("office[0].since")] }], sourceIds: [] },
    { entityId: "e2", label: "Entity 2", groups: [{ groupId: "name", label: "Name", occurrence: 0, fields: [{ ...field("name"), stream: { scopeRef: "case:1", subjectRef: "e2", slot: "name" } }] }], sourceIds: [] },
  ],
  sources: [],
  citations,
  policy: { describeCap: "all", inlineTopK: 3 },
});
const resolveSource = async (): Promise<never> => Promise.reject({ code: "unsupported", message: "no source" });
const live = new AbortController().signal;
const find = (host: BundleHost, fieldKey: string): ValidatorField => {
  const found = host.entity.groups.flatMap((group) => group.fields).find((candidate) => candidate.fieldKey === fieldKey);
  if (found === undefined) throw new Error(`no field ${fieldKey}`);
  return found;
};
const intentFor = (host: BundleHost, fieldKey: string, action: VerdictAction, input: Parameters<typeof buildIntent>[1] = {}): VerdictIntent =>
  buildIntent(freezeDraft(host.entity.entityId, find(host, fieldKey), action), input, citations);

describe("six-row projection", () => {
  it("a rejected field offers enter-value only", async () => {
    const host = createBundleHost(bundle(), { resolveSource });
    expect(await host.submitVerdict(intentFor(host, "office[0].title", "reject", { reason: "contradicted" }), live)).toEqual({ status: "accepted", revision: 2 });
    const rejected = find(host, "office[0].title");
    expect([rejected.allowedActions, rejected.effective, rejected.humanDecisionRevision, rejected.humanSelectedValueRef, rejected.status]).toEqual([["enter-value"], null, 2, null, "decided"]);
    // The value entered after the veto replaces it and is selected unsealed: revision only, no digest.
    expect(await host.submitVerdict(intentFor(host, "office[0].title", "enter-value", { value: "Councillor" }), live)).toEqual({ status: "accepted", revision: 3 });
    const restored = find(host, "office[0].title");
    expect([restored.allowedActions, restored.effective, restored.humanSelectedValueRef]).toEqual([["correct", "reject"], { value: "Councillor", valueRef: { revision: 3 }, by: "human" }, { revision: 3 }]);
  });

  it("a presence field never offers correct, whatever was accepted on it", () => {
    const written: VerdictIntent = { ...buildIntent(freezeDraft("e1", presence, "enter-value"), { value: "yes" }, citations) };
    for (const action of ["confirm", "correct", "reject", "enter-value", "uncertain", "ask"] as const) {
      const next = projectField(presence, { ...written, action }, 2);
      expect(next.allowedActions).not.toContain("correct");
      expect(projectField(next, { ...written, action: "enter-value" }, 3).allowedActions).toEqual(["reject"]);
    }
    expect(projectField({ ...presence, groupRole: "member", readOnly: true }, { ...written, action: "confirm" }, 2).allowedActions).toEqual(["reject"]);
    expect(projectField({ ...presence, groupRole: "member" }, { ...written, action: "confirm" }, 2).allowedActions).toEqual(["correct", "reject"]);
  });

  it("a confirm keeps the judged target as it is, digest included; an inquiry leaves the actions unchanged", () => {
    const confirm = buildIntent(freezeDraft("e1", presence, "confirm"), {}, citations);
    const confirmed = projectField(presence, { ...confirm, judgedValueRef: { revision: 1 } }, 2);
    expect([confirmed.humanSelectedValueRef, confirmed.effective]).toEqual([{ revision: 1, digest: SHA }, { value: "Mayor", valueRef: { revision: 1, digest: SHA }, by: "ai" }]);
    const asked = projectField(presence, { ...confirm, action: "ask", question: "Which office?" }, 2);
    expect([asked.allowedActions, asked.effective, asked.humanDecisionRevision, asked.status, asked.expectedRevision]).toEqual([presence.allowedActions, null, null, "open-inquiry", 2]);
    expect(projectField({ ...presence, proposed: "not-shown" }, { ...confirm, action: "enter-value", value: "yes" }, 2).allowedActions).toEqual(["enter-value"]);
  });
});

describe("bundle host", () => {
  it("a reload restores drafts and recorded intents", async () => {
    let saved = "";
    const host = createBundleHost(bundle(), { resolveSource, onChange: (journal) => void (saved = JSON.stringify(journal)) });
    await host.submitVerdict(intentFor(host, "office[0].title", "correct", { value: "Councillor", rationale: "Minutes of 4 March" }), live);
    await host.submitVerdict(intentFor(host, "office[0].title", "reject", { reason: "contradicted" }), live);
    host.saveDraft(freezeDraft("e1", find(host, "office[0].since"), "ask"), { question: "Since which year" });
    host.navigate("next");

    const reloaded = createBundleHost(bundle(), { resolveSource, journal: JSON.parse(saved) });
    expect(reloaded.recordedIntents()).toEqual(host.recordedIntents());
    expect(reloaded.recordedIntents().map((intent) => [intent.action, intent.expectedRevision, intent.replacesHuman])).toEqual([["correct", 1, null], ["reject", 2, 2]]);
    expect(reloaded.draftOf("e1", "office[0].since")).toEqual({ draft: freezeDraft("e1", field("office[0].since"), "ask"), input: { question: "Since which year" } });
    expect(reloaded.entity.entityId).toBe("e2");
    reloaded.navigate("previous");
    expect(find(reloaded, "office[0].title")).toEqual(find(Object.assign(host, void host.navigate("previous")), "office[0].title"));
    expect(reloaded.queue).toEqual(host.queue);
    expect(reloaded.journal()).toEqual({ ...JSON.parse(saved), entityId: "e1" });
    expect(() => createBundleHost({ ...bundle(), entities: [] }, { resolveSource, journal: JSON.parse(saved) })).toThrow("does not replay");
  });

  it("keeps the draft on conflict and on failed, drops it once accepted", async () => {
    const host = createBundleHost(bundle(), { resolveSource });
    const draft = freezeDraft("e1", find(host, "office[0].title"), "correct");
    host.saveDraft(draft, { value: "Councillor" });
    await host.submitVerdict(intentFor(host, "office[0].title", "confirm"), live);
    expect(await host.submitVerdict(buildIntent(draft, { value: "Councillor" }, citations), live)).toEqual({ status: "conflict", currentRevision: 2 });
    expect(await host.submitVerdict({ ...intentFor(host, "office[0].title", "correct", { value: "Councillor" }), replacesHuman: null }, live)).toEqual({
      status: "failed",
      message: "intent: replacesHuman is not the latest human decision",
    });
    const aborted = new AbortController();
    aborted.abort();
    expect(await host.submitVerdict(intentFor(host, "office[0].title", "correct", { value: "Councillor" }), aborted.signal)).toEqual({ status: "failed", message: "aborted" });
    expect(await host.submitVerdict({ ...intentFor(host, "office[0].title", "confirm"), fieldKey: "nowhere" }, live)).toEqual({ status: "failed", message: "intent: no such field in the bundle" });
    expect(host.draftOf("e1", "office[0].title")?.input).toEqual({ value: "Councillor" });
    expect(host.recordedIntents()).toHaveLength(1);
    // The reviewer starts again from the current state: that draft is done once its intent is accepted.
    const fresh = freezeDraft("e1", find(host, "office[0].title"), "correct");
    host.saveDraft(fresh, { value: "Councillor" });
    expect(await host.submitVerdict(buildIntent(fresh, { value: "Councillor" }, citations), live)).toEqual({ status: "accepted", revision: 3 });
    expect(host.draftOf("e1", "office[0].title")).toBeNull();
    host.saveDraft(draft, {});
    host.discardDraft("e1", "office[0].title");
    expect(host.journal().drafts).toEqual([]);
  });

  it("exposes the ValidatorHost surface and navigates the queue", async () => {
    const host = createBundleHost(bundle(), { resolveSource });
    expect([host.sources, host.citations, host.policy, host.resolveSource]).toEqual([[], [], { describeCap: "all", inlineTopK: 3 }, resolveSource]);
    expect(host.queue.map((item) => [item.position, item.total, item.fieldsDecided, item.fieldsTotal, item.status])).toEqual([[1, 2, 0, 3, "todo"], [2, 2, 0, 1, "todo"]]);
    host.navigate("previous");
    expect(host.entity.entityId).toBe("e1");
    host.navigate("next");
    host.navigate("next");
    expect(host.entity.entityId).toBe("e2");
    await host.submitVerdict(intentFor(host, "name", "confirm"), live);
    expect(host.queue[1]).toMatchObject({ fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" });
    host.navigate("next-unreviewed");
    expect(host.entity.entityId).toBe("e1");
    // Rejecting the presence field removes its two members from the count: the entity is reviewed.
    await host.submitVerdict(intentFor(host, "office[0].__presence", "reject", { reason: "contradicted" }), live);
    expect(host.queue[0]).toMatchObject({ fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" });
    expect(nextUnreviewedIndex(host.queue, 0)).toBeNull();
    host.navigate("next-unreviewed");
    host.navigate({ entityId: "unknown" });
    expect(host.entity.entityId).toBe("e1");
    expect(() => createBundleHost({ ...bundle(), entities: [] }, { resolveSource }).entity).toThrow("no entity");
  });

  it("serialises the recorded intents as a stable JSON array and hands the text to the download helper", async () => {
    const host = createBundleHost(bundle(), { resolveSource });
    const intent = intentFor(host, "office[0].title", "correct", { value: null, rationale: "No office held" });
    await host.submitVerdict(intent, live);
    const text = host.serializeLedger();
    expect(JSON.parse(text)).toEqual([intent]);
    expect(text).toBe(serializeLedger([Object.fromEntries(Object.entries(intent).reverse()) as unknown as VerdictIntent]));
    expect(text.endsWith("]\n")).toBe(true);
    expect(serializeLedger([])).toBe("[]\n");

    const calls: unknown[] = [];
    const link = { href: "", download: "", click: () => calls.push(["click", link.download, link.href.startsWith("blob:")]), remove: () => calls.push("remove") };
    const doc = { createElement: (tag: string) => (calls.push(tag), link), body: { append: (node: unknown) => calls.push(node === link) } };
    downloadLedger(text, "verdicts.json", doc as unknown as Document);
    expect(calls).toEqual(["a", true, ["click", "verdicts.json", true], "remove"]);
  });
});

describe("purity", () => {
  it("has no import of Engram's reducer: the two modules import package-internal files only", () => {
    const imports = (file: string): string[] =>
      [...readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8").matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1] as string);
    expect(imports("validator.ts")).toEqual(["./contract.js", "./contractGuards.js"]);
    expect(imports("bundleHost.ts")).toEqual(["./contract.js", "./validator.js"]);
    expect(imports("dom/index.ts")).toEqual([]);
    for (const file of ["validator.ts", "bundleHost.ts"]) {
      const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      expect(source).not.toMatch(/reduceEntries|sealEntry|annotation-trust|\bdocument\b|\bwindow\b|localStorage|crypto/);
    }
  });
});
