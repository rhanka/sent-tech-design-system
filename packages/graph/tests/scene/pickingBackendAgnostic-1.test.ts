import { describe, expect, it } from "vitest";
import { createGraphRenderer } from "../../src";
import { buildGraphRendererPayload } from "../scene/profile";
import { findNearestNode } from "../../src/scene";
import { makeCanvas, makeScene } from "./pickingBackendAgnostic-fixture1";
import { worldToCursor, pickAt } from "./pickingBackendAgnostic-fixture2";

describe("B1-P4 picking is backend-agnostic (no GPU pick needed)", () => {
  it("the renderer exposes NO picking / hit-test / readPixels API on EITHER backend", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    for (const backend of ["canvas2d", "webgl"]) {
      const renderer = createGraphRenderer(makeCanvas(backend), { backend, pixelRatio: 1 });
      renderer.setGraph(payload.renderGraph);
      renderer.setStyle(payload.style);
      renderer.setCamera({ x: 0, y: 0, zoom: 1 });
      expect(() => renderer.render()).not.toThrow();
      for (const method of ["pick", "hitTest", "nodeAt", "pickNode", "readPixels"]) {
        expect(renderer[method], `renderer.${method}`).toBeUndefined();
      }
      expect(renderer.snapshot().backend).toBe(backend);
      renderer.destroy();
    }
  });
  it("the CPU hit-test returns the SAME node under canvas2d and webgl for every cursor", () => {
    const scene = makeScene();
    const camera = { x: 0, y: 0, zoom: 1.4 };
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    const canvas2d = makeCanvas("canvas2d");
    const webgl = makeCanvas("webgl");
    const r2d = createGraphRenderer(canvas2d, { backend: "canvas2d", pixelRatio: 1 });
    const rgl = createGraphRenderer(webgl, { backend: "webgl", pixelRatio: 1 });
    for (const r of [r2d, rgl]) {
      r.setGraph(payload.renderGraph);
      r.setStyle(payload.style);
      r.setCamera(camera);
      r.render();
    }
    expect(r2d.snapshot().backend).toBe("canvas2d");
    expect(rgl.snapshot().backend).toBe("webgl");
    const cursors = [];
    for (const node of scene.nodes) {
      cursors.push(worldToCursor(canvas2d, camera, node.x, node.y));
    }
    cursors.push(worldToCursor(canvas2d, camera, 0, 0));
    cursors.push(worldToCursor(canvas2d, camera, 500, -300));
    cursors.push(worldToCursor(canvas2d, camera, 306, 202));
    for (const cursor of cursors) {
      const hit2d = pickAt(payload, canvas2d, camera, cursor.x, cursor.y);
      const hitGl = pickAt(payload, webgl, camera, cursor.x, cursor.y);
      expect(hitGl).toBe(hit2d);
    }
    r2d.destroy();
    rgl.destroy();
  });
  it("a cursor dead-centre on each node picks THAT node, independent of backend", () => {
    const scene = makeScene();
    const camera = { x: 20, y: -10, zoom: 1 };
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    const canvas = makeCanvas("webgl");
    const renderer = createGraphRenderer(canvas, { backend: "webgl", pixelRatio: 1 });
    renderer.setGraph(payload.renderGraph);
    renderer.setStyle(payload.style);
    renderer.setCamera(camera);
    renderer.render();
    expect(renderer.snapshot().backend).toBe("webgl");
    for (const node of scene.nodes) {
      const cursor = worldToCursor(canvas, camera, node.x, node.y);
      const hit = pickAt(payload, canvas, camera, cursor.x, cursor.y);
      expect(hit, `cursor over ${node.id}`).toBe(node.id);
    }
    renderer.destroy();
  });
  it("findNearestNode geometry comes from the shared payload, not any backend", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    const hit = findNearestNode(payload, 180, -120, 16);
    expect(hit.id).toBe("beta");
    expect(hit.distance).toBeCloseTo(0, 6);
    expect(hit.radius).toBeGreaterThan(0);
    expect(findNearestNode(payload, 900, 900, 16)).toBeNull();
  });
});
