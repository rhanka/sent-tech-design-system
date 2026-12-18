import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { r7ConnectorsFixture } from "../../../diagram-canvas/test-support/r7ConnectorsFixture";
import { connectorPath } from "../../../diagram-canvas/src/presentation/connectorPath";
import { renderSceneSvg } from "../../../diagram-canvas/src/presentation/renderSceneSvg";
import { CONNECTOR_HEAD_SPECS, resolveConnectorHead } from "../../../diagram-canvas/src/layout/connectorHead";
import { renderCardSvg } from "../../../diagram-canvas/src/presentation/renderCardSvg";
import type { PositionedEdge } from "../../src/webgl-edges";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { openOracle } from "./cdp-harness.mjs";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { contentBBox, diffPixels } from "./diff.mjs";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { encodePng } from "./png.mjs";

const tolerances = {
  frame: { channelTolerance: 1, maxFailingPixels: 0 },
  text: { channelTolerance: 2, maxFailingPixels: 0 },
  connectors: { channelTolerance: 12, maxFailingPixels: 0 },
};
type Primitive = keyof typeof tolerances;
const primitives = ["frame", "text"] as const;
const out = new URL("./__out__/r7/", import.meta.url);
const { svg: cardSvg } = renderCardSvg({ entityId: "r7", title: "État r7", body: [] });
const lab = r7ConnectorsFixture();
const { svg: labSvg } = renderSceneSvg({
  ...lab, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, targetWidth: 390,
}, { fitToWindow: true, windowHeight: 844 });
const fitZoom = Number(labSvg.match(/data-display-scale="([^"]+)"/)?.[1]);
const cutouts = [{ x: 72, y: 66, width: 10, height: 28 }];
const shafts = [
  ["solid", 72, 3.5, [15, 23, 42]],
  ["emph", 88, 5, [0, 31, 51]],
  ["dashed", 104, 3.5, [15, 23, 42], [8, 6]],
  ["dotted", 123, 3.5, [15, 23, 42], [2, 5]],
] as const;

function connectorFixture(scale: number, fixedPixels?: "shaft" | "head") {
  const edges: PositionedEdge[] = [];
  const paths = shafts.map(([name, y, width, color, dash]) => {
    const points = name === "dashed" || name === "dotted"
      ? [{ x: 12, y }, { x: 112, y }, { x: 112, y: y + 14 }, { x: 146, y: y + 14 }]
      : [{ x: 12, y }, { x: 146, y }];
    const head = name === "solid" ? resolveConnectorHead({
      points, cssSpec: CONNECTOR_HEAD_SPECS.default, cornerRadius: 16, clearanceZoom: 1,
    })! : undefined;
    const d = connectorPath(points, 16, head?.pullbackWorld);
    const path = Array.from(d.matchAll(/([MLQ])([\d.]+) ([\d.]+)(?: ([\d.]+) ([\d.]+))?/g),
      ([, type, x, py, endX, endY]) => type === "Q"
        ? { x: Number(endX), y: Number(endY), control: { x: Number(x), y: Number(py) } }
        : { x: Number(x), y: Number(py) });
    const headScale = fixedPixels === "head" ? scale : 1;
    const arrow = head && { tip: head.tip, angle: 0, length: head.lengthWorld / headScale,
      span: head.widthWorld / headScale };
    edges.push({ path, width: fixedPixels === "shaft" ? width / scale : width, color, dash, head: arrow });
    if (arrow) edges.push({ path: [{ x: 146, y: 32 }], width, color, head: { ...arrow, tip: { x: 146, y: 32 } } });
    const tag = labSvg.match(new RegExp(`<path data-scene-edge="occurrence:r.r-${name}"[^>]+/>`))![0];
    return tag.replace(/ d="[^"]*"/, ` d="${d}"`).replace(/ marker-end="[^"]*"/, "")
      + (head ? `<path d="${head.path}" fill="#0f172a"/><path d="${head.path}" fill="#0f172a" transform="translate(0 -40)"/>` : "");
  });
  const mask = cutouts.map(({ x, y, width, height }) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#000"/>`);
  const theme = labSvg.match(/<style>.*?<\/style>/s)?.[0];
  if (!theme) throw new Error("r7 connector scene SVG has no stylesheet");
  return { edges, cutouts, markup: `${theme}<mask id="gap" maskUnits="userSpaceOnUse"><rect width="160" height="144" fill="#fff"/>${mask}</mask><g mask="url(#gap)">${paths.join("")}</g>` };
}

function connectorMeasures({ data, width }: { data: Buffer; width: number }, scale: number) {
  const ink = (x: number, y: number) => 255 - data[(y * width + x) * 4]!;
  const column = (x: number, from: number, to: number, red: number) => {
    let total = 0;
    for (let y = Math.floor(from * scale); y < Math.ceil(to * scale); y++) total += ink(Math.floor(x * scale), y);
    return total / (255 - red);
  };
  const border = column(38, 8, 18, 71);
  const headPixels: number[][] = [];
  for (let y = Math.floor(18 * scale); y < Math.ceil(46 * scale); y++) {
    for (let x = Math.floor(115 * scale); x < width; x++) if (ink(x, y) > 30) headPixels.push([x, y]);
  }
  const dimensions = [0, 1].map(axis => {
    const positions = headPixels.map(pixel => pixel[axis]!);
    return Math.max(...positions) - Math.min(...positions) + 1;
  });
  let gap = 0;
  for (const rect of cutouts) {
    for (let y = Math.ceil(rect.y * scale); y < Math.floor((rect.y + rect.height) * scale); y++) {
      for (let x = Math.ceil(rect.x * scale); x < Math.floor((rect.x + rect.width) * scale); x++) gap += ink(x, y);
    }
  }
  return { border, ratios: [column(38, 66, 78, 15) / border, column(38, 82, 94, 0) / border], dimensions, gap };
}

interface CandidateChange {
  shift?: number;
  weight?: number;
  color?: readonly [number, number, number];
  fixedPixels?: "shaft" | "head";
}

describe.skipIf(process.env.GOLDEN_ENABLE_WEBGL !== "1")("r7 isolated SVG ↔ WebGL2", () => {
  let oracle: Awaited<ReturnType<typeof openOracle>>;
  beforeAll(async () => { oracle = await openOracle(); });
  afterAll(async () => { await oracle?.close(); });

  async function compare(kind: Primitive, scale: number, change: CandidateChange = {}) {
    const options = { ...change, cardSvg: kind === "text" ? cardSvg : undefined,
      connectors: kind === "connectors" ? connectorFixture(scale, change.fixedPixels) : undefined };
    const { width, height, reference, candidate } = await oracle.evaluate(
      `import("/r7-primitives.mjs").then(({ capturePrimitive }) =>
        capturePrimitive(${JSON.stringify(kind)}, ${scale}, ${JSON.stringify(options)}))`,
    );
    const svg = { width, height, data: Buffer.from(reference, "base64") };
    const webgl = { width, height, data: Buffer.from(candidate, "base64") };
    const delta = diffPixels(svg, webgl, tolerances[kind]);
    if ((!delta.pass || kind === "connectors") && change.weight === undefined && change.color === undefined && !change.fixedPixels) {
      mkdirSync(out, { recursive: true });
      const diff = Buffer.from(svg.data.map((value, i) =>
        i % 4 === 3 ? 255 : Math.abs(value - webgl.data[i]!),
      ));
      for (const [name, capture] of [
        ["svg", svg], ["webgl", webgl], ["diff", { width, height, data: diff }],
      ] as const) {
        writeFileSync(new URL(`${kind}-${scale}-shift${change.shift ?? 0}-${name}.png`, out), encodePng(capture));
      }
    }
    const bounds = ({ minX, minY, maxX, maxY }: {
      minX: number; minY: number; maxX: number; maxY: number;
    }) => [minX, minY, maxX, maxY];
    return { delta, svg: bounds(contentBBox(svg)), webgl: bounds(contentBBox(webgl)), captures: [svg, webgl] as const };
  }

  for (const kind of primitives) {
    for (const dpr of [1, 1.25, 2, 3]) {
      for (const zoom of [1, 2]) {
        it(`matches the ${kind} at DPR ${dpr}, zoom ${zoom}`, async () => {
          const capture = await compare(kind, dpr * zoom);
          expect(capture.delta.pass, capture.delta.reason).toBe(true);
          expect(capture.webgl).toEqual(capture.svg);
        });
      }
    }
    it(`rejects a one-device-pixel shift of the ${kind}`, async () => {
      const capture = await compare(kind, 1, { shift: 1 });
      expect(capture.delta.pass).toBe(false);
      expect(capture.webgl[0]).toBe(capture.svg[0]! + 1);
    });
  }

  it("rejects an r7 title drawn at normal weight", async () => {
    const capture = await compare("text", 1, { weight: 400 });
    expect(capture.delta.pass).toBe(false);
  });

  it("rejects a WebGL title color change at the same ink bounds", async () => {
    const capture = await compare("text", 1, { color: [51, 32, 23] });
    expect(capture.delta.pass).toBe(false);
    expect(capture.webgl).toEqual(capture.svg);
  });

  for (const dpr of [1, 1.25, 2, 3]) {
    for (const zoom of [0.30, 0.50, 1, 2, fitZoom]) {
      it(`matches r7 connector geometry at DPR ${dpr}, zoom ${zoom}`, async () => {
        const scale = dpr * zoom;
        const { captures, delta } = await compare("connectors", scale);
        for (const capture of captures) {
          const { border, ratios, dimensions, gap } = connectorMeasures(capture, scale);
          expect(border).toBeCloseTo(2 * scale, 1);
          expect(ratios[0]).toBeCloseTo(3.5 / 2, 1);
          expect(ratios[1]).toBeCloseTo(5 / 2, 1);
          expect(Math.abs(dimensions[0]! - 14.8 * scale)).toBeLessThan(2);
          expect(Math.abs(dimensions[1]! - 12.4 * scale)).toBeLessThan(2);
          expect(gap).toBe(0);
        }
        expect(delta.failingPixels / delta.totalPixels).toBeLessThan(scale < 0.75 ? 0.03 : 0.01);
        const [svg, webgl] = captures;
        const stride = svg.width * 4;
        for (let i = stride + 4; i < svg.data.length - stride - 4; i += 4) {
          if (![0, 1, 2].some(c => Math.abs(svg.data[i + c]! - webgl.data[i + c]!) > 12)) continue;
          const onContour = [-stride, 0, stride].some(row =>
            [-4, 0, 4].some(offset => svg.data[i + row + offset] !== svg.data[i]));
          expect(onContour, `interior difference at pixel ${i / 4}`).toBe(true);
        }
      });
    }
  }
  it("detects a shaft or head pinned to screen pixels", async () => {
    const shaft = await compare("connectors", 2, { fixedPixels: "shaft" });
    expect(connectorMeasures(shaft.captures[1]!, 2).ratios[0]).toBeCloseTo(3.5 / 4, 1);
    const head = await compare("connectors", 2, { fixedPixels: "head" });
    expect(connectorMeasures(head.captures[1]!, 2).dimensions[0]).toBeLessThan(17);
  });
});
