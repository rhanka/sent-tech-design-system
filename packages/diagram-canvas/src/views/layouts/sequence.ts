// Sequence. Participants are cards on one line, time goes down, one horizontal arrow per message.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Guide, Layout, Rect, Vec } from "../model.js";
import { textWidth } from "../text.js";
import { extent } from "./tools.js";

const HEAD_GAP = 2 * spacing.routeSpacing, SELF = spacing.gapMinBlock;
export const sequence: Layout = {
  /** The exchange runs between cards; a container never takes part. */
  prepare: (graph) => ({ ...graph, cards: graph.cards.filter((card) => !card.container).map(card => ({
    ...card, parent: undefined, pins: { ...card.pins, participantKind: card.pins?.participantKind ?? card.type },
  })) }),
  place(input) {
    const { graph } = input, cards = graph.cards;
    const index = new Map(cards.map((card, i) => [card.id, i]));
    const pill = Math.max(32, ...graph.links.filter((link) => link.label).map((link) => input.labelSize(link).height));
    const ROW = pill + spacing.routeSpacing;
    // Centres: headers never touch, and a message is always longer than its label.
    const cx: number[] = [];
    cards.forEach((card, i) => {
      if (i === 0) { cx.push(extent(input, card.id).x.before); return; }
      let at = cx[i - 1]! + extent(input, cards[i - 1]!.id).x.after + HEAD_GAP + extent(input, card.id).x.before;
      for (const link of graph.links) {
        const a = index.get(link.from)!, b = index.get(link.to)!;
        if (a !== b && Math.max(a, b) === i) at = Math.max(at, cx[Math.min(a, b)]! + input.labelSize(link).width + 84);
        if (a === b && a === i - 1) at = Math.max(at, cx[a]! + SELF + input.labelSize(link).width / 2 + 40);
      }
      cx.push(at);
    });
    const head = Math.max(0, ...cards.map((card) => {
      const e = extent(input, card.id).y;
      return Math.max(e.before + e.after, card.manual ? card.manual.y + card.manual.height : 0);
    }));
    const boxes = new Map<string, Rect>(cards.map((card: Card, i) => {
      const size = input.size(card.id), saved = card.manual;
      if (!saved) return [card.id, { x: cx[i]! - size.width / 2, y: head - size.height - input.margin(card.id).bottom, ...size }];
      const width = Math.max(saved.width, size.width);
      cx[i] = saved.x + width / 2;
      return [card.id, { ...saved, width, height: Math.max(saved.height, size.height) }];
    }));
    const phases = (graph.phases ?? []).filter(phase => phase.from >= 0 && phase.from <= phase.to && phase.to < graph.links.length);
    const rowY: number[] = [];
    let y = head + 30;
    graph.links.forEach((link, i) => {
      if (phases.some((phase) => phase.from === i)) y += 44;
      y += link.from === link.to ? ROW + 14 : ROW;
      rowY.push(y - ROW / 2 + 4);
      if (phases.some((phase) => phase.to === i)) y += 22;
    });
    const bottom = y + 26;
    const guides: Guide[] = [];
    // The name of a phase stays left of the first line of life.
    const left = Math.min(Math.min(...boxesX(boxes)) - 26, cx[0]! - 36 - Math.max(0, ...phases.map((phase) => textWidth(phase.label, "title", 20))));
    for (const phase of phases) guides.push({ role: "phase", rect: { x: left, y: rowY[phase.from]! - ROW / 2 - 40, width: Math.max(...boxesR(boxes)) + 26 - left, height: rowY[phase.to]! - rowY[phase.from]! + ROW + 54 }, label: phase.label });
    cards.forEach((card, i) => { const box = boxes.get(card.id)!; guides.push({ role: "lifeline", from: { x: cx[i]!, y: box.y + box.height }, to: { x: cx[i]!, y: bottom } }); });
    // A participant is active from the call it receives to its answer.
    graph.links.forEach((link, i) => {
      if (link.type === "return" || link.type === "async" || link.from === link.to) return;
      const back = graph.links.findIndex((other, j) => j > i && other.type === "return" && other.from === link.to && other.to === link.from);
      const last = back >= 0 ? back : Math.max(i, ...graph.links.map((other, j) => (j > i && other.from === link.to && !graph.links.some((again, k) => k > i && k <= j && again.to === link.to && again.type !== "return" && again.from === link.from) ? j : i)));
      const at = cx[index.get(link.to)!]!;
      if (!guides.some((guide) => guide.role === "activation" && Math.abs(guide.rect.x + 8 - at) < 1 && guide.rect.y <= rowY[i]! && guide.rect.y + guide.rect.height >= rowY[last]!)) guides.push({ role: "activation", rect: { x: at - 8, y: rowY[i]! - 10, width: 16, height: Math.max(36, rowY[last]! - rowY[i]! + 20) } });
    });
    const active = (at: number, row: number) => guides.some((guide) => guide.role === "activation" && Math.abs(guide.rect.x + 8 - at) < 1 && guide.rect.y <= rowY[row]! && guide.rect.y + guide.rect.height >= rowY[row]!);
    const routes = new Map<string, Vec[]>(graph.links.map((link, i): [string, Vec[]] => {
      const a = cx[index.get(link.from)!]!, b = cx[index.get(link.to)!]!, at = rowY[i]!;
      if (a === b) { const x = a + (active(a, i) ? 8 : 0); return [link.id, [{ x, y: at - 22 }, { x: a + SELF, y: at - 22 }, { x: a + SELF, y: at + 22 }, { x: x + 2, y: at + 22 }]]; }
      const dir = Math.sign(b - a);
      return [link.id, [{ x: a + dir * (active(a, i) ? 8 : 0), y: at }, { x: b - dir * (active(b, i) ? 9 : 1), y: at }]];
    }));
    return { boxes, guides, routes };
  },
};
const boxesX = (boxes: ReadonlyMap<string, Rect>) => [...boxes.values()].map((box) => box.x);
const boxesR = (boxes: ReadonlyMap<string, Rect>) => [...boxes.values()].map((box) => box.x + box.width);
