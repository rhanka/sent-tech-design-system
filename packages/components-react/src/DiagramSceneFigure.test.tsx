import { renderToString } from "react-dom/server";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { legendWordLocales, legendWordsCases } from "../../diagram-canvas/test-support/legendWordsFixture.js";
import { DiagramSceneFigure } from "./index.js";
import { atlasTitles, expectAtlasTitles } from "../../diagram-canvas/tests/host-support/atlasTitles.js";

it.each(legendWordLocales)("%s React keeps the Atlas title size", locale => {
  const props = atlasTitles(locale);
  const { container } = render(<DiagramSceneFigure {...props} />);
  expectAtlasTitles(container, props);
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("lang");
});

it.each(legendWordLocales.flatMap(legendWordsCases).filter(test => !test.authored))("React $props.locale: $name", ({ props: { locale, ...props }, rows }) => {
  const root = document.createElement("div");
  root.innerHTML = renderToString(<DiagramSceneFigure {...props} hostLocale={locale} />);
  expect(Array.from(root.querySelectorAll(".st-diagramSceneFigure-legendLabel"), el => el.textContent)).toEqual(rows);
});

it("follows the page language without translating authored labels", async () => {
  const { locale, ...props } = legendWordsCases("fr")[0]!.props;
  document.documentElement.lang = "fr-CA";
  const { container } = render(<DiagramSceneFigure {...props} />);
  const legend = () => container.querySelector("[data-scene-legend]")?.textContent;
  await waitFor(() => expect(legend()).toContain("Lien proposé"));
  document.documentElement.lang = "en";
  await waitFor(() => expect(legend()).toContain("Proposed link"));
  expect(legend()).toContain("Vérification");
});
