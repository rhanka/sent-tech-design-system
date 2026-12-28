// @vitest-environment jsdom
import "@angular/compiler";
import { TestBed } from "@angular/core/testing";
import { BrowserTestingModule, platformBrowserTesting } from "@angular/platform-browser/testing";
import { afterEach, expect, it, vi } from "vitest";
import { legendWordsCases } from "../../diagram-canvas/test-support/legendWordsFixture.js";
import { DiagramSceneFigure } from "../dist/index.js";
import { diagramTextRows } from "../dist/DiagramSceneFigure.js";

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => {
  TestBed.resetTestingModule();
  document.documentElement.removeAttribute("lang");
});

it.each(["fr", "en"] as const)("renders the %s legend through the Angular barrel", (locale) => {
  const { props, rows } = legendWordsCases(locale)[0]!;
  const fixture = TestBed.createComponent(DiagramSceneFigure);
  for (const [key, value] of Object.entries(props)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  expect(Array.from(root.querySelectorAll(".st-diagramSceneFigure-legendLabel"), el => el.textContent)).toEqual(rows);
  expect(diagramTextRows(props).join(" ")).toContain(rows[1]);
  fixture.destroy();
  expect(root.querySelector("figure")).toBeNull();
});

it("tracks page language until the host specifies a language", async () => {
  const { locale, ...props } = legendWordsCases("fr")[0]!.props;
  document.documentElement.lang = "fr-CA";
  const fixture = TestBed.createComponent(DiagramSceneFigure);
  for (const [key, value] of Object.entries(props)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const legend = () => fixture.nativeElement.querySelector("[data-scene-legend]")?.textContent;
  await vi.waitFor(() => expect(legend()).toContain("Lien proposé"));
  document.documentElement.lang = "en";
  await vi.waitFor(() => expect(legend()).toContain("Proposed link"));
  expect(legend()).toContain("Vérification");
  fixture.componentRef.setInput("locale", locale);
  fixture.detectChanges();
  expect(legend()).toContain("Lien proposé");
});
