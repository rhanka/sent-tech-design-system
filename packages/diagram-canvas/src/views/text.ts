// Text metrics: the engine's own measurer, at any size.
import { defaultCardMeasure, sceneCardMeasure } from "../presentation/diagramCardModel.js";

export const cardMeasure = sceneCardMeasure(defaultCardMeasure);
const BASE = { kicker: 22, title: 32, body: 24, footer: 24, "edge-label": 18 } as const;
export type TextRole = keyof typeof BASE;
type MeasureRole = "kicker" | "title" | "body" | "footer";
const roleOf = (role: TextRole): MeasureRole => (role === "edge-label" ? "body" : role);

/** Width of one unbroken line. */
export function textWidth(text: string, role: TextRole, size: number): number {
  if (text === "") return 0;
  const measured = cardMeasure(text, roleOf(role), Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  const base = role === "edge-label" ? BASE.body : BASE[role];
  return Math.max(0, ...(measured.lineWidths ?? [text.length * base * 0.55])) * size / base;
}

/** Lines of a text in a width. Words are never cut; the whole text is always kept. */
export function wrapText(text: string, role: TextRole, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/)) {
      const next = line === "" ? word : `${line} ${word}`;
      if (line !== "" && textWidth(next, role, size) > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** The shortest room where a text takes at most `count` lines. No word is cut. */
export function tightest(text: string, role: TextRole, size: number, count = 1): number {
  const words = text.split(/\s+/).filter(Boolean);
  const runs = words.flatMap((_, from) => words.slice(from).map((_, more) => textWidth(words.slice(from, from + more + 1).join(" "), role, size))).sort((a, b) => a - b);
  const longest = Math.max(0, ...words.map((word) => textWidth(word, role, size)));
  return Math.ceil(runs.find((room) => room >= longest && wrapText(text, role, size, room).length <= count) ?? longest);
}

export const LABEL = { size: 18, line: 22, padX: 14, padY: 5, maxWidth: 230 } as const;
/** The pill of a link label. A wide drawing asks for a larger text, never a notation. */
export function labelSize(label: string, size: number = LABEL.size): { readonly width: number; readonly height: number; readonly lines: readonly string[] } {
  const k = size / LABEL.size, lines = wrapText(label, "edge-label", size, LABEL.maxWidth * k);
  const width = Math.ceil(Math.max(...lines.map((line) => textWidth(line, "edge-label", size))) + 2 * LABEL.padX * k);
  return { width, height: lines.length * LABEL.line * k + 2 * LABEL.padY * k, lines };
}
