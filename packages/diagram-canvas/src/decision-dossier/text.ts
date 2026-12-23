/** Author text as a small tree, so that every framework renders it without raw HTML. */

import { isSafeLinkUrl } from "./sanitize.js";

export type DossierInline =
  | { readonly type: "text" | "strong" | "code"; readonly text: string }
  | { readonly type: "link"; readonly text: string; readonly href: string };

export type DossierTextBlock =
  | { readonly type: "paragraph"; readonly inlines: readonly DossierInline[] }
  | { readonly type: "list"; readonly ordered: boolean; readonly items: readonly (readonly DossierInline[])[] };

const INLINE = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\(([^()\s]+)\)/g;
const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;

function parseInlines(text: string): DossierInline[] {
  const inlines: DossierInline[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > end) inlines.push({ type: "text", text: text.slice(end, match.index) });
    end = match.index + match[0].length;
    const [source, strong, code, label, href] = match;
    if (strong !== undefined) inlines.push({ type: "strong", text: strong });
    else if (code !== undefined) inlines.push({ type: "code", text: code });
    else if (label !== undefined && href !== undefined && isSafeLinkUrl(href)) inlines.push({ type: "link", text: label, href });
    // An unsafe link stays visible as the text the author wrote.
    else inlines.push({ type: "text", text: source });
  }
  if (end < text.length) inlines.push({ type: "text", text: text.slice(end) });
  return inlines;
}

export function parseDossierText(source: string | undefined): readonly DossierTextBlock[] {
  const blocks: DossierTextBlock[] = [];
  let lines: string[] = [];
  let items: DossierInline[][] = [];
  let ordered = false;
  const flush = (): void => {
    if (lines.length > 0) blocks.push({ type: "paragraph", inlines: parseInlines(lines.join("\n")) });
    if (items.length > 0) blocks.push({ type: "list", ordered, items });
    lines = [];
    items = [];
  };
  for (const line of (source ?? "").split(/\r\n|\r|\n/)) {
    const bullet = BULLET.exec(line)?.[1];
    const item = bullet ?? NUMBER.exec(line)?.[1];
    if (item !== undefined) {
      if (lines.length > 0 || (items.length > 0 && ordered !== (bullet === undefined))) flush();
      ordered = bullet === undefined;
      items.push(parseInlines(item));
    } else if (line.trim() === "") {
      flush();
    } else {
      if (items.length > 0) flush();
      lines.push(line.trim());
    }
  }
  flush();
  return blocks;
}
