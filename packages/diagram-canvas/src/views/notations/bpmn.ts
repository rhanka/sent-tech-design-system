import { cardDisplayScale } from "../../displayScale.js";
import { isTable, measureTable, tablePlan, measureRows, rowsPlan } from "./rows.js";
import { plainLabel, plainStyle } from "./links.js";
// bpmn: the customised layer of bpmn-canvas (`legend` profile) as the look of BPMN. Every value comes
// from its tokens, style and renderer; one BPMN pixel is K world pixels. Shapes the layer never
// covered take the colour of their family and a line pictogram: there is no black-and-white look.
import type { Card, CardPlan, CardSize, Link, LinkStyle, NotationAdapter, Outside, PlanContext, Rect, Shape, Size, TextLine } from "../model.js";
import { textWidth, tightest, wrapText } from "../text.js";
import { drawArrows, path, RAISED, rect } from "./shared.js";

import { resolveTokens, type BpmnTokens } from "./tokens.js";
import { bandEdges } from "./bands.js";

export const K = 2.2;
const k = (n: number) => +(n * K).toFixed(2);
/** The fold sign of the notation: the small box of a sub-process, on lanes and pools too. */
const MARK = k(14);
/** Light values of the layer. The page derives a dark variant per token, as for ArchiMate layers. */
export const BPMN_TOKENS = {
  text: "#000000", labelText: "#22242a", headerText: "#595959", line: "#000000", flow: "#000000", link: "#b85450", taskFill: "#f6f1ea", taskFillEnd: "#ece2d4",
  eventFill: "#e27676", gatewayFill: "#60be89", poolFill: "#eee7df", laneHeaderFill: "#ffffff", externalFill: "#ffff99", docFill: "#ffe599", dataFill: "#f6f1ea", appFill: "#99ffff",
} as const;
export function createBpmn(tokens: BpmnTokens = {}, callLabel: (title: string) => string): NotationAdapter {
  const theme = resolveTokens(tokens);
  const taskSize = { width: k(120), height: k(80) };
  const font = Math.max(4, Math.round(k(theme.fontSize ?? 12)));
  const t = (name: keyof typeof BPMN_TOKENS) => theme[name === "line" ? "stroke" : name] ?? `var(--st-bpmn-${name}, ${BPMN_TOKENS[name]})`;
  /** One line colour per family, as in the layer; all of them follow `line` until a host says otherwise. */
  type Family = "task" | "event" | "gateway" | "pool" | "lane" | "external" | "doc" | "data" | "app";
  const lineOf = (family: Family) => theme[`${family}Line`] ?? `var(--st-bpmn-${family}Line, ${t("line")})`;
  const FONT = theme.fontFamily ?? "var(--st-bpmn-fontFamily, var(--st-font-sans, system-ui, sans-serif))";
  const SW = k(theme.strokeWidth ?? 1);

  /** BPMN-in-Color: the colours written in the file win over the tokens. */
  interface Colours { readonly fill?: string; readonly stroke?: string; readonly label?: string }
  const own = (card: Card): Colours => (card.pins?.colour as Colours | undefined) ?? {};
  /** Light text on a dark fill, dark text otherwise (automatic contrast of the layer). */
  function contrast(fill: string | undefined): string | undefined {
    const m = /^#([0-9a-f]{6})$/i.exec(fill ?? "");
    if (!m) return undefined;
    const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.35 ? "#ffffff" : "#000000";
  }

  const ICON: Readonly<Record<string, string>> = {
    user: "M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8ZM4 21v-2.5a5.5 5.5 0 0 1 5.5-5.5h5a5.5 5.5 0 0 1 5.5 5.5V21Z",
    service: "M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7ZM10.4 2h3.2l.5 2.6l2 .9l2.2-1.5l2.2 2.2l-1.5 2.2l.9 2l2.6.5v3.2l-2.6.5l-.9 2l1.5 2.2l-2.2 2.2l-2.2-1.5l-2 .9l-.5 2.6h-3.2l-.5-2.6l-2-.9l-2.2 1.5l-2.2-2.2l1.5-2.2l-.9-2L1.5 14v-3.2l2.6-.5l.9-2L3.5 6.1l2.2-2.2l2.2 1.5l2-.9Z",
    message: "M2 5h20v14H2ZM2 5l10 8L22 5", manual: "M3 11h9l-1.5-3.5l1.5-1l4 5.5h5v8H8a3 3 0 0 1-3-2.5ZM16 14h5M16 17h5",
    script: "M5 3h14v18H5ZM8.5 8h7M8.5 12h7M8.5 16h4.5", rule: "M3 4h18v16H3ZM3 9h18M9 4v16", receive: "M2 5h20v14H2ZM2 5l10 8L22 5",
    timer: "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20ZM12 6v6l4 3", error: "M4 20L9 6l5 8L20 4l-5 14l-5-8Z", signal: "M12 3L22 20H2Z", condition: "M4 3h16v18H4ZM7 8h10M7 12h10M7 16h10",
    link: "M3 9h10V4l8 8l-8 8v-5H3Z", escalation: "M12 3L20 21L12 14L4 21Z", compensation: "M12 5v14L3 12ZM21 5v14l-9-7Z",
  };
  const pictogram = (name: string, x: number, y: number, size: number, ink: string, filled = false): Shape => ({
    tag: "g", attrs: { "data-icon": name, transform: `translate(${x} ${y}) scale(${size / 24})`, "aria-hidden": "true" },
    children: [path(ICON[name] ?? ICON.script!, { fill: filled ? ink : "none", stroke: filled ? RAISED : ink, "stroke-width": filled ? 1.2 : 1.7, "stroke-linejoin": "round", "stroke-linecap": "round" })],
  });

  const EVENT = new Set(["event-start", "event-end", "event-catch", "event-throw", "event-boundary"]);
  const GATEWAY: Readonly<Record<string, string>> = { choice: "x", parallel: "+", inclusive: "o", "event-gateway": "event", complex: "*" };
  const PAGE = new Set(["data", "data-input", "data-output"]);
  const STRIP: Readonly<Record<string, number>> = { pool: k(30), lane: k(40) };
  const TASK_ICON: Readonly<Record<string, string>> = { "user-task": "user", "service-task": "service", "send-task": "message", "receive-task": "receive", "manual-task": "manual", "script-task": "script", "rule-task": "rule" };

  const strip = (card: Card) => card.type === "pool" ? k(30) : k(40);
  const bandLines = (card: Card, room: number, size = 28) => wrapText(card.title, "title", size, Math.max(60, room));

  function event(card: Card, box: Size): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("event"), fill = c.fill ?? t("eventFill");
    const r = Math.min(box.width, box.height) / 2, cx = box.width / 2, cy = box.height / 2;
    const end = card.type === "event-end", start = card.type === "event-start";
    const trigger = card.pins?.trigger as string | undefined;
    const dash = card.pins?.interrupting === false ? "10 6" : undefined;
    const circle = (radius: number, width: number, paint: string): Shape => ({ tag: "circle", attrs: { cx, cy, r: +radius.toFixed(2), fill: paint, stroke, "stroke-width": +width.toFixed(2), "stroke-dasharray": dash } });
    const shapes = [end ? circle(r - k(1.5), 3 * SW, fill) : circle(r - SW / 2, SW, fill)];
    if (!end && !start) shapes.push(circle(r - k(3), SW, "none"));
    const size = r * 1.02;
    const glyph = trigger === undefined ? undefined : trigger === "terminate"
      ? { tag: "circle" as const, attrs: { cx, cy, r: +(r * 0.52).toFixed(2), fill: stroke } }
      : pictogram(trigger, cx - size / 2, cy - size / 2 - (trigger === "signal" ? size * 0.06 : 0), size, stroke, end || card.type === "event-throw");
    return { ...box, shapes, glyph, text: [], rules: [], outline: "ellipse", font: FONT };
  }

  function gateway(card: Card, box: Size): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("gateway"), fill = c.fill ?? t("gatewayFill");
    const { width: w, height: h } = box, cx = w / 2, cy = h / 2, mark = GATEWAY[card.type]!;
    const line = (d: string, width: number): Shape => path(d, { stroke, "stroke-width": +width.toFixed(2), fill: "none" });
    const ring = (r: number, width: number): Shape => ({ tag: "circle", attrs: { cx, cy, r: +r.toFixed(2), fill: "none", stroke, "stroke-width": +width.toFixed(2) } });
    const a = k(8), b = k(10);
    const marks: Record<string, Shape[]> = {
      x: [line(`M${cx - a} ${cy - a}l${2 * a} ${2 * a}M${cx + a} ${cy - a}l${-2 * a} ${2 * a}`, 5 * SW)],
      "+": [line(`M${cx - b} ${cy}h${2 * b}M${cx} ${cy - b}v${2 * b}`, 5 * SW)],
      o: [ring(k(9), 4 * SW)],
      event: [ring(k(13), SW), ring(k(10.5), SW), path(`M${cx} ${cy - k(6.5)}l${k(6.2)} ${k(4.5)}l${-k(2.4)} ${k(7.3)}h${-k(7.6)}l${-k(2.4)} ${-k(7.3)}Z`, { fill: "none", stroke, "stroke-width": 1.3 * SW, "stroke-linejoin": "round" })],
      "*": [line(`M${cx - b} ${cy}h${2 * b}M${cx} ${cy - b}v${2 * b}M${cx - a * 0.9} ${cy - a * 0.9}l${1.8 * a} ${1.8 * a}M${cx + a * 0.9} ${cy - a * 0.9}l${-1.8 * a} ${1.8 * a}`, 3.4 * SW)],
    };
    return { ...box, shapes: [path(`M${cx} 1.1L${w - 1.1} ${cy}L${cx} ${h - 1.1}L1.1 ${cy}Z`, { fill, stroke, "stroke-width": SW, "stroke-linejoin": "round" }), ...marks[mark]!], text: [], rules: [], outline: "diamond", font: FONT };
  }

  /** Data object, external input, process output: a page with a dog-ear. */
  function page(card: Card, box: Size): CardPlan {
    const c = own(card), external = card.type !== "data", stroke = c.stroke ?? lineOf(external ? "external" : "data");
    const { width: w, height: h } = box, dog = Math.round(Math.min(w, h) * 0.2);
    return {
      ...box, text: [], rules: [], outline: "rect", font: FONT,
      shapes: [
        path(`M1 1h${w - dog - 2}l${dog} ${dog}v${h - dog - 2}h${-(w - 2)}Z`, { fill: c.fill ?? t(external ? "externalFill" : "dataFill"), stroke, "stroke-width": SW, "stroke-linejoin": "round" }),
        path(`M${w - dog - 1} 1v${dog}h${dog}`, { fill: "none", stroke, "stroke-width": SW }),
        ...(external ? [path(`M${k(4)} ${k(7)}h${k(6)}v${-k(3)}l${k(6)} ${k(5)}l${-k(6)} ${k(5)}v${-k(3)}h${-k(6)}Z`, { fill: card.type === "data-output" ? stroke : "none", stroke, "stroke-width": 1.2 * SW })] : []),
      ],
    };
  }

  const DOC = { font: 24, line: 29 };
  const docLines = (card: Card, width: number) => wrapText(card.title, "body", DOC.font, width - k(12));
  /** Reference document: a band, the name, a wavy foot. */
  function documentCard(card: Card, box: Size): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("doc"), { width: w, height: h } = box, e = h * 0.85;
    return {
      ...box, rules: [], outline: "rect", font: FONT,
      shapes: [
        path(`M0 0H${w}V${e}Q${w * 0.75} ${h * 0.63} ${w * 0.5} ${e}Q${w * 0.25} ${h * 1.07} 0 ${e}Z`, { fill: c.fill ?? t("docFill"), stroke, "stroke-width": SW }),
        path(`M0 ${k(15)}H${w}`, { stroke, "stroke-width": SW }),
      ],
      text: docLines(card, w).map((text, i): TextLine => ({ slot: "title", text, x: w / 2, y: k(20) + 20 + i * DOC.line, size: DOC.font, weight: 400, anchor: "middle", fill: c.label ?? t("text") })),
    };
  }

  const APP = { font: 25, line: 30, chrome: k(31), min: k(80), margin: k(10), overlap: k(10), gap: k(4) };
  function appSize(name: string, host: number): Size {
    const wanted = textWidth(name, "title", APP.font) + APP.chrome;
    const width = Math.max(APP.min, Math.min(host - 2 * APP.margin, Math.ceil(wanted)));
    const lines = wrapText(name, "title", APP.font, width - APP.chrome).length;
    return { width, height: Math.max(k(30), lines * APP.line + 16) };
  }
  /** Application component: the box that hangs under its activity. */
  function component(card: Card, box: Size): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("app"), fill = c.fill ?? t("appFill"), w = box.width, ix = w - k(17);
    const lines = wrapText(card.title, "title", APP.font, w - APP.chrome + 4);
    const top = (box.height - lines.length * APP.line) / 2;
    return {
      ...box, rules: [], outline: "rect", font: FONT,
      shapes: [rect(0, 0, w, box.height, { fill, stroke, "stroke-width": SW }), path(`M${ix + k(3)} ${k(5)}h${k(9)}v${k(12)}h${-k(9)}ZM${ix} ${k(7.5)}h${k(6)}v${k(2.5)}h${-k(6)}ZM${ix} ${k(12)}h${k(6)}v${k(2.5)}h${-k(6)}Z`, { fill, stroke, "stroke-width": SW })],
      text: lines.map((text, i): TextLine => ({ slot: "title", text, x: w - k(21), y: top + i * APP.line + 23.5, size: APP.font, weight: 700, anchor: "end", fill: c.label ?? contrast(c.fill) ?? t("text") })),
    };
  }

  const taskIcon = { x: 14, y: 12, size: 34 };
  // DI can centre a multiline title higher than the measured layout. Reserve
  // the icon corner after applying that anchor, without enlarging the task.
  function clearTaskIcon(card: Card, plan: CardPlan): CardPlan {
    const first = plan.text[0];
    if (!first || !plan.glyph || !Object.hasOwn(TASK_ICON, card.type)) return plan;
    const right = taskIcon.x + taskIcon.size + 6, top = taskIcon.y + taskIcon.size + 6;
    const collides = plan.text.some(line => line.y - line.size < top &&
      line.x - textWidth(line.text, "body", line.size) / 2 < right);
    if (!collides) return plan;
    const bottom = plan.height - (card.pins?.hung ? APP.overlap : 0) - (plan.toggle ? k(20) : 0) - 6;
    const room = plan.width - k(12);
    let size = first.size, lines = plan.text.map(line => line.text);
    // Rewrap only when the original lines won't fit beneath the pictogram.
    while (size > 4 && lines.length * (size + 5) > bottom - top) {
      size = Math.max(4, Math.min(size - 1, bottom - top - 5));
      lines = wrapText(card.title, "body", size, room);
    }
    return { ...plan, text: lines.map((text, i) => ({ ...first, text, size,
      x: plan.width / 2, y: top + size + i * (size + 5),
    })) };
  }

  // Preserve the exact DI rectangle on opening. An impossibly small task
  // uses the same external caption placement as the gateway next to it.
  function externalTaskName(card: Card) {
    const box = card.pins?.fileSize as Size | undefined;
    // Typed tasks have a dedicated fitting pass below their pictogram.
    if (Object.hasOwn(TASK_ICON, card.type) && /\s/.test(card.title)) return false;
    return card.pins?.placed && box && (card.type.endsWith("task") || card.type === "call") &&
      wrapText(card.title, "body", font - 3, box.width - k(12)).length * (font + 2) > box.height - 12;
  }

  function task(card: Card, box: Size, toggle: PlanContext["toggle"]): CardPlan {
    const c = own(card), call = card.type === "call", stroke = c.stroke ?? lineOf(call ? "external" : "task"), { width: w, height: h } = box;
    const hung = card.pins?.hung === true ? APP.overlap : 0;
    const icon = Object.hasOwn(TASK_ICON, card.type) ? TASK_ICON[card.type] : undefined;
    const ink = c.label ?? contrast(c.fill ?? theme.taskFill) ?? t("text");
    const foot = toggle ? k(20) : 0;
    let size = font;
    let lines = wrapText(card.title, "body", size, w - k(14));
    if (lines.length * (font + 5) > h - hung - foot - 12) { size = font - 3; lines = wrapText(card.title, "body", size, w - k(12)); }
    const lh = size + 5, top = (h - hung - foot - lines.length * lh) / 2 + (icon && lines.length > 2 ? 14 : 0);
    return {
      ...box, rules: [], outline: "rect", font: FONT,
      gradients: call || c.fill ? undefined : [{ id: `task-${encodeURIComponent(card.id)}`, from: t("taskFill"), to: t("taskFillEnd") }],
      shapes: [
        rect(SW / 2, SW / 2, w - SW, h - SW, { rx: k(10), fill: c.fill ?? (call ? t("externalFill") : `url(#task-${encodeURIComponent(card.id)})`), stroke, "stroke-width": SW }),
        ...(call ? [{
          tag: "g" as const, attrs: { "data-call": String(card.pins?.calledElement ?? card.id), role: "button", tabindex: 0, "aria-label": callLabel(card.title) },
          children: [
            path(`M${w - k(24)} ${k(9)}h${k(9)}v${-k(3)}l${k(6)} ${k(5)}l${-k(6)} ${k(5)}v${-k(3)}h${-k(9)}Z`, { fill: "transparent", stroke, "stroke-width": SW }),
            { tag: "rect" as const, attrs: { class: "hit", x: w - k(16.5), y: k(11) } },
          ],
        }] : []),
      ],
      glyph: icon === undefined ? undefined : pictogram(icon, taskIcon.x, taskIcon.y, taskIcon.size, stroke, card.type === "send-task"),
      text: externalTaskName(card) ? [] : lines.map((text, i): TextLine => ({ slot: "title", text, x: w / 2, y: top + i * lh + size * 0.93, size, weight: 400, anchor: "middle", fill: ink })),
      toggle: toggle && { x: w / 2 - MARK / 2, y: h - hung - k(18), size: MARK, kind: "marker", ink: stroke },
    };
  }

  /** Pool and lane: the header strip of the layer, bold vertical text. On top when the layout asks for columns.
   *  The border is centred on the edge: two lanes side by side share one line, as in the layer. */
  function band(card: Card, box: Size, side: PlanContext["headerSide"], toggle: PlanContext["toggle"]): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf(card.type === "pool" ? "pool" : "lane"), { width: w, height: h } = box;
    const fill = c.fill ?? t(card.type === "pool" ? "poolFill" : "laneHeaderFill");
    const ink = c.label ?? contrast(c.fill) ?? t("headerText");
    const body = rect(0, 0, w, h, { fill: card.type === "pool" ? RAISED : "none", stroke, "stroke-width": SW });
    if (side === "top") {
      const lines = bandLines(card, w - 100);
      return {
        ...box, shapes: [body, rect(0, 0, w, 62, { fill, stroke, "stroke-width": SW })], rules: [], outline: "rect", font: FONT,
        text: [{ slot: "title", text: lines.join(" "), x: w / 2, y: 41, size: 28, weight: 700, anchor: "middle", fill: ink }],
        toggle: toggle && { x: w - MARK - 16, y: (62 - MARK) / 2, size: MARK, kind: "marker", ink },
      };
    }
    const s = strip(card), lines = bandLines(card, h - (toggle ? 92 : 24)), lh = 32;
    const cy = h / 2 + (toggle && h < 420 ? 18 : 0);
    return {
      ...box, shapes: [body, rect(0, 0, s, h, { fill, stroke, "stroke-width": SW })], rules: [], outline: "rect", font: FONT,
      text: lines.map((text, i): TextLine => {
        const x = s / 2 + 10 + (i - (lines.length - 1) / 2) * lh;
        return { slot: "title", text, x, y: cy, size: 28, weight: 700, anchor: "middle", fill: ink, rotate: -90 };
      }),
      toggle: toggle && { x: (s - MARK) / 2 + 1, y: 12, size: MARK, kind: "marker", ink },
    };
  }

  /** Folded pool or lane: its strip colour, name in the middle. A pool the file holds empty stays white, as in the layer. */
  function closed(card: Card, box: Size, toggle: PlanContext["toggle"]): CardPlan {
    const empty = toggle === undefined;
    const c = own(card), stroke = c.stroke ?? lineOf(card.type === "pool" ? "pool" : "lane"), { width: w, height: h } = box;
    const lines = bandLines(card, w - (toggle ? 100 : 30));
    const top = (h - lines.length * 34) / 2;
    return {
      ...box, rules: [], outline: "rect", font: FONT,
      shapes: [rect(0, 0, w, h, { fill: c.fill ?? (empty ? RAISED : t(card.type === "pool" ? "poolFill" : "laneHeaderFill")), stroke, "stroke-width": SW })],
      text: lines.map((text, i): TextLine => ({ slot: "title", text, x: w / 2, y: top + i * 34 + 26, size: empty ? 26 : 28, weight: empty ? 400 : 700, anchor: "middle", fill: c.label ?? contrast(c.fill) ?? t(empty ? "text" : "headerText") })),
      toggle: toggle && { x: w - MARK - 12, y: 12, size: MARK, kind: "marker", ink: c.label ?? contrast(c.fill) ?? t("headerText") },
    };
  }

  /** Open sub-process: a card that contains cards. Its [−] keeps the seat of the [+]. */
  function opened(card: Card, box: Size, toggle: PlanContext["toggle"]): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("task"), { width: w, height: h } = box;
    const free = card.type === "event-subprocess" ? "4 7" : card.type === "group" ? "18 7 4 7" : undefined;
    return {
      ...box, rules: [], outline: "rect", font: FONT,
      shapes: [
        rect(1.1, 1.1, w - 2.2, h - 2.2, { rx: k(10), fill: c.fill ?? (card.type === "group" ? "none" : RAISED), stroke, "stroke-width": SW, "stroke-dasharray": free, "stroke-linecap": free ? "round" : undefined }),
        ...(card.type === "transaction" ? [rect(k(4), k(4), w - k(8), h - k(8), { rx: k(7), fill: "none", stroke, "stroke-width": SW })] : []),
      ],
      text: [{ slot: "title", text: card.title, x: w / 2, y: 42, size: font, weight: 400, anchor: "middle", fill: c.label ?? contrast(c.fill) ?? t("text") }],
      toggle: toggle && { x: w / 2 - MARK / 2, y: h - k(18), size: MARK, kind: "marker", ink: stroke },
    };
  }

  function store(card: Card, box: Size): CardPlan {
    const c = own(card), stroke = c.stroke ?? lineOf("data"), { width: w, height: h } = box, e = h * 0.13;
    const body = `M1 ${e}v${h - 2 * e}a${w / 2 - 1} ${e} 0 0 0 ${w - 2} 0v${-(h - 2 * e)}`;
    const ring = (y: number) => `M1 ${y}a${w / 2 - 1} ${e} 0 0 0 ${w - 2} 0`;
    return {
      ...box, text: [], rules: [], outline: "rect", font: FONT,
      shapes: [path(`${body}a${w / 2 - 1} ${e} 0 0 0 ${-(w - 2)} 0Z`, { fill: c.fill ?? t("dataFill"), stroke, "stroke-width": SW }), path(`${ring(e)}${ring(e + k(5))}${ring(e + k(10))}`, { fill: "none", stroke, "stroke-width": SW })],
    };
  }

  const NOTE = { size: 23, line: 28 };
  function annotation(card: Card, box: Size): CardPlan {
    const ink = own(card).stroke ?? t("line");
    return {
      ...box, rules: [], outline: "rect", font: FONT, shapes: [path(`M${k(10)} 1H1V${box.height - 1}H${k(10)}`, { fill: "none", stroke: ink, "stroke-width": SW })],
      text: wrapText(card.title, "body", NOTE.size, box.width - 24).map((text, i): TextLine => ({ slot: "title", text, x: 14, y: 10 + NOTE.size + i * NOTE.line, size: NOTE.size, weight: 400, fill: own(card).label ?? t("labelText") })),
    };
  }

  const LINK = new Set(["association", "data", "trace", "reference"]);
  function bpmnStyle(link: Link): LinkStyle {
    const stroke = link.colour;
    if (LINK.has(link.type)) return { stroke: stroke ?? (link.type === "reference" ? theme.docLink ?? `var(--st-bpmn-docLink, ${t("link")})` : t("link")), width: SW, radius: 0, end: theme.dataLinkArrow && link.type !== "reference" ? "arrow-open" : "none", dash: link.type === "reference" ? theme.docLinkDash?.replace(/[\d.]+/g, n => String(k(Number(n)))) ?? `var(--st-bpmn-docLinkDash, ${k(5)} ${k(5)})` : `${k(5)} ${k(5)}` };
    if (link.type === "message" || link.type === "return") return { stroke: stroke ?? t("flow"), width: SW, radius: 0, head: k(1.6), dash: `${k(8)} ${k(6)}`, start: "circle-hollow", end: "arrow-hollow" };
    return { stroke: stroke ?? t("flow"), width: SW, radius: 0, end: "arrow-notched", ...(link.type === "default" ? { start: "slash" as const } : link.type === "conditional" ? { start: "diamond-hollow" as const } : {}) };
  }

  return {
    finish: (card, box, plan, cards, boxes) => bandEdges(card, box, clearTaskIcon(card, plan), cards, boxes, k(30)),
    id: "bpmn", gap: 0, maxDisplayScale: cardDisplayScale(taskSize.width, taskSize.height, font),
    measure(card, folded): CardSize {
      if (isTable(card)) return measureTable(card, folded);
      if (card.rows && !folded) return measureRows(card);
      if (card.type === "event-boundary" && typeof card.pins?.boundary === "string") {
        const size = card.pins.fileSize as Size | undefined;
        return { width: size?.width ?? k(50), height: size?.height ?? k(50), boundary: card.pins.boundary };
      }
      const file = card.pins?.fileSize as Size | undefined;
      if (EVENT.has(card.type) || Object.hasOwn(GATEWAY, card.type)) return file ?? { width: k(50), height: k(50) };
      if (PAGE.has(card.type)) return file ?? { width: k(40), height: k(50) };
      if (card.type === "store") return file ?? { width: k(50), height: k(48) };
      if (card.type === "document") {
        const width = Math.min(file?.width ?? taskSize.width, taskSize.width);
        // A compact file box can keep four units below the last line before the wave.
        const content = k(20) + docLines(card, width).length * DOC.line;
        return { width, height: Math.max(file?.height ?? 0, Math.ceil((content + (file ? 4 : 10)) / 0.74)) };
      }
      if (card.type === "component") return appSize(card.title, k(120));
      if (card.type === "annotation") {
        const lines = wrapText(card.title, "body", NOTE.size, file ? file.width - 24 : 240);
        const width = Math.max(file?.width ?? 0, Math.ceil(lines.reduce((max, line) => Math.max(max, textWidth(line, "body", NOTE.size)), 30)) + 30);
        return { width, height: Math.max(file?.height ?? 0, wrapText(card.title, "body", NOTE.size, width - 24).length * NOTE.line + 18) };
      }
      if (card.type === "pool" || card.type === "lane") {
        // A tree presents the name as a leaf. Keep the ordinary width
        // unless the layout stretches this strip across a workflow.
        if (!card.container && !file) return {
          width: taskSize.width, elastic: true,
          height: Math.max(k(50), bandLines(card, taskSize.width - 30).length * 34 + 16),
        };
        return { width: Math.max(taskSize.width, Math.ceil(textWidth(card.title, "title", 28)) + 120), height: k(folded ? 36 : 50), elastic: true };
      }
      if (card.type === "stage") return { width: k(120), height: k(50) };
      // Keep the automatic footprint, including for an unbroken identifier.
      const call = card.type === "call";
      const width = Math.min(file?.width ?? taskSize.width, call ? k(108) : taskSize.width);
      const lines = wrapText(card.title, "body", font - 3, width - k(12)).length;
      const hung = card.pins?.hung === true ? APP.overlap : 0;
      const icon = Object.hasOwn(TASK_ICON, card.type) && lines > 2 ? 28 : 0;
      return { width, height: Math.max(file?.height ?? (call ? k(62) : taskSize.height), lines * (font + 2) + hung + (folded ? k(20) : 0) + icon + 16) };
    },
    frame(card, side) {
      // Two lines at most in a vertical strip: under the fold sign, then centred.
      if (Object.hasOwn(STRIP, card.type) || card.type === "stage") return side === "top" ? { top: 63, right: 0, bottom: 0, left: 0, least: tightest(card.title, "title", 28) + 2 * (MARK + 28) } : { top: 0, right: 0, bottom: 0, left: strip(card), least: tightest(card.title, "title", 28, 2) + 92 };
      return { top: 48, right: 0, bottom: k(20), left: 0, least: tightest(card.title, "body", font) + 48 };
    },
    outside(card): Outside | undefined {
      if (!(EVENT.has(card.type) || Object.hasOwn(GATEWAY, card.type) || PAGE.has(card.type) || card.type === "store" || externalTaskName(card)) || card.title === "") return undefined;
      // At the positions of a file the title keeps the 90 px of BPMN tools; our layouts wrap it sooner.
      const size = font - 2, line = font + 2;
      const wrapped = (room: number): Outside => { const lines = wrapText(card.title, "body", size, room); return { lines, size, line, weight: 400, ink: own(card).label ?? t("labelText"), width: Math.ceil(lines.reduce((max, text) => Math.max(max, textWidth(text, "body", size)), 0)), height: lines.length * line }; };
      const wide = wrapped(card.pins?.placed === true ? 226 : 190), narrow = wrapped(150);
      return narrow.lines.length > wide.lines.length && narrow.width < wide.width ? { ...wide, narrow } : wide;
    },
    hang(host, box, attached) {
      const sizes = attached.map((card) => appSize(card.title, box.width));
      let x = (box.width - sizes.reduce((sum, size) => sum + size.width, 0) - APP.gap * (sizes.length - 1)) / 2;
      return new Map(attached.map((card, i): [string, Rect] => { const at = { x, y: box.height - APP.overlap, ...sizes[i]! }; x += sizes[i]!.width + APP.gap; return [card.id, at]; }));
    },
    plan(card, box, { headerSide, toggle }) {
      if (isTable(card)) return tablePlan(card, toggle);
      if (card.rows && !toggle) {
        const shell = task(card, box, undefined);
        return { ...rowsPlan(card, box, { ink: t("text"), muted: t("labelText"), rule: lineOf("task"), inset: 0, font: FONT, shell: () => shell.shapes }), gradients: shell.gradients };
      }
      if (EVENT.has(card.type)) return event(card, box);
      if (Object.hasOwn(GATEWAY, card.type)) return gateway(card, box);
      if (PAGE.has(card.type)) return page(card, box);
      if (card.type === "store") return store(card, box);
      if (card.type === "document") return documentCard(card, box);
      if (card.type === "component") return component(card, box);
      if (card.type === "annotation") return annotation(card, box);
      const strips = Object.hasOwn(STRIP, card.type) || card.type === "stage";
      if (card.container === true && toggle?.collapsed !== true) return strips ? band(card, box, headerSide, toggle) : opened(card, box, toggle);
      if (strips) return closed(card, box, toggle);
      return task(card, box, toggle);
    },
    arrows: (links) => drawArrows(links, ({ link }) => link.ends ? plainStyle(link) : bpmnStyle(link)),
    /** Colour means family of element in BPMN: no legend, and no tone. */
    legend: () => [],
    label: (link) => link.ends ? plainLabel(link) : ({ surface: "var(--st-semantic-surface-default, #ffffff)", border: LINK.has(link.type) ? t("link") : t("flow"), borderWidth: SW, ink: t("text") }),
  };
}
