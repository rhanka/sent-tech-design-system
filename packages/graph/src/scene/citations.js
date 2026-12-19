// MIT · Studio port faea9376c
import { displayValue, citationPage, compareCodeUnits } from "./fields.js";

export function citationsByFileFrom(list, fallbackSourceFile = null) {
  const cites = Array.isArray(list) ? list : [];
  const byFile = new Map();
  for (let i = 0; i < cites.length; i++) {
    const c = cites[i];
    const file = displayValue(c?.source_file) ?? displayValue(fallbackSourceFile) ?? "(unknown source)";
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push({
      section: displayValue(c?.section) ?? null,
      quote: displayValue(c?.quote) ?? null,
      page: citationPage(c?.page),
      index: i,
    });
  }
  return [...byFile.entries()]
    .map(([file, passages]) => ({ file, count: passages.length, passages }))
    .sort((a, b) => b.count - a.count || compareCodeUnits(a.file, b.file));
}

export function citationsByFile(node) {
  return citationsByFileFrom(node?.citations, node?.source_file ?? null);
}
