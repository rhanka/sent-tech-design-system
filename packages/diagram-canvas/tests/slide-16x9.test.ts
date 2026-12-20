import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { canonicalBytes, digestOfPreimage as hash } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { slideFrame16x9, validateDiagramShapesV1 } from "../src/diagram-shapes-v1.js";
import { rectContainsRect } from "../src/geometry.js";
import { buildFixture, measure, placementDigest } from "./support/slideFixture.js";

const raw = readFileSync(new URL("../contracts/slide-16x9.v1.json", import.meta.url), "utf8");
const fixture = JSON.parse(raw);
const receipt = "024bffd988189983776740cced2d84e4d5b6c9bff67120814e6e595d192204c1";

describe("neutral expanded ArchiMate slide", () => {
  it("pins the canonical fixture independently of its instance, notation and geometry", () => {
    expect(raw).toBe(canonicalBytes(fixture));
    expect(createHash("sha256").update(raw).digest("hex")).toBe(receipt);
    expect(readFileSync(new URL("../contracts/slide-16x9.v1.sha256", import.meta.url), "utf8")).toBe(receipt + "\n");
    const { input, expected } = fixture;
    const { placement } = expected.reader;
    expect(validateDiagramShapesV1(canonicalBytes(input.shapes), expected.pivot, input.frame)).toEqual(expected.reader);
    expect(hash(placement)).toBe(placementDigest);
    expect(placement.geometry.digest).toBe("ec005c2585b060d47d5918493a373a1e4bf86eb747838c051a5db91937234cee");
    expect(placement.scene).toEqual({ x: -53.5, y: -16.03125, width: 705, height: 396.5625 });
    expect(input.shapes.body.contentBounds).toEqual({ x: 0, y: 0, width: 598, height: 364.5 });
    const { scene, geometry } = placement;
    const first = geometry.boxes["occurrence:e.clerk"];
    const scale = Math.min(expected.slotEMU.width / scene.width, expected.slotEMU.height / scene.height);
    expect([first.x - scene.x, first.y - scene.y, first.width, first.height].map(n => Math.round(scale * n)))
      .toEqual([925209, 277238, 4496340, 2529191]);
  });

  it("rebuilds every byte after map reversal and retained-view replay", () => {
    const original = measure();
    for (const measured of [original, measure(true), measure(false, original.envelope.viewDocument)]) {
      const rebuilt = buildFixture(measured, fixture.expected.pivot);
      expect(canonicalBytes(rebuilt)).toBe(raw);
    }
  });

  it.each([
    { x: -27.25, y: 80, width: 2000, height: 34 },
    { x: 13, y: -1.5, width: 18, height: 3000 },
    { x: 1.01, y: -0.001, width: 1.345, height: 2.003 },
  ])("fits wide, tall and fractional content without clipping ($width)", bounds => {
    const scene = slideFrame16x9(bounds);
    expect(scene.width * 9).toBe(scene.height * 16);
    expect(rectContainsRect(scene, {
      x: bounds.x - 16, y: bounds.y - 16, width: bounds.width + 32, height: bounds.height + 32,
    })).toBe(true);
    expect(Math.abs(scene.x + scene.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(1 / 64);
    expect(Math.abs(scene.y + scene.height / 2 - bounds.y - bounds.height / 2)).toBeLessThan(1 / 64);
  });

  it("frames r7 without changing its aspect miss or warning policy", () => {
    const bounds = { x: 0, y: 0, width: 3654.703125, height: 2008 };
    expect(bounds.width / bounds.height / (16 / 9) - 1).toBeGreaterThan(0.02);
    expect(slideFrame16x9(bounds)).toMatchObject({ width: 3686.75, height: 2073.796875 });
    for (const width of [0, -1, Infinity, NaN, Number.MAX_SAFE_INTEGER]) {
      expect(() => slideFrame16x9({ ...bounds, width })).toThrow();
    }
  });
});
