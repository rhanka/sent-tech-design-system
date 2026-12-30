import { expect, it } from "vitest";
import { measureBundleLabel } from "../../src/layout/bundleLabel.js";
import { measureWholeEdgeLabel, preservesEdgeLabelWords } from "../../src/layout/measure.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";

const edgeRequest = (text: string, availableWidth: number) => ({
  text, availableWidth, role: "edge-label" as const, allocatedLines: 12, folded: false,
});

it.each(["/", "-", ".", "_", "·"])("accepts an edge label break after %s", separator => {
  const text = `avant${separator}après`;
  expect(preservesEdgeLabelWords(text, [`avant${separator}`, "après"])).toBe(true);
  expect(preservesEdgeLabelWords(text, ["avan", `t${separator}après`])).toBe(false);
});

it("preserves a legal slash break and its width at desktop and in folded rows", () => {
  const measure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const text = "Envoie au registre partagé les entrées/sorties du mois";
  const request = edgeRequest(text, 400);
  const expected = measure(request);
  expect(expected.lines).toEqual(["Envoie au registre partagé les entrées/", "sorties du mois"]);
  expect(measureWholeEdgeLabel(measure, request)).toEqual(expected);

  const folded = measure(edgeRequest(text, 296));
  const chip = measureBundleLabel([text], measure);
  expect(chip.groups[0]?.lines).toEqual(folded.lines);
  expect(chip.layout.width).toBe(320);
});

it("widens only for the longest unbreakable piece and wraps the rest", () => {
  const measure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const word = "inventairecartographiqueintercommunal";
  const request = edgeRequest(`Publie ${word} dans le registre`, 136);
  const ink = measure(edgeRequest(word, Infinity));
  const layout = measureWholeEdgeLabel(measure, request);
  expect(layout.lines).toEqual(["Publie", word, "dans le registre"]);
  expect(layout.width).toBe(ink.width);
});

it("keeps a Chinese label whole and wraps a URL only at separators", () => {
  const measure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const chinese = "数据处理系统将每月的收入和支出发送给所有需要查阅登记记录的工作人员和管理人员";
  const url = "https://registre.example.net/operations/rapports/entrees-sorties/juin/archives.html";
  expect(measureWholeEdgeLabel(measure, edgeRequest(chinese, 296)).lines).toEqual([chinese]);
  const webLayout = measureWholeEdgeLabel(measure, edgeRequest(url, 296));
  expect(webLayout.lines.length).toBeGreaterThan(1);
  expect(preservesEdgeLabelWords(url, webLayout.lines)).toBe(true);
  expect(webLayout.width).toBeLessThanOrEqual(296);
});

it("keeps a finite width when the custom measurer omits line widths", () => {
  const measure = cardLineMeasurer((_text, _role, width) => ({
    lines: width < 100 ? ["unbreak", "able"] : ["unbreakable"], tooWide: false,
  }));
  expect(Number.isFinite(measureWholeEdgeLabel(measure, edgeRequest("unbreakable", 40)).width)).toBe(true);
});
