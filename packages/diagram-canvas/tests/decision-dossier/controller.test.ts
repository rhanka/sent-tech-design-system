import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  createDecisionDossierController,
  createDossierVisualRegistry,
  dossierLabels,
  dossierOptionLetter,
  DossierStructureError,
  isSafeImageUrl,
  isSafeLinkUrl,
  parseDossierText,
  sanitizeVisualProps,
  validateDossier,
  type DossierStorage,
} from "../../src/decision-dossier/index.js";

const dossier = () => ({
  ref: "decision:sample",
  cursor: "round:1",
  title: "Choose a queue",
  questions: [
    {
      id: "q-engine",
      question: "Which engine?",
      shortTitle: "Engine",
      recommendedOptionId: "engine-a",
      options: [{ id: "engine-a", label: "Alpha" }, { id: "engine-b", label: "Beta" }],
    },
    {
      id: "q-region",
      question: "Which region?",
      options: [{ id: "region-a", label: "North" }, { id: "region-b", label: "South" }],
    },
  ],
});
const image = { id: "shot", kind: "image", src: "./shot.png", alt: "A screen" };
const codes = (input: unknown, visualKinds?: string[]) =>
  validateDossier(input, visualKinds === undefined ? {} : { visualKinds }).issues.map(({ code, path }) => `${code} ${path}`);
const memory = (initial: string | null = null) => {
  const cells = new Map<string, string>();
  const storage: DossierStorage = { load: () => initial, save: (key, value) => { cells.set(key, value); } };
  return { storage, cells };
};
const settle = () => new Promise<void>((resolve) => { setImmediate(resolve); });

describe("structure validation", () => {
  it("accepts a minimal dossier", () => {
    expect(validateDossier(dossier()).ok).toBe(true);
  });

  it("reports every missing part with its path", () => {
    expect(codes(null)).toEqual(["not-an-object "]);
    expect(codes({ questions: [] })).toEqual(["missing-text ref", "missing-text title", "no-question questions"]);
    expect(codes({ ref: "r", title: " ", questions: [{ id: "q", question: "Q", options: [] }] }))
      .toEqual(["missing-text title", "no-option questions[0].options"]);
    expect(codes({ ref: "r", title: "t", questions: "no" })).toContain("not-a-list questions");
  });

  it("rejects duplicate and unsafe ids, and an unknown recommendation", () => {
    const input = dossier();
    input.questions[1]!.id = "q-engine";
    input.questions[1]!.options[0]!.id = "__proto__";
    input.questions[0]!.recommendedOptionId = "region-b";
    expect(codes(input)).toEqual([
      "unknown-recommendation questions[0].recommendedOptionId",
      "duplicate-id questions[1].id",
      "invalid-id questions[1].options[0].id",
    ]);
  });

  it("turns lengths into advice that never blocks", () => {
    const result = validateDossier({ ...dossier(), title: "x".repeat(5000), context: { body: "y".repeat(50_000) } });
    expect(result.ok).toBe(true);
    expect(result.advice.filter(({ code }) => code === "long-text").map(({ path }) => path)).toEqual(["title", "context.body"]);
  });

  it("allows visuals at every level and checks each of them", () => {
    const input = {
      ...dossier(),
      context: { visuals: [{ ...image }] },
      annexes: [{ id: "annex", title: "Annex", visuals: [{ id: "c", kind: "component", name: "Meter" }] }],
    };
    Object.assign(input.questions[0]!, { visuals: [{ id: "d", kind: "diagram", title: "D", scene: { profileRefs: [], entities: {}, relations: {} } }] });
    Object.assign(input.questions[0]!.options[0]!, { visuals: [{ id: "b", kind: "chart", title: "B", chart: "bar", props: {} }] });
    expect(codes(input)).toEqual([]);

    Object.assign(input.context.visuals[0]!, { alt: "" });
    Object.assign(input.questions[0]!.options[0]!, { visuals: [{ id: "b", kind: "chart", title: "B" }] });
    Object.assign(input.questions[1]!, { visuals: [{ id: "d2", kind: "diagram", title: "D", scene: { nodes: [] } }, { id: "z", kind: "map" }] });
    expect(codes(input)).toEqual([
      "missing-text context.visuals[0].alt",
      "missing-text questions[0].options[0].visuals[0].chart",
      "not-an-object questions[0].options[0].visuals[0].props",
      "invalid-scene questions[1].visuals[0].scene",
      "unknown-visual questions[1].visuals[1].kind",
    ]);
  });

  it("accepts a kind the host registered", () => {
    const input = { ...dossier(), context: { visuals: [{ id: "m", kind: "map", tiles: 3 }] } };
    expect(codes(input)).toEqual(["unknown-visual context.visuals[0].kind"]);
    expect(codes(input, ["map"])).toEqual([]);
  });

  it("refuses unsafe image URLs", () => {
    const withSource = (src: string) => codes({ ...dossier(), context: { visuals: [{ ...image, src }] } });
    expect(withSource("java\nscript:alert(1)")).toEqual(["unsafe-url context.visuals[0].src"]);
    expect(withSource("data:image/svg+xml;base64,AAAA")).toEqual(["unsafe-url context.visuals[0].src"]);
    expect(withSource("data:image/png;base64,AAAA")).toEqual([]);
  });
});

describe("author content", () => {
  it("classifies URLs after removing the characters browsers ignore", () => {
    expect(["https://a.test/x", "/x", "#x", "mailto:a@b.test"].map(isSafeLinkUrl)).toEqual([true, true, true, true]);
    expect(["javascript:x", " JaVa\tscript:x", "data:text/html,x", "vbscript:x", ""].map(isSafeLinkUrl)).toEqual([false, false, false, false, false]);
    expect(["blob:x", "./a.png", "file:///etc/x"].map(isSafeImageUrl)).toEqual([true, true, false]);
  });

  it("drops handlers, raw HTML, styles, unsafe URLs, prototype keys and cycles from props", () => {
    const cyclic: Record<string, unknown> = { value: 1 };
    cyclic["self"] = cyclic;
    const props = JSON.parse('{"__proto__":{"polluted":true},"onclick":"x","onLoad":"x","style":"x","innerHTML":"x","href":"javascript:x","label":"<b>kept as text</b>","data":[{"value":2,"onclick":"x"}]}') as Record<string, unknown>;
    const clean = sanitizeVisualProps({ ...props, cyclic, run: () => 1, bad: Number.NaN });
    expect(clean).toEqual({ label: "<b>kept as text</b>", data: [{ value: 2 }], cyclic: { value: 1 } });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it("parses text without producing HTML", () => {
    expect(parseDossierText("One **two** `three`\nnext\n\n- a\n- [b](https://b.test)\n1. c\n[x](javascript:y) <img>")).toEqual([
      { type: "paragraph", inlines: [{ type: "text", text: "One " }, { type: "strong", text: "two" }, { type: "text", text: " " }, { type: "code", text: "three" }, { type: "text", text: "\nnext" }] },
      { type: "list", ordered: false, items: [[{ type: "text", text: "a" }], [{ type: "link", text: "b", href: "https://b.test" }]] },
      { type: "list", ordered: true, items: [[{ type: "text", text: "c" }]] },
      { type: "paragraph", inlines: [{ type: "text", text: "[x](javascript:y)" }, { type: "text", text: " <img>" }] },
    ]);
    expect(parseDossierText(undefined)).toEqual([]);
  });
});

describe("controller", () => {
  it("refuses an invalid structure with its issues", () => {
    expect(() => createDecisionDossierController({ document: {} })).toThrow(DossierStructureError);
  });

  it("starts on the recommendation, or empty on request", () => {
    expect(createDecisionDossierController({ document: dossier() }).getState())
      .toMatchObject({ choices: { "q-engine": "engine-a", "q-region": null }, unanswered: 1, offRecommendation: 0, storageStatus: "none" });
    expect(createDecisionDossierController({ document: dossier(), initialChoice: "none" }).getState().unanswered).toBe(2);
  });

  it("publishes one immutable state per change", () => {
    const controller = createDecisionDossierController({ document: dossier() });
    const first = controller.getState();
    const listener = vi.fn();
    const stop = controller.subscribe(listener);
    controller.choose("q-engine", "engine-b");
    controller.setComment("q-region", "Later");
    controller.setGeneralComment("Fine");
    expect(listener).toHaveBeenCalledTimes(3);
    expect(controller.getState()).toMatchObject({ choices: { "q-engine": "engine-b" }, comments: { "q-region": "Later" }, generalComment: "Fine", offRecommendation: 1 });
    expect(first.choices["q-engine"]).toBe("engine-a");
    expect(Object.isFrozen(controller.getState())).toBe(true);
    controller.resetToRecommended();
    expect(controller.getState().offRecommendation).toBe(0);
    stop();
    controller.setGeneralComment("Unheard");
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("rejects an option of another question", () => {
    const controller = createDecisionDossierController({ document: dossier() });
    expect(() => controller.choose("q-engine", "region-a")).toThrow(RangeError);
    expect(() => controller.setComment("nope", "x")).toThrow(RangeError);
  });

  it("writes one YAML answer with every choice and comment", () => {
    const controller = createDecisionDossierController({ document: dossier() });
    controller.choose("q-engine", "engine-b");
    controller.setComment("q-engine", "  First line \r\n\r\n- second: \"line\"\n");
    controller.setGeneralComment("Say \"yes\" # not a comment");
    expect(controller.yaml()).toBe([
      "dossier: decision:sample",
      "tour: round:1",
      "questions:",
      "  # Q1 — Engine -> Beta",
      "  q1:",
      "    choix: B",
      "    option: engine-b",
      "    commentaire: |-",
      "      First line",
      "",
      "      - second: \"line\"",
      "  # Q2 — Which region?",
      "  q2:",
      "    choix: \"\"",
      "    option: \"\"",
      "    commentaire: \"\"",
      "commentaire_general: \"Say \\\"yes\\\" # not a comment\"",
      "",
    ].join("\n"));
  });

  it("keeps hostile text inside its YAML value", () => {
    const input = dossier();
    input.ref = "true";
    input.questions[0]!.shortTitle = "Engine\nq9: injected";
    const controller = createDecisionDossierController({ document: input });
    controller.setComment("q-engine", "a\n    indented: x");
    controller.setGeneralComment("x\u2028y\u0085z\u0000");
    const lines = controller.yaml().split("\n");
    expect(lines[0]).toBe('dossier: "true"');
    expect(lines).toContain("  # Q1 — Engine q9: injected -> Alpha");
    expect(lines).toContain('    commentaire: "a\\n    indented: x"');
    expect(lines).toContain('commentaire_general: "x\\u2028y\\u0085z\\u0000"');
  });

  it("numbers options past Z and quotes the letters YAML reads as booleans", () => {
    expect([0, 25, 26, 27].map(dossierOptionLetter)).toEqual(["A", "Z", "AA", "AB"]);
    const input = dossier();
    input.questions[0]!.options = Array.from({ length: 15 }, (_, index) => ({ id: `o${index}`, label: `O${index}` }));
    input.questions[0]!.recommendedOptionId = "o13";
    expect(createDecisionDossierController({ document: input }).yaml()).toContain('choix: "N"');
  });

  it("hands the answer over on submit only", () => {
    const onAnswer = vi.fn();
    const controller = createDecisionDossierController({ document: dossier(), onAnswer });
    controller.choose("q-region", "region-b");
    expect(onAnswer).not.toHaveBeenCalled();
    controller.submit();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ answer: controller.answer(), yaml: controller.yaml() });
    expect(controller.answer().questions[1]).toEqual({ questionId: "q-region", optionId: "region-b", comment: "" });
  });
});

describe("read-only mode", () => {
  it("changes, stores and emits nothing", () => {
    const { storage, cells } = memory("{}");
    const load = vi.spyOn(storage, "load");
    const onAnswer = vi.fn();
    const controller = createDecisionDossierController({ document: dossier(), storage, readOnly: true, onAnswer });
    controller.restore();
    controller.choose("q-engine", "engine-b");
    controller.setComment("q-engine", "x");
    controller.setGeneralComment("x");
    controller.resetToRecommended();
    expect(controller.submit()).toBeUndefined();
    expect(controller.getState()).toMatchObject({ readOnly: true, choices: { "q-engine": "engine-a" }, generalComment: "" });
    expect([load.mock.calls.length, cells.size, onAnswer.mock.calls.length]).toEqual([0, 0, 0]);
    controller.setReadOnly(false);
    controller.choose("q-engine", "engine-b");
    expect(cells.size).toBe(1);
  });
});

describe("storage", () => {
  const draft = JSON.stringify({ version: 1, choices: { "q-engine": "engine-b", "q-region": "gone" }, comments: { "q-engine": "stored", old: "x" }, generalComment: "stored" });

  it("restores a draft, ignores what the dossier no longer has, and saves under one key", () => {
    const { storage, cells } = memory(draft);
    const controller = createDecisionDossierController({ document: dossier(), storage });
    controller.restore();
    expect(controller.getState()).toMatchObject({ choices: { "q-engine": "engine-b", "q-region": null }, comments: { "q-engine": "stored" }, generalComment: "stored", storageStatus: "ready" });
    controller.setGeneralComment("new");
    expect([...cells.keys()]).toEqual(["sentropic:dossier:decision:sample:round:1"]);
    expect(JSON.parse([...cells.values()][0]!)).toMatchObject({ choices: { "q-engine": "engine-b" }, comments: { "q-engine": "stored" }, generalComment: "new" });
  });

  it("does not store a default choice", () => {
    const { storage, cells } = memory();
    const controller = createDecisionDossierController({ document: dossier(), storage });
    controller.setGeneralComment("x");
    expect(JSON.parse([...cells.values()][0]!).choices).toEqual({});
  });

  it("keeps an edit made while an asynchronous draft loads, and the rest of that draft", async () => {
    const saved: string[] = [];
    let deliver: (raw: string) => void = () => {};
    const storage: DossierStorage = {
      load: () => new Promise((resolve) => { deliver = resolve; }),
      save: async (_key, value) => { saved.push(value); },
    };
    const controller = createDecisionDossierController({ document: dossier(), storage });
    controller.setGeneralComment("typed");
    expect(controller.getState().storageStatus).toBe("loading");
    expect(saved).toEqual([]);
    deliver(draft);
    await settle();
    expect(controller.getState()).toMatchObject({ generalComment: "typed", comments: { "q-engine": "stored" }, storageStatus: "ready" });
    expect(JSON.parse(saved.at(-1)!)).toMatchObject({ generalComment: "typed", comments: { "q-engine": "stored" } });
  });

  it("saves one draft at a time and ends on the latest", async () => {
    const saved: string[] = [];
    const release: (() => void)[] = [];
    const storage: DossierStorage = {
      load: () => null,
      save: (_key, value) => new Promise((resolve) => { saved.push(JSON.parse(value).generalComment as string); release.push(resolve); }),
    };
    const controller = createDecisionDossierController({ document: dossier(), storage });
    for (const text of ["a", "ab", "abc"]) controller.setGeneralComment(text);
    expect(saved).toEqual(["a"]);
    release[0]!();
    await settle();
    expect(saved).toEqual(["a", "abc"]);
  });

  it("reports a failing storage and keeps the draft in memory", async () => {
    const refuse = () => { throw new Error("quota"); };
    const sync = createDecisionDossierController({ document: dossier(), storage: { load: () => "{broken", save: refuse } });
    sync.restore();
    expect(sync.getState().storageStatus).toBe("failed");
    sync.setGeneralComment("kept");
    expect(sync.getState()).toMatchObject({ generalComment: "kept", storageStatus: "failed" });
    const later = createDecisionDossierController({ document: dossier(), storage: { load: () => Promise.reject(new Error("offline")), save: () => Promise.reject(new Error("offline")) } });
    later.restore();
    await settle();
    expect(later.getState().storageStatus).toBe("failed");
  });

  it("stays silent after destroy", async () => {
    let deliver: (raw: string) => void = () => {};
    const controller = createDecisionDossierController({ document: dossier(), storage: { load: () => new Promise((resolve) => { deliver = resolve; }), save: () => {} } });
    const listener = vi.fn();
    controller.restore();
    controller.subscribe(listener);
    controller.destroy();
    deliver(draft);
    await settle();
    expect(listener).not.toHaveBeenCalled();
    expect(controller.getState().generalComment).toBe("");
  });
});

describe("shared pieces", () => {
  it("extends a registry without changing the first one", () => {
    const base = createDossierVisualRegistry({ image: 1 });
    const extended = base.extend({ map: 2, image: 3 });
    expect([base.kinds, extended.kinds, base.get("image"), extended.get("image"), extended.get("none")])
      .toEqual([["image"], ["image", "map"], 1, 3, undefined]);
  });

  it("has the same labels in both languages", () => {
    const [fr, en] = [dossierLabels("fr"), dossierLabels("en")];
    expect(Object.keys(fr)).toEqual(Object.keys(en));
    expect(Object.keys(fr.scene)).toEqual(Object.keys(en.scene));
    expect(dossierLabels("en", { copy: "Go" }).copy).toBe("Go");
  });

  it("never imports the Focus package, and its types module imports nothing", () => {
    const folder = new URL("../../src/decision-dossier/", import.meta.url);
    for (const file of readdirSync(folder)) {
      const imports = [...readFileSync(new URL(file, folder), "utf8").matchAll(/\bfrom\s+"([^"]+)"/g)].map((match) => match[1]!);
      expect(imports.filter((name) => name.includes("focus")), file).toEqual([]);
      if (file === "types.ts") expect(imports).toEqual([]);
    }
  });
});
