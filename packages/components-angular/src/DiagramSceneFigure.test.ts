// @vitest-environment jsdom
import "@angular/compiler";
import { TestBed } from "@angular/core/testing";
import { BrowserTestingModule, platformBrowserTesting } from "@angular/platform-browser/testing";
import { afterEach, expect, it, vi } from "vitest";
import { legendWordLocales, legendWordsCases } from "../../diagram-canvas/test-support/legendWordsFixture.js";
import { DiagramSceneFigure } from "../dist/index.js";
import { diagramTextRows } from "../dist/DiagramSceneFigure.js";
import { atlasTitles, expectAtlasTitles } from "../../diagram-canvas/tests/host-support/atlasTitles.js";

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => {
  TestBed.resetTestingModule();
  document.documentElement.removeAttribute("lang");
});

it.each(legendWordLocales.flatMap(legendWordsCases).filter(test => !test.authored))("Angular $props.locale: $name", ({ props, rows }) => {
  const fixture = TestBed.createComponent(DiagramSceneFigure);
  for (const [key, value] of Object.entries(props)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  expect(Array.from(root.querySelectorAll(".st-diagramSceneFigure-legendLabel"), el => el.textContent)).toEqual(rows);
  // Text rows describe the relationships. Generic status swatches are
  // visual keys, while ArchiMate names are part of each description.
  if (props.document.profileRefs.includes("archimate@2")) {
    const text = diagramTextRows(props).join(" ");
    for (const row of rows) expect(text).toContain(row);
  } else if (rows.length > 1) {
    expect(diagramTextRows(props).join(" ")).toContain(rows[1]);
  }
  fixture.destroy();
  expect(root.querySelector("figure")).toBeNull();
});

it.each(legendWordLocales)("%s Angular keeps the Atlas title size", locale => {
  const props = atlasTitles(locale);
  const fixture = TestBed.createComponent(DiagramSceneFigure);
  for (const [key, value] of Object.entries(props)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  expectAtlasTitles(fixture.nativeElement, props);
  fixture.destroy();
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
