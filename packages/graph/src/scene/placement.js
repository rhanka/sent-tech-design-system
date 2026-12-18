// MIT · Studio port faea9376c
import { computeLayout } from "../processing/graph-layout.js";
import { finiteNumber } from "./fields.js";

const RECON_BOX_BASE_HEIGHT_PX = 18;
const RECON_BOX_FONT_RATIO = 12 / 22;
const RECON_BOX_MARGIN_RATIO = 5 / 22;
const RECON_BOX_EMPTY_RATIO = 10 / 22;
const RECON_TWIN_GAP_RATIO = 0.5;
const RECON_FALLBACK_GLYPH_RATIO = 0.6;
function measureLabelWidthPx(text, font) {
  const size = Number.parseFloat(font);
  return text.length * (finiteNumber(size) ? size : 12) * RECON_FALLBACK_GLYPH_RATIO;
}

export function reconBoxWorldWidth(label, { pixelRatio = 1, measure = measureLabelWidthPx } = {}) {
  const ratio = finiteNumber(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const heightWorld = RECON_BOX_BASE_HEIGHT_PX * ratio;
  const text = label == null ? "" : String(label);
  if (!text) return heightWorld * RECON_BOX_EMPTY_RATIO;
  const fontWorld = heightWorld * RECON_BOX_FONT_RATIO;
  const textWidth = measure(text, `${fontWorld}px sans-serif`);
  return textWidth + 2 * heightWorld * RECON_BOX_MARGIN_RATIO;
}

export function reconTwinPinOffset(labelA, labelB, options = {}) {
  const pixelRatio = finiteNumber(options.pixelRatio)
    ? options.pixelRatio
    : 1;
  const opts = { ...options, pixelRatio };
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  const gap = RECON_BOX_BASE_HEIGHT_PX * ratio * RECON_TWIN_GAP_RATIO;
  const halfA = reconBoxWorldWidth(labelA, opts) / 2;
  const halfB = reconBoxWorldWidth(labelB, opts) / 2;
  return (halfA + halfB + gap) / 2;
}

export function attachReconLayout(scene, options = {}) {
  if (!scene || !Array.isArray(scene.nodes) || scene.nodes.length === 0) return scene;
  const pinned = scene.nodes.filter((n) => finiteNumber(n.fx) && finiteNumber(n.fy));
  const width = finiteNumber(options.width) ? options.width : 720;
  const height = finiteNumber(options.height) ? options.height : 560;
  const cx = pinned.length ? pinned.reduce((s, n) => s + n.fx, 0) / pinned.length : width / 2;
  const cy = pinned.length ? pinned.reduce((s, n) => s + n.fy, 0) / pinned.length : height / 2;
  const layoutNodes = scene.nodes.map((n) => ({
    id: n.id,
    fx: finiteNumber(n.fx) ? n.fx - cx + width / 2 : undefined,
    fy: finiteNumber(n.fy) ? n.fy - cy + height / 2 : undefined,
  }));
  const positions = computeLayout(layoutNodes, scene.edges ?? [], {
    iterations: 120,
    width,
    height,
    ...options,
  });
  const byId = new Map(positions.map((p) => [p.id, p]));
  const nodes = scene.nodes.map((n) => {
    const p = byId.get(n.id);
    if (!p) return n;
    const x = p.x - width / 2 + cx;
    const y = p.y - height / 2 + cy;
    return { ...n, x, y, fx: x, fy: y };
  });
  return { ...scene, nodes };
}

export function attachForceLayout(scene, options = {}) {
  if (!scene || !Array.isArray(scene.nodes) || scene.nodes.length === 0) return scene;
  const n = scene.nodes.length;
  const width = finiteNumber(options.width) ? options.width : Math.max(1200, Math.sqrt(n) * 42);
  const height = finiteNumber(options.height) ? options.height : Math.max(900, Math.sqrt(n) * 32);
  const iterations = finiteNumber(options.iterations)
    ? options.iterations
    : n > 1500 ? 90 : n > 600 ? 130 : 180;
  const positions = computeLayout(
    scene.nodes.map((node) => ({
      id: node.id,
      fx: finiteNumber(node.fx) ? node.fx : undefined,
      fy: finiteNumber(node.fy) ? node.fy : undefined,
    })),
    scene.edges ?? [],
    { iterations, width, height },
  );
  const byId = new Map(positions.map((p) => [p.id, p]));
  const nodes = scene.nodes.map((node) => {
    const p = byId.get(node.id);
    return p ? { ...node, x: p.x, y: p.y } : node;
  });
  return { ...scene, nodes };
}
