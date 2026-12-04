import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderCardSvg } from "../../../diagram-canvas/src/presentation/renderCardSvg";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { openOracle } from "./cdp-harness.mjs";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { contentBBox, diffPixels } from "./diff.mjs";
// @ts-expect-error -- The golden harness is shared plain ESM.
import { encodePng } from "./png.mjs";

const tolerances = {
  frame: { channelTolerance: 1, maxFailingPixels: 0 },
  text: { channelTolerance: 2, maxFailingPixels: 0 },
};
type Primitive = keyof typeof tolerances;
const primitives: Primitive[] = ["frame", "text"];
const out = new URL("./__out__/r7/", import.meta.url);
const { svg: cardSvg } = renderCardSvg({ entityId: "r7", title: "État r7", body: [] });

interface CandidateChange {
  shift?: number;
  weight?: number;
  color?: readonly [number, number, number];
}

describe.skipIf(process.env.GOLDEN_ENABLE_WEBGL !== "1")("r7 isolated SVG ↔ WebGL2", () => {
  let oracle: Awaited<ReturnType<typeof openOracle>>;
  beforeAll(async () => { oracle = await openOracle(); });
  afterAll(async () => { await oracle?.close(); });

  async function compare(kind: Primitive, scale: number, change: CandidateChange = {}) {
    const options = { ...change, cardSvg: kind === "text" ? cardSvg : undefined };
    const { width, height, reference, candidate } = await oracle.evaluate(
      `import("/r7-primitives.mjs").then(({ capturePrimitive }) =>
        capturePrimitive(${JSON.stringify(kind)}, ${scale}, ${JSON.stringify(options)}))`,
    );
    const svg = { width, height, data: Buffer.from(reference, "base64") };
    const webgl = { width, height, data: Buffer.from(candidate, "base64") };
    const delta = diffPixels(svg, webgl, tolerances[kind]);
    if (!delta.pass && change.weight === undefined && change.color === undefined) {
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
    return { delta, svg: bounds(contentBBox(svg)), webgl: bounds(contentBBox(webgl)) };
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
});
