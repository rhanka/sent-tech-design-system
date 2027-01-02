import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toggleStyle } from "../../src/presentation/foldToggle.js";

// BRIEF-BOUTON-2 direction: one rule text, one source in the engine package.
// Live hosts ship it (contracts/host.css); standalone serializers embed the
// same text. Both must stay equal, and every selector must require the fold
// button's own marker attribute so nothing matches a BPMN marker, a generic
// class or host content.

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");

describe("fold-button rule text contract", () => {
  it("ships verbatim in contracts/host.css", () => {
    const hostCss = read("../../contracts/host.css");
    expect(hostCss).toContain(toggleStyle.trim());
  });

  it("requires [data-fold-button] in every selector", () => {
    for (const line of toggleStyle.trim().split("\n")) {
      const selector = line.slice(0, line.indexOf("{"));
      expect(selector, line).toContain("[data-fold-button]");
    }
  });

  it("leaves no tag the Angular DiagramView switch cannot render", () => {
    const model = read("../../src/views/model.ts");
    const union = /readonly tag: ([^;]+);/.exec(model)?.[1] ?? "";
    const tags = [...union.matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1]).sort();
    const angular = read("../../../components-angular/src/DiagramView.ts");
    const cases = [...angular.matchAll(/@case \("([a-zA-Z]+)"\)/g)].map((m) => m[1]).sort();
    expect(cases).toEqual(tags);
  });
});
