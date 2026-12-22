import { readFileSync, readdirSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import Badge from "./lib/Badge.svelte";
import DecisionDossier from "./lib/DecisionDossier.svelte";
import KpiCard from "./lib/KpiCard.svelte";
import { browserDossierStorage } from "./lib/decision-dossier.js";
import { sample, scene } from "./decision-dossier.fixture.js";

const setup = (props: Record<string, unknown> = {}) => render(DecisionDossier, { document: sample(), locale: "en", components: { Kpi: KpiCard }, ...props });
const yaml = () => screen.getByRole("region", { name: "Text of the YAML answer" }).textContent!;
const copyStatus = () => document.querySelector("[data-dossier-answer] [role=status]")!.textContent;
const clipboard = (writeText: unknown) => Object.defineProperty(navigator, "clipboard", { configurable: true, value: writeText === undefined ? undefined : { writeText } });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  clipboard(undefined);
});

describe("DecisionDossier content", () => {
  it("shows the document title, the context, and visuals at every level", () => {
    const { container } = setup();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Choose a queue");
    expect(screen.getByRole("article", { name: "Choose a queue" })).toBeTruthy();
    const visual = (id: string) => container.querySelector(`[data-dossier-visual="${id}"]`)!;
    expect(visual("platform").querySelectorAll("[data-scene-occurrence]").length).toBeGreaterThanOrEqual(3);
    expect(visual("latency").querySelector("svg")).toBeTruthy();
    expect(visual("latency").closest("[data-dossier-question]")!.getAttribute("data-dossier-question")).toBe("q-engine");
    expect(visual("shot").closest("[data-dossier-option]")!.getAttribute("data-dossier-option")).toBe("alpha");
    expect(within(visual("shot") as HTMLElement).getByAltText("Alpha console")).toBeTruthy();
    expect(visual("kpi").closest("[data-dossier-annex]")!.textContent).toContain("Monthly cost");
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("prints author content as text and drops handlers from slot props", () => {
    const { container } = setup();
    expect(container.querySelector("img[src=x]")).toBeNull();
    expect(container.querySelector('[data-dossier-option="beta"]')!.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.querySelector("[onclick]")).toBeNull();
    expect(container.querySelector('[data-dossier-visual="kpi"] [style*="red"]')).toBeNull();
  });

  it("marks the recommended option only", () => {
    const { container } = setup();
    expect([...container.querySelectorAll("[data-dossier-option]")].filter((card) => card.textContent!.includes("Recommended")).map((card) => card.getAttribute("data-dossier-option"))).toEqual(["alpha"]);
  });

  it("folds a zone, never a leaf card", async () => {
    const { container } = setup();
    const figure = within(container.querySelector('[data-dossier-visual="platform"]') as HTMLElement);
    expect(figure.queryByRole("button", { name: /Queue|Client/ })).toBeNull();
    await fireEvent.click(figure.getByRole("button", { name: "Collapse Platform" }));
    expect(figure.getByRole("button", { name: "Expand Platform" }).getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(figure.getByRole("button", { name: "Unfold all" }));
    expect(figure.getByRole("button", { name: "Collapse Platform" })).toBeTruthy();
  });

  it("lists the structure issues instead of a partial dossier", () => {
    setup({ document: { ...sample(), title: "" } });
    expect(screen.getByRole("alert").textContent).toContain("title is required");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps the rest of the dossier when one visual fails or has no component", () => {
    const document = sample();
    const broken = { ...scene, relations: { "relation:in": { id: "relation:in" } } };
    Object.assign(document.context!, { visuals: [{ id: "bad", kind: "diagram", title: "Broken map", scene: broken }] });
    const { container } = setup({ document, components: {} });
    expect(container.querySelector('[data-dossier-visual="bad"] [role=alert]')!.textContent).toContain("Broken map");
    expect(container.querySelector('[data-dossier-visual="kpi"] [role=alert]')!.textContent).toContain("Kpi");
    expect(yaml()).toContain("dossier: decision:queue");
  });

  it("says why the engine refused a scene instead of showing an empty frame", async () => {
    const document = sample();
    Object.assign(document.context!, { visuals: [{ id: "bad", kind: "diagram", title: "Unknown profile", scene: { ...scene, profileRefs: ["nope@9"] } }] });
    const { container } = setup({ document });
    await tick();
    expect(container.querySelector('[data-dossier-visual="bad"] [role=alert]')!.textContent).toContain("Unknown profile");
  });

  it("renders the kinds and the charts a host adds", () => {
    const document = sample();
    Object.assign(document.context!, { visuals: [{ id: "custom", kind: "badge" }, { id: "gauge", kind: "chart", title: "Gauge", chart: "kpi", props: { value: 3 } }] });
    const { container } = setup({ document, visuals: { badge: Badge }, charts: { kpi: KpiCard } });
    expect(container.querySelector('[data-dossier-visual="custom"] .st-badge')).toBeTruthy();
    expect(container.querySelector('[data-dossier-visual="gauge"]')!.textContent).toContain("3");
  });
});

describe("DecisionDossier answer", () => {
  it("starts unanswered: the recommendation is a badge, not a choice", async () => {
    clipboard(vi.fn().mockResolvedValue(undefined));
    const onAnswer = vi.fn();
    const { container } = setup({ onAnswer });
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).filter(({ checked }) => checked)).toEqual([]);
    expect(container.querySelector('[data-dossier-option="alpha"]')!.textContent).toContain("Recommended");
    expect(screen.getByText("2 without a choice")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Copy the answer" }));
    expect(onAnswer.mock.calls[0]![0].answer.questions.map(({ optionId }: { optionId: unknown }) => optionId)).toEqual([null, null]);
    expect(yaml()).not.toContain("alpha");
  });

  it("clears a choice and moves the focus back to the options", async () => {
    setup();
    expect(screen.queryByRole("button", { name: /Clear the choice/ })).toBeNull();
    await fireEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    await fireEvent.click(screen.getByRole("button", { name: "Clear the choice Q1" }));
    expect((screen.getByRole("radio", { name: /Beta/ }) as HTMLInputElement).checked).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Alpha/ }));
    expect(yaml().match(/sans_reponse/g)).toHaveLength(2);
  });

  it.each<[string, () => Record<string, unknown>]>([
    ["document", () => ({ document: { ...sample(), cursor: "round:2" } })],
    ["storage", () => ({ storage: { load: () => null, save: () => {} } })],
    ["visuals", () => ({ visuals: { badge: Badge } })],
  ])("keeps the choice and the comments when %s is replaced", async (_name, props) => {
    const { rerender } = setup();
    await fireEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    await fireEvent.input(screen.getByLabelText("Comment Q2"), { target: { value: "typed" } });
    await fireEvent.input(screen.getByLabelText("General comment"), { target: { value: "general" } });
    await rerender(props());
    expect((screen.getByRole("radio", { name: /Beta/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Comment Q2") as HTMLTextAreaElement).value).toBe("typed");
    expect(yaml()).toContain("option: beta");
    expect(yaml()).toContain('commentaire_general: "general"');
  });

  it("keeps the comments through an invalid document", async () => {
    const { rerender } = setup();
    await fireEvent.input(screen.getByLabelText("Comment Q1"), { target: { value: "typed" } });
    await rerender({ document: { ...sample(), title: "" } });
    expect(screen.queryByRole("textbox")).toBeNull();
    await rerender({ document: sample() });
    expect(yaml()).toContain('commentaire: "typed"');
  });

  it("is read back unchanged by a YAML parser", async () => {
    setup();
    const [first, general] = ['Colon: and # hash\n\n---\n- "quote"\ttab\n... end é 🙂', "  yes  "];
    await fireEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    await fireEvent.input(screen.getByLabelText("Comment Q1"), { target: { value: first } });
    await fireEvent.input(screen.getByLabelText("General comment"), { target: { value: general } });
    expect(parseYaml(yaml())).toEqual({
      dossier: "decision:queue", tour: "round:1",
      questions: { q1: { choix: "B", option: "beta", commentaire: first }, q2: { choix: "sans_reponse", option: "", commentaire: "" } },
      commentaire_general: "yes",
    });
  });

  it("puts the choice and every comment in one YAML block", async () => {
    setup();
    await fireEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    await fireEvent.input(screen.getByLabelText("Comment Q1"), { target: { value: "Faster" } });
    await fireEvent.input(screen.getByLabelText("General comment"), { target: { value: "Go" } });
    expect(yaml()).toBe([
      "dossier: decision:queue", "tour: round:1", "questions:",
      "  # Q1 — Engine -> Beta", "  q1:", "    choix: B", "    option: beta", '    commentaire: "Faster"',
      "  # Q2 — Which region? -> sans réponse", "  q2:", "    choix: sans_reponse", '    option: ""', '    commentaire: ""',
      'commentaire_general: "Go"', "",
    ].join("\n"));
    expect(screen.getByText("1 of 2 off the recommendation")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Reset to recommended" }));
    expect(yaml()).toContain("option: alpha");
    expect((screen.getByRole("radio", { name: /Alpha/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("copies the YAML, emits onAnswer, and stops saying « copied » after a change", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    const onAnswer = vi.fn();
    setup({ onAnswer });
    await fireEvent.click(screen.getByRole("button", { name: "Copy the answer" }));
    await vi.waitFor(() => expect(copyStatus()).toBe("Answer copied"));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(yaml());
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ yaml: yaml() }));
    await fireEvent.click(screen.getByRole("radio", { name: /South/ }));
    expect(copyStatus()).toBe("");
  });

  it("falls back to a selected text area that stays up to date", async () => {
    setup();
    await fireEvent.click(screen.getByRole("button", { name: "Copy the answer" }));
    const field = await vi.waitFor(() => screen.getByLabelText("Text of the YAML answer") as HTMLTextAreaElement);
    expect(document.activeElement).toBe(field);
    expect(field.selectionEnd - field.selectionStart).toBe(field.value.length);
    await fireEvent.click(screen.getByRole("radio", { name: /South/ }));
    expect(field.value).toContain("option: south");
  });

  it("restores the draft of the same dossier from the injected storage", async () => {
    const storage = browserDossierStorage();
    setup({ storage });
    await fireEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    await fireEvent.input(screen.getByLabelText("Comment Q2"), { target: { value: "Near users" } });
    cleanup();
    setup({ storage });
    await tick();
    expect((screen.getByRole("radio", { name: /Beta/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Comment Q2") as HTMLTextAreaElement).value).toBe("Near users");
  });

  it("says when the draft cannot be saved", async () => {
    setup({ storage: { load: () => null, save: () => { throw new Error("quota"); } } });
    await fireEvent.input(screen.getByLabelText("General comment"), { target: { value: "x" } });
    expect(screen.getByRole("alert").textContent).toContain("not saved");
    expect(yaml()).toContain('commentaire_general: "x"');
  });

  it("shows the chosen option as text, without inputs, comments or YAML, in read-only mode", async () => {
    const storage = { load: vi.fn(() => JSON.stringify({ version: 1, choices: { "q-engine": "beta" } })), save: vi.fn() };
    const { container, rerender } = setup({ readOnly: true, storage });
    for (const role of ["radio", "radiogroup", "textbox"]) expect(screen.queryByRole(role)).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy the answer" })).toBeNull();
    expect(container.textContent).not.toContain("commentaire_general");
    expect(container.textContent).toContain("Recommended");
    expect(screen.getByRole("button", { name: "Collapse Platform" })).toBeTruthy();
    const chosen = [...container.querySelectorAll("[data-dossier-option]")].filter((card) => card.textContent!.includes("Selected option"));
    expect(chosen.map((card) => card.getAttribute("data-dossier-option"))).toEqual(["beta"]);
    expect(chosen[0]!.className).toContain("--selected");
    expect(storage.save).not.toHaveBeenCalled();
    await rerender({ readOnly: false });
    await fireEvent.click(screen.getByRole("radio", { name: /South/ }));
    expect(storage.save).toHaveBeenCalled();
    expect(yaml()).toContain("option: south");
  });

  it("keeps the answers of two dossiers on one page apart", async () => {
    setup();
    setup();
    await fireEvent.click(screen.getAllByRole("radio", { name: /Beta/ })[0]!);
    expect(screen.getAllByRole("radio", { name: /Beta/ }).map((radio) => (radio as HTMLInputElement).checked)).toEqual([true, false]);
    expect(new Set([...document.querySelectorAll("[id]")].map(({ id }) => id)).size).toBe(document.querySelectorAll("[id]").length);
  });
});

it("never uses raw HTML nor the Focus package", () => {
  const folder = "src/lib/";
  const files = readdirSync(folder).filter((name) => /^(DecisionDossier.*\.svelte|decision-dossier\.ts)$/.test(name));
  expect(files.length).toBeGreaterThanOrEqual(7);
  for (const name of files) expect(readFileSync(folder + name, "utf8"), name).not.toMatch(/\{@html|@sentropic\/focus/);
});
