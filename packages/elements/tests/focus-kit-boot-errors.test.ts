// @vitest-environment jsdom
// Boot error reporting for the standalone Focus kit renderer (dossier-entry).
// A dossier whose diagram section carries neither an inline scene nor a views
// companion must fail loudly: the boot logs the error to the console and the
// alert names the failing diagram and the missing companion, instead of the
// previous silent "The dossier could not be loaded." with no console output.
import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalJson } from "@sentropic/focus/editing";
import decisionV1 from "./fixtures/focus-artifact/decision-v1.json";
import report from "./fixtures/focus-artifact/report.json";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const dispose of cleanups.splice(0).reverse()) dispose();
  document.body.replaceChildren();
  delete (globalThis as Record<string, unknown>).__stDossierReview;
  vi.restoreAllMocks();
  vi.resetModules();
});

function embedDocument(doc: unknown): void {
  const main = document.createElement("main");
  main.setAttribute("data-st-dossier-page", "");
  main.setAttribute("aria-busy", "true");
  document.body.append(main);
  const script = document.createElement("script");
  script.setAttribute("type", "application/octet-stream");
  script.setAttribute("data-st-dossier-document", "");
  script.textContent = Buffer.from(canonicalJson(doc)).toString("base64");
  document.body.append(script);
}

async function waitForBoot(): Promise<void> {
  for (let i = 0; i < 50; i++) {
    const page = document.querySelector("[data-st-dossier-page]");
    if (page !== null && !page.hasAttribute("aria-busy")) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("boot did not settle");
}

describe("standalone kit boot error reporting", () => {
  it("logs the boot error to the console and names the failing diagram and missing companion", async () => {
    // decision-v1's diagram section carries only an ecosystem: mermaid source,
    // no inline scene, and no views companion is embedded: the boot must fail
    // loudly instead of swallowing the DossierDiagramError in a bare catch.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    embedDocument(decisionV1);
    await import("../src/element/dom/dossier-entry.js");
    await waitForBoot();

    expect(errorSpy).toHaveBeenCalled();
    const logged = errorSpy.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("diagram-1");
    expect(logged).toMatch(/scene or a views companion/i);

    const alert = document.querySelector("[data-st-dossier-page] [role='alert']");
    expect(alert).not.toBeNull();
    const text = alert?.textContent ?? "";
    expect(text).toContain("The dossier could not be loaded");
    expect(text).toContain("diagram-1");
    expect(text).toMatch(/scene or a views companion/i);
  }, 30_000);

  it("still reports a generic boot failure with its detail (invalid embedded JSON)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const main = document.createElement("main");
    main.setAttribute("data-st-dossier-page", "");
    main.setAttribute("aria-busy", "true");
    document.body.append(main);
    const script = document.createElement("script");
    script.setAttribute("type", "application/octet-stream");
    script.setAttribute("data-st-dossier-document", "");
    script.textContent = Buffer.from("{invalid json").toString("base64");
    document.body.append(script);
    await import("../src/element/dom/dossier-entry.js");
    await waitForBoot();

    expect(errorSpy).toHaveBeenCalled();
    const alert = document.querySelector("[data-st-dossier-page] [role='alert']");
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain("The dossier could not be loaded");
  }, 30_000);

  it("boots cleanly with no console error when the document has no diagram sections", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    embedDocument(report);
    await import("../src/element/dom/dossier-entry.js");
    await waitForBoot();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(document.querySelector("[data-st-dossier-page] [role='alert']")).toBeNull();
    expect(document.querySelector("[data-st-dossier]")).not.toBeNull();
  }, 30_000);
});
