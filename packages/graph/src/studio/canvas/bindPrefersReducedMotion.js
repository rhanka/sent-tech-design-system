// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { LAYOUT_MODE_FORCE } from "../../scene/index.js";

export function bindPrefersReducedMotion(ctx) {
  function prefersReducedMotion() {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function resetLayoutState() {
    ctx.cancelLayoutMorphFrame();
    ctx.cancelGroupTweenFrame();
    ctx.cancelCameraTween();
    ctx.hoverIntent.cancel();
    ctx.morphActive = false;
    ctx.liveMorphBuffer = null;
    ctx.activeLayoutBuffer = null;
    ctx.layoutMode = LAYOUT_MODE_FORCE;
    ctx.groupSwapPending = false;
    ctx.pendingPostSwapRestyle = false;
    ctx.pendingGroupSettle = null;
    ctx.forceSolveToken++;
    ctx.draggedPositions.clear();
  }

  function resetTransientLayoutState() {
    ctx.cancelLayoutMorphFrame();
    ctx.cancelCameraTween();
    ctx.hoverIntent.cancel();
    if (typeof window !== "undefined" && ctx.zoomSettleTimer !== null) {
      window.clearTimeout(ctx.zoomSettleTimer);
      ctx.zoomSettleTimer = null;
    }
    ctx.forceSolveToken++;
    ctx.draggedPositions.clear();
  }

  function currentLayoutBuffer() {
    if (!ctx.payload?.renderGraph?.positions) return null;
    return ctx.layoutMorphFrame !== null && ctx.liveMorphBuffer
      ? new Float32Array(ctx.liveMorphBuffer)
      : new Float32Array(ctx.payload.renderGraph.positions);
  }

  function currentPositionMap() {
    const graph = ctx.payload?.renderGraph;
    const positions = ctx.currentLayoutBuffer();
    if (!graph || !positions) return null;
    const map = new Map();
    for (let i = 0; i < graph.nodeIds.length; i++) {
      map.set(graph.nodeIds[i], { x: positions[i * 2] ?? 0, y: positions[i * 2 + 1] ?? 0 });
    }
    return map;
  }

  function bakedPositionMap() {
    if (!ctx.scene?.nodes) return undefined;
    const map = new Map();
    for (const node of ctx.scene.nodes) {
      const x = Number.isFinite(node.x) ? node.x : node.fx;
      const y = Number.isFinite(node.y) ? node.y : node.fy;
      if (Number.isFinite(x) && Number.isFinite(y)) map.set(node.id, { x, y });
    }
    return map.size > 0 ? map : undefined;
  }

  async function computeForceRelayoutBuffer({ warmStart = true } = {}) {
    const graph = ctx.payload?.renderGraph;
    if (!graph || !ctx.scene?.nodes) return null;
    const initialPositions = (warmStart ? ctx.currentPositionMap() : null) ?? ctx.bakedPositionMap();
    let solved;
    try {
      solved = await ctx.solveForce(
        ctx.scene.nodes.map((node) => {
          const pinned = ctx.draggedPositions.get(node.id);
          return pinned ? { id: node.id, fx: pinned.x, fy: pinned.y } : { id: node.id };
        }),
        ctx.scene.edges ?? [],
        {
          repulsion: ctx.forceSpread,
          linkDistance: ctx.forceLinks,
          iterations: ctx.FORCE_SLIDER_ITERATIONS,
          initialPositions,
        },
      );
    } catch {
      return null;
    }
    if (!Array.isArray(solved) || solved.length !== graph.nodeIds.length) return null;
    const byId = new Map(solved.map((node) => [node.id, node]));
    const buffer = new Float32Array(graph.nodeIds.length * 2);
    for (let i = 0; i < graph.nodeIds.length; i++) {
      const p = byId.get(graph.nodeIds[i]);
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      buffer[i * 2] = p.x;
      buffer[i * 2 + 1] = p.y;
    }
    return buffer;
  }

  async function resolveForceLayout({ warmStart = true } = {}) {
    if (ctx.layoutMode !== LAYOUT_MODE_FORCE) ctx.layoutMode = LAYOUT_MODE_FORCE;
    const token = ++ctx.forceSolveToken;
    const target = await ctx.computeForceRelayoutBuffer({ warmStart });
    if (!target || token !== ctx.forceSolveToken || !ctx.mounted || ctx.layoutMode !== LAYOUT_MODE_FORCE)
      return;
    ctx.forceBaseBuffer = new Float32Array(target);
    ctx.coordinateEpoch += 1;
    ctx.startLayoutMorphToBuffer(LAYOUT_MODE_FORCE, target);
  }

  function resetForceLayout() {
    const target = ctx.bakedPositionBuffer;
    const expected = ctx.payload?.renderGraph?.nodeIds?.length;
    if (target && Number.isInteger(expected) && target.length === expected * 2) {
      if (ctx.layoutMode !== LAYOUT_MODE_FORCE) ctx.layoutMode = LAYOUT_MODE_FORCE;
      ctx.forceSolveToken += 1;
      ctx.draggedPositions.clear();
      const restored = new Float32Array(target);
      ctx.forceBaseBuffer = new Float32Array(target);
      ctx.coordinateEpoch += 1;
      ctx.startLayoutMorphToBuffer(LAYOUT_MODE_FORCE, restored);
      return;
    }
    ctx.resolveForceLayout({ warmStart: false });
  }

  function commitForceSpread(event) {
    ctx.forceSpread = Number(event?.currentTarget?.value ?? ctx.forceSpread);
    ctx.resolveForceLayout({ warmStart: true });
  }

  Object.assign(ctx, { prefersReducedMotion, resetLayoutState, resetTransientLayoutState, currentLayoutBuffer, currentPositionMap, bakedPositionMap, computeForceRelayoutBuffer, resolveForceLayout, resetForceLayout, commitForceSpread });
}
