/**
 * ERD paint acceptance page (ERD DESIGN-r2 §11.4, lots L0/L1).
 *
 * jsdom has no layout, so the unit audit can only read the serialized markup.
 * This page mounts the real serialized SVG in a real browser and measures what
 * the reader sees: the painted frame of every entity card against the frame the
 * layout computed, the CSS size of every text category (and its floor per
 * category, §3.1), marker ink at the marker's own location in a raster of the
 * isolated document (markers are never inferred from an element count), every
 * marker hit-tested by scrolling the document to its end, the card surface a
 * host stylesheet resolves, and the paint order of the card layer against the
 * marker layer.
 *
 * The page exposes `window.erdPaint`; `erd-paint.browser.test.mjs` drives it.
 * Query: `?fixture=erd-hub-12|erd-core-4&width=<target width>`.
 */
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from "@sentropic/diagram-core";
import { layoutMeasured } from "../../src/index.js";
import { cardLineMeasurer } from "../../src/presentation/index.js";
import { resolveScene, type SceneModel } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { erdText } from "../../src/presentation/erd.js";
import { midWordBreaks, unresolvedTokens } from "../../test-support/erdAudit.js";
import hubFixture from "../fixtures/erd/erd-hub-12.json";
import coreFixture from "../fixtures/erd/erd-core-4.json";

const FIXTURES: Readonly<Record<string, EngramErdScene>> = {
  "erd-hub-12": hubFixture as unknown as EngramErdScene,
  "erd-core-4": coreFixture as unknown as EngramErdScene,
};
const SHAPES = "path,rect,circle,polyline,line,polygon,text";
/** Raster resolution in raster px per world unit: a 24 x 16 marker stays measurable. */
const RASTER_SCALE = 4;
const params = new URLSearchParams(location.search);
const fixtureName = params.get("fixture") === "erd-core-4" ? "erd-core-4" : "erd-hub-12";
const targetWidth = Number(params.get("width") ?? "992");
const frame = document.querySelector("#frame")!;
const round = (value: number, places = 3) => Number(value.toFixed(places));
const rectOf = (rect: { x: number; y: number; width: number; height: number }) => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });

function render() {
  const data = convertEngramErdScene(FIXTURES[fixtureName]!);
  const options = {
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureText: () => ({ width: 1, height: 1 }),
    measureLines: cardLineMeasurer(),
    targetWidth,
    rowPack: {},
  };
  const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
  if (result.status !== "laid-out") throw new Error("ERD fixture refused: " + JSON.stringify(result.refusals));
  const scene: SceneModel = resolveScene(result, { document: data.document, presentation: data.presentation, measureLines: options.measureLines });
  const rendered = renderSceneSvg({ ...data, collapsed: [], registry: options.registry, bindings: options.bindings, measureLines: options.measureLines, targetWidth });
  return { svg: rendered.svg, scene, warnings: result.warnings.map(warning => warning.code) };
}

/**
 * Topmost painted shape at a screen point. A card that still covered its
 * markers would answer the card surface here; `getComputedTextLength`, element
 * counts and bounding boxes all stay green under that defect.
 */
function topShapeAt(x: number, y: number, svg: SVGSVGElement): Element | null {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element instanceof SVGSVGElement) continue;
    if (!(element instanceof Element) || !svg.contains(element) || !element.matches(SHAPES)) continue;
    return element;
  }
  return null;
}

/**
 * Marker hit test over the whole document, not just the first viewport. The
 * scroller is walked to its end and every fully visible marker is sampled once,
 * so a document taller than the window is witnessed completely instead of
 * passing on the markers that happened to be on screen. The scroll is restored.
 * A marker no offset brings into view stays unsampled, and the driver reports
 * the shortfall rather than reading it as a pass.
 */
async function sampleMarkers(markers: readonly Element[], svg: SVGSVGElement): Promise<{ hits: number; sampled: boolean }[]> {
  const results = markers.map(() => ({ hits: 0, sampled: false }));
  const scroller = document.scrollingElement ?? document.documentElement;
  const end = Math.max(0, scroller.scrollHeight - innerHeight);
  const step = Math.max(120, Math.floor(innerHeight / 2));
  const settle = () => new Promise<void>(resolve => { requestAnimationFrame(() => resolve()); });
  const sampleAt = (index: number, marker: Element): void => {
    const result = results[index]!;
    if (result.sampled) return;
    const box = marker.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) return;
    const steps = 12;
    let hits = 0;
    for (let i = 0; i < steps; i += 1)
      for (let j = 0; j < steps; j += 1) {
        const element = topShapeAt(box.left + (box.width * (i + 0.5)) / steps, box.top + (box.height * (j + 0.5)) / steps, svg);
        if (element !== null && element.closest("[data-erd-marker]") === marker) hits += 1;
      }
    results[index] = { hits, sampled: true };
  };
  for (let offset = 0; ; offset += step) {
    scroller.scrollTop = Math.min(offset, end);
    await settle();
    for (let index = 0; index < markers.length; index += 1) sampleAt(index, markers[index]!);
    if (scroller.scrollTop >= end) break;
  }
  scroller.scrollTop = 0;
  await settle();
  return results;
}

/** The isolated document, painted by the browser through the `img` path. */
async function rasterise(svgText: string) {
  const raw = (svgText.match(/viewBox="([^"]*)"/)?.[1] ?? "0 0 1 1").split(/\s+/).map(Number);
  const box = { x: raw[0]!, y: raw[1]!, width: raw[2]!, height: raw[3]! };
  const width = Math.max(1, Math.round(box.width * RASTER_SCALE));
  const height = Math.max(1, Math.round(box.height * RASTER_SCALE));
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("isolated SVG failed to rasterize"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, width, height);
    return { context, box, width, height, natural: { width: image.naturalWidth, height: image.naturalHeight } };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const isInk = (r: number, g: number, b: number, a: number) => a > 40 && Math.max(r, g, b) < 200;
const isPaper = (r: number, g: number, b: number, a: number) => a > 200 && Math.min(r, g, b) >= 240;

async function measure() {
  const svg = frame.querySelector("svg") as SVGSVGElement | null;
  if (svg === null) throw new Error("no mounted scene SVG");
  const pass = render();
  const root = svg.getBoundingClientRect();
  const raw = (svg.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
  const viewBox = { x: raw[0]!, y: raw[1]!, width: raw[2]!, height: raw[3]! };
  const displayScale = Number(svg.getAttribute("data-display-scale"));
  const cssPerWorld = root.width / viewBox.width;

  const cards = [...svg.querySelectorAll("[data-erd-card]")].map(card => {
    const group = card.closest("[data-scene-occurrence]")!;
    const occurrence = group.getAttribute("data-scene-occurrence")!;
    const node = pass.scene.nodes.find(candidate => String(candidate.occurrence) === occurrence);
    const surface = card.querySelector("[data-erd-card-surface]");
    const outline = card.querySelector("[data-erd-card-outline]");
    const firstText = card.querySelector("text");
    return {
      occurrence,
      title: node?.erd?.title ?? "",
      layout: node === undefined ? null : rectOf(node.rect),
      translate: ((group.getAttribute("transform") ?? "").match(/translate\(([^)]*)\)/)?.[1] ?? "").split(/\s+/).map(Number),
      // The surface rect is the painted frame; the group box is Blink's
      // stroke-inclusive union, tolerated only up to half the card stroke.
      surface: surface === null ? null : rectOf(surface.getBBox() as unknown as SVGRect),
      bbox: rectOf(card.getBBox() as unknown as SVGRect),
      client: rectOf(group.getBoundingClientRect()),
      percentageSized: card.querySelector("svg") !== null,
      surfaceFill: surface === null ? null : getComputedStyle(surface).fill,
      surfaceStroke: outline === null ? null : getComputedStyle(outline).stroke,
      textFill: firstText === null ? null : getComputedStyle(firstText).fill,
      texts: [...card.querySelectorAll("text")].map(text => ({
        content: text.textContent ?? "",
        fontSize: parseFloat(getComputedStyle(text).fontSize),
        paintedLength: round((text as SVGTextContentElement).getComputedTextLength()),
        box: rectOf((text as SVGGraphicsElement).getBBox() as unknown as SVGRect),
        anchor: text.getAttribute("text-anchor") ?? "start",
      })),
    };
  });

  // A relationship paints its polyline/path first and then its marker groups as
  // siblings, so the owning edge is the nearest preceding edge element.
  const edgeOf = (marker: Element): string => {
    for (let previous = marker.previousElementSibling; previous !== null; previous = previous.previousElementSibling) {
      if (previous.matches("[data-scene-edge]")) return previous.getAttribute("data-scene-edge") ?? "";
      if (previous.matches("[data-scene-edge],[data-scene-occurrence]")) break;
    }
    return "";
  };
  const markerElements = [...svg.querySelectorAll("[data-erd-marker]")];
  const markerHits = await sampleMarkers(markerElements, svg);
  const markers = markerElements.map((marker, index) => ({
    occurrence: edgeOf(marker),
    cardinality: marker.getAttribute("data-erd-marker") ?? "",
    box: rectOf((marker as SVGGraphicsElement).getBBox() as unknown as SVGRect),
    hits: markerHits[index]!.hits,
    sampled: markerHits[index]!.sampled,
  }));

  // Paint order is document order: every card must precede every marker.
  const order = [...svg.querySelectorAll("[data-erd-card],[data-erd-marker]")].map(element => (element.hasAttribute("data-erd-card") ? "card" : "marker"));
  const lastCard = order.lastIndexOf("card");
  const firstMarker = order.indexOf("marker");

  const labels = [...svg.querySelectorAll("[data-scene-label]")];
  const pill = (label: Element) => label.querySelector("rect")?.hasAttribute("rx") === true;

  const standalone = await rasterise(pass.svg);
  const toRaster = (x: number, y: number) => ({ x: (x - standalone.box.x) * RASTER_SCALE, y: (y - standalone.box.y) * RASTER_SCALE });
  const inkIn = (box: { x: number; y: number; width: number; height: number }) => {
    const origin = toRaster(box.x, box.y);
    const x = Math.max(0, Math.floor(origin.x)), y = Math.max(0, Math.floor(origin.y));
    const width = Math.min(Math.max(1, Math.round(box.width * RASTER_SCALE)), standalone.width - x);
    const height = Math.min(Math.max(1, Math.round(box.height * RASTER_SCALE)), standalone.height - y);
    if (width <= 0 || height <= 0) return { ink: 0, paper: 0, clear: 0, pixels: 0 };
    const data = standalone.context.getImageData(x, y, width, height).data;
    let ink = 0, paper = 0, clear = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (isInk(data[index]!, data[index + 1]!, data[index + 2]!, data[index + 3]!)) ink += 1;
      else if (isPaper(data[index]!, data[index + 1]!, data[index + 2]!, data[index + 3]!)) paper += 1;
      else if (data[index + 3]! < 10) clear += 1;
    }
    return { ink, paper, clear, pixels: data.length / 4 };
  };

  const markerInk = markers.map(marker => inkIn(marker.box));
  const cardSurfaces = cards.flatMap(card => {
    if (card.layout === null) return [];
    const surface = card.layout;
    // Sample the text-free right padding of the first row. Its centre can contain ink.
    const centre = toRaster(surface.x + surface.width - 6, surface.y + 48);
    const at = standalone.context.getImageData(Math.round(centre.x), Math.round(centre.y), 1, 1).data;
    const rightEdge = [];
    for (let y = 18; y < surface.height - 2; y = y === 18 ? 48 : y + 24) {
      const pixel = toRaster(surface.x + surface.width - 0.75, surface.y + y);
      rightEdge.push([...standalone.context.getImageData(Math.floor(pixel.x), Math.floor(pixel.y), 1, 1).data]);
    }
    return [{
      occurrence: card.occurrence,
      rightEdge,
      centre: { r: at[0]!, g: at[1]!, b: at[2]!, a: at[3]! },
      titleBand: inkIn({ x: surface.x + 2, y: surface.y + 16, width: surface.width - 4, height: 22 }),
    }];
  });

  const texts = [...svg.querySelectorAll("[data-erd-card] text, [data-scene-label] text")].map(text => ({
    category: text.closest("[data-scene-label]") ? "pill" : text.hasAttribute("data-erd-title") ? "title" : "body",
    content: text.textContent ?? "",
    fontSize: parseFloat(getComputedStyle(text).fontSize),
    cssPx: round(parseFloat(getComputedStyle(text).fontSize) * cssPerWorld, 3),
    paintedCssWidth: round((text as SVGTextContentElement).getComputedTextLength() * cssPerWorld, 3),
  }));
  const sizes = (subset: readonly { fontSize: number }[]) => [...new Set(subset.map(text => text.fontSize))].sort((a, b) => a - b);

  const erdNodes = pass.scene.nodes.filter(node => node.kind === "erd" && node.erd !== undefined);
  const midWord = erdNodes.flatMap(node => {
    const entries = [
      { owner: `${String(node.occurrence)}/title`, lines: node.erd!.titleLines, text: node.erd!.title },
      ...node.erd!.rows.flatMap(row => row.overflow ? [] : [
        { owner: `${String(node.occurrence)}/${row.field.id}/name`, lines: row.name, text: row.field.name },
        { owner: `${String(node.occurrence)}/${row.field.id}/type`, lines: row.type, text: erdText(row.field.attributes, "dataType") },
      ]),
    ];
    return entries.flatMap(entry => {
      const offsets = midWordBreaks(entry.lines, entry.text);
      return offsets.length === 0 ? [] : [{ owner: entry.owner, lines: entry.lines, offsets }];
    });
  });

  const cardTextOverflow = cards.flatMap(card =>
    card.texts
      .filter(text => card.surface !== null && (text.box.x < -0.5 || text.box.y < -0.5 || text.box.x + text.box.width > card.surface.width + 0.5 || text.box.y + text.box.height > card.surface.height + 0.5))
      .map(text => ({ occurrence: card.occurrence, content: text.content, box: text.box, card: card.surface })),
  );

  const overlaps = (boxes: readonly { x: number; y: number; width: number; height: number }[]) => {
    let count = 0;
    for (let i = 0; i < boxes.length; i += 1)
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!, b = boxes[j]!;
        if (a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6) count += 1;
      }
    return count;
  };
  const painted = cards.flatMap(card => card.surface === null ? [] : [{ x: (card.translate[0] ?? 0) + card.surface.x, y: (card.translate[1] ?? 0) + card.surface.y, width: card.surface.width, height: card.surface.height }]);
  const outsideViewBox = painted.filter(box => box.x < viewBox.x - 1e-6 || box.y < viewBox.y - 1e-6 || box.x + box.width > viewBox.x + viewBox.width + 1e-6 || box.y + box.height > viewBox.y + viewBox.height + 1e-6).length;
  const occurrences = [...new Set(markers.map(marker => marker.occurrence))];
  // Readability floors of §3.1 in CSS px, per text category: the smallest size
  // painted in any card row, card title and pill, including reduced sizes,
  // scaled by the paint zoom the reader actually gets. A category missing from
  // the picture reports null, which fails the driver's floor instead of passing
  // on a positive size.
  const floorOf = (category: "body" | "title" | "pill"): number | null => {
    const painted = texts.filter(text => text.category === category).map(text => text.cssPx);
    return painted.length === 0 ? null : round(Math.min(...painted), 3);
  };
  const second = render();

  return {
    fixture: fixtureName,
    width: targetWidth,
    viewport: { width: innerWidth, height: innerHeight },
    viewBox,
    displayScale,
    cssPerWorld: round(cssPerWorld, 5),
    root: { width: round(root.width, 3), height: round(root.height, 3), widthAttribute: Number(svg.getAttribute("width")), heightAttribute: Number(svg.getAttribute("height")) },
    page: { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, bodyWidth: document.body.getBoundingClientRect().width },
    deterministic: pass.svg === second.svg,
    warnings: pass.warnings,
    nestedSvgs: svg.querySelectorAll("svg").length,
    cards,
    painted,
    overlaps: overlaps(painted),
    outsideViewBox,
    cardTextOverflow,
    markers,
    markersPerRelationship: Object.fromEntries(occurrences.map(occurrence => [occurrence, markers.filter(marker => marker.occurrence === occurrence).length])),
    markersWithInk: markerInk.filter(entry => entry.ink >= 8).length,
    markersSampled: markers.filter(marker => marker.sampled).length,
    markersVisible: markers.filter(marker => marker.hits > 0).length,
    paintOrder: { cardsBeforeMarkers: firstMarker < 0 || (lastCard >= 0 && lastCard < firstMarker), lastCard, firstMarker },
    midWordBreaks: midWord,
    labels: { total: labels.length, pills: labels.filter(pill).length },
    textSizes: { card: sizes(cards.flatMap(card => card.texts)), labels: sizes(texts.slice(cards.reduce((total, card) => total + card.texts.length, 0))) },
    cssFloors: { body: floorOf("body"), title: floorOf("title"), pill: floorOf("pill") },
    minTextCss: round(Math.min(...texts.map(text => text.cssPx)), 3),
    maxTextCss: round(Math.max(...texts.map(text => text.cssPx)), 3),
    unresolvedTokens: unresolvedTokens(pass.svg),
    cardSurfaces,
    raster: { scale: RASTER_SCALE, width: standalone.width, height: standalone.height, natural: standalone.natural },
    svgLength: pass.svg.length,
  };
}

const pass = render();
frame.innerHTML = pass.svg;
Object.assign(window, { erdPaint: { ready: true, fixture: fixtureName, width: targetWidth, svg: pass.svg, measure } });
