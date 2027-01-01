// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { isBoxShape, truncateLabel } from "../../scene/index.js";

export function bindScheduleResize(ctx) {
  function scheduleResize() {
    if (typeof window === "undefined") return;
    if (ctx.resizeFrame !== null) return;
    ctx.resizeFrame = window.requestAnimationFrame(() => {
      ctx.resizeFrame = null;
      ctx.handleResize();
    });
  }

  function computeNodeDegrees() {
    ctx.nodeDegrees = [];
    ctx.maxNodeDegree = 1;
    ctx.labelEligibleIds = [];
    const graph = ctx.payload?.renderGraph;
    if (!graph) return;
    const nodeCount = graph.nodeIds.length;
    const degrees = new Array(nodeCount).fill(0);
    const edgeCount = graph.edges.length / 2;
    for (let e = 0; e < edgeCount; e += 1) {
      degrees[graph.edges[e * 2]] += 1;
      degrees[graph.edges[e * 2 + 1]] += 1;
    }
    let max = 1;
    for (let i = 0; i < nodeCount; i += 1) {
      if (degrees[i] > max) max = degrees[i];
    }
    ctx.nodeDegrees = degrees;
    ctx.maxNodeDegree = max;
    const threshold = ctx.labelDegreeRatio * max;
    const eligible = [];
    for (let i = 0; i < nodeCount; i += 1) {
      if (degrees[i] >= threshold && degrees[i] > 0) eligible.push(graph.nodeIds[i]);
    }
    ctx.labelEligibleIds = eligible;
  }

  function degreeForNodeId(nodeId) {
    const idx = ctx.payload?.nodeIndexById?.get(nodeId);
    return Number.isInteger(idx) ? (ctx.nodeDegrees[idx] ?? 0) : 0;
  }

  function worldToScreen(worldX, worldY) {
    if (!ctx.canvas) return null;
    const rect = ctx.canvas.getBoundingClientRect();
    const scaleX = ctx.canvas.width / Math.max(1, rect.width);
    const scaleY = ctx.canvas.height / Math.max(1, rect.height);
    return {
      x: ((worldX - ctx.camera.x) * ctx.camera.zoom) / scaleX + rect.width / 2,
      y: ((worldY - ctx.camera.y) * ctx.camera.zoom) / scaleY + rect.height / 2,
    };
  }

  function updateLabels() {
    const graph = ctx.payload?.renderGraph;
    if (ctx.labelMode === "none" || !graph || !ctx.canvas) {
      ctx.labels = [];
      return;
    }
    if (ctx.labelsHidden) return;
    const activeIds = new Set(
      [ctx.hoveredNodeId, ctx.focusId, ...(ctx.selectedIds ?? []), ctx.draggingNodeId].filter(Boolean),
    );
    const ids = new Set(ctx.labelEligibleIds);
    for (const id of activeIds) ids.add(id);
    const rect = ctx.canvas.getBoundingClientRect();
    // Box-shaped nodes without an in-box renderer label still get their
    // name here (above the glyph); when the renderer already draws the
    // label inside the box, the HTML label would duplicate it. Exclude
    // those first so they never consume the narrow-canvas label budget.
    const isRendererLabeled = id => {
      const idx = ctx.payload.nodeIndexById?.get(id);
      const node = Number.isInteger(idx) ? ctx.payload.nodeById?.get(id) : null;
      return !!node && isBoxShape(node?.shape) && !!ctx.payload.style?.nodeLabels?.[idx];
    };
    let candidates = [...ids].filter(id => !isRendererLabeled(id));
    // Narrow canvas (phone): all eligible names overlap into illegibility.
    // Keep the active ones plus the highest-degree hubs (8 total).
    if (rect.width > 0 && rect.width < 480 && candidates.length > 8) {
      const degree = id => ctx.nodeDegrees?.[ctx.payload.nodeIndexById?.get(id)] ?? 0;
      candidates = candidates
        .sort((a, b) => (activeIds.has(b) - activeIds.has(a)) || (degree(b) - degree(a)))
        .slice(0, 8);
    }
    const next = [];
    for (const id of candidates) {
      const idx = ctx.payload.nodeIndexById?.get(id);
      if (!Number.isInteger(idx)) continue;
      const node = ctx.payload.nodeById?.get(id);
      const worldX = graph.positions[idx * 2] ?? 0;
      const worldY = graph.positions[idx * 2 + 1] ?? 0;
      const screen = ctx.worldToScreen(worldX, worldY);
      if (!screen) continue;
      // Off-canvas nodes get no label: clamping them to the edges would
      // pile many names on top of each other when panning/zooming.
      if (rect.width > 0 && rect.height > 0 &&
          (screen.x < 0 || screen.x > rect.width || screen.y < 0 || screen.y > rect.height)) continue;
      const radius = (ctx.payload.style?.nodeSizes?.[idx] ?? ctx.NODE_RADIUS) * ctx.camera.zoom;
      const fullLabel = node?.label ?? id;
      // Keep labels inside the canvas instead of clipping at the edges.
      const clampedX = rect.width > 88
        ? Math.max(44, Math.min(rect.width - 44, screen.x)) : screen.x;
      next.push({
        id,
        label: truncateLabel(fullLabel, ctx.labelMaxChars),
        fullLabel,
        x: clampedX,
        y: screen.y - radius - 4,
        active: activeIds.has(id),
      });
    }
    ctx.labels = hideOverlappingLabels(next);
  }

  // Lot13 C: a name that would cover another name or a node glyph is
  // hidden. Priority: selected, then hovered/focused/dragged,
  // neighbour of the selection, then degree. The hovered name is
  // force-shown (hidden names appear on hover); zooming in spreads
  // the boxes, so hidden names reappear on the next updateLabels.
  // Box geometry mirrors studio.css: span centred on x, bottom at y,
  // .7rem font with .25rem horizontal padding.
  const LABEL_HEIGHT_PX = 16;
  function labelBox(item) {
    const w = item.label.length * 6.5 + 8;
    return { x1: item.x - w / 2, x2: item.x + w / 2, y1: item.y - LABEL_HEIGHT_PX, y2: item.y };
  }
  function boxesOverlap(a, b) {
    return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  }
  function hideOverlappingLabels(items) {
    if (items.length < 2) return items;
    const graph = ctx.payload?.renderGraph;
    const selected = new Set(ctx.selectedIds ?? []);
    const urgent = new Set([ctx.hoveredNodeId, ctx.focusId, ctx.draggingNodeId].filter(Boolean));
    const neighbourIds = new Set();
    if (selected.size && graph?.edges?.length && graph?.nodeIds) {
      for (let e = 0; e + 1 < graph.edges.length; e += 2) {
        const s = graph.nodeIds[graph.edges[e]], t = graph.nodeIds[graph.edges[e + 1]];
        if (selected.has(s)) neighbourIds.add(t);
        if (selected.has(t)) neighbourIds.add(s);
      }
    }
    const rank = id => selected.has(id) ? 0 : urgent.has(id) ? 1 : neighbourIds.has(id) ? 2 : 3;
    const degree = id => ctx.nodeDegrees?.[ctx.payload.nodeIndexById?.get(id)] ?? 0;
    const glyphBoxes = [];
    if (graph?.positions && graph?.nodeIds) {
      for (let i = 0; i < graph.nodeIds.length; i += 1) {
        const screen = ctx.worldToScreen(graph.positions[i * 2] ?? 0, graph.positions[i * 2 + 1] ?? 0);
        if (!screen) continue;
        const r = (ctx.payload.style?.nodeSizes?.[i] ?? ctx.NODE_RADIUS) * ctx.camera.zoom;
        glyphBoxes.push({ id: graph.nodeIds[i], box: { x1: screen.x - r, x2: screen.x + r, y1: screen.y - r, y2: screen.y + r } });
      }
    }
    const ordered = [...items].sort((a, b) =>
      (rank(a.id) - rank(b.id)) || (degree(b.id) - degree(a.id)));
    const accepted = [], acceptedBoxes = [];
    for (const item of ordered) {
      const box = labelBox(item);
      if (acceptedBoxes.some(b => boxesOverlap(box, b))) continue;
      if (glyphBoxes.some(g => g.id !== item.id && boxesOverlap(box, g.box))) continue;
      accepted.push(item);
      acceptedBoxes.push(box);
    }
    // Show on hover: the hovered name always appears.
    if (ctx.hoveredNodeId && !accepted.some(i => i.id === ctx.hoveredNodeId)) {
      const hovered = items.find(i => i.id === ctx.hoveredNodeId);
      if (hovered) accepted.push(hovered);
    }
    return accepted;
  }

  function setLabelsHidden(hidden) {
    if (ctx.labelEligibleIds.length <= ctx.LABEL_SKIP_THRESHOLD) {
      ctx.labelsHidden = false;
      ctx.updateLabels();
      return;
    }
    if (ctx.labelsHidden === hidden) {
      if (!hidden) ctx.updateLabels();
      return;
    }
    ctx.labelsHidden = hidden;
    if (hidden) {
      ctx.updateLabels();
      ctx.labels = [];
    } else {
      ctx.updateLabels();
    }
  }

  function eventToWorld(event) {
    if (!ctx.canvas || !ctx.camera.zoom) return null;
    const rect = ctx.canvas.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const scaleX = ctx.canvas.width / Math.max(1, rect.width);
    const scaleY = ctx.canvas.height / Math.max(1, rect.height);
    const screenX = (localX - rect.width / 2) * scaleX;
    const screenY = (localY - rect.height / 2) * scaleY;
    return {
      x: ctx.camera.x + screenX / ctx.camera.zoom,
      y: ctx.camera.y + screenY / ctx.camera.zoom,
      scale: Math.max(scaleX, scaleY),
      localX,
      localY,
    };
  }

  Object.assign(ctx, { scheduleResize, computeNodeDegrees, degreeForNodeId, worldToScreen, updateLabels, setLabelsHidden, eventToWorld });
}
