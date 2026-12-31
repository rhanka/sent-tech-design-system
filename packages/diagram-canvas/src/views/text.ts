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

/** Prefer whole words. Wrap a single overlong identifier within the fixed card. */
export function wrapText(text: string, role: TextRole, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/)) {
      const next = line === "" ? word : `${line} ${word}`;
      if (textWidth(next, role, size) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      if (textWidth(word, role, size) > width) {
        line = "";
        for (const character of word) {
          if (line && textWidth(line + character, role, size) > width) { lines.push(line); line = ""; }
          line += character;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

/** The shortest room where a text takes at most `count` lines. No word is cut. */
export function tightest(text: string, role: TextRole, size: number, count = 1): number {
  const words = text.split(/\s+/).filter(Boolean);
  let low = Math.ceil(words.reduce((max, word) => Math.max(max, textWidth(word, role, size)), 0));
  let high = Math.ceil(textWidth(words.join(" "), role, size));
  if (count === 1) return high;
  while (low < high) {
    const room = Math.floor((low + high) / 2);
    if (wrapText(text, role, size, room).length <= count) high = room;
    else low = room + 1;
  }
  return low;
}

export const LABEL = { size: 18, line: 22, padX: 14, padY: 5, maxWidth: 230 } as const;

export function labelWordWidth(label: string, size: number): number {
  return label.split(/[ \n]+/).reduce((width, word) => Math.max(width, textWidth(word, "edge-label", size)), 0);
}

/** The pill of a link label. A wide drawing asks for a larger text, never a notation. */
export function labelSize(label: string, size: number = LABEL.size, room = LABEL.maxWidth * (size / LABEL.size)): { readonly width: number; readonly height: number; readonly lines: readonly string[] } {
  const k = size / LABEL.size, lines = wrapText(label, "edge-label", size, Math.max(room, labelWordWidth(label, size)));
  const width = Math.ceil(lines.reduce((max, line) => Math.max(max, textWidth(line, "edge-label", size)), 0) + 2 * LABEL.padX * k);
  return { width, height: lines.length * LABEL.line * k + 2 * LABEL.padY * k, lines };
}
