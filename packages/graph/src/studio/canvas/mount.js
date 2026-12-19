import { createLayoutClient } from "@sentropic/graph/layout-client";
import { createContext } from "./context.js";
import { readTheme } from "./theme.js";

export function mountCanvas(container, view) {
  const { ui, controller } = view;
  const ctx = createContext();
  const client = createLayoutClient();
  const snapshotId = JSON.stringify([controller.model.dataset.id, controller.model.dataset.revision]);
  let version = 0;
  ctx.solveForce = async (nodes, edges, options) => {
    const result = await client.request({ snapshotId, version: ++version, nodes,
      edges: edges.map(({ source, target }) => ({ source, target })),
      options: { ...options, initialPositions: Object.fromEntries(options.initialPositions ?? []) } });
    if (result.status !== "fulfilled") return null;
    return nodes.map(({ id }, i) => ({ id, x: result.positions[2*i], y: result.positions[2*i+1] }));
  };
  ui.canvas = ctx;
  ctx.container = container;
  ctx.onSelect = value => controller.dispatch({ type: "entity", value });
  ctx.onOpenEntity = value => controller.dispatch({ type: "open", value });
  const make = (tag, cls) => {
    const el = document.createElement(tag);
    el.className = "st-studio__" + cls;
    container.append(el);
    return el;
  };
  ctx.overlayCanvas = make("canvas", "overlay");
  const badge = make("span", "backend");
  const tooltip = make("span", "tooltip");
  const labels = make("div", "labels");
  tooltip.hidden = true;
  const original = ctx.updateLabels;
  ctx.updateLabels = () => {
    original();
    labels.hidden = ctx.labelsHidden;
    labels.replaceChildren(...ctx.labels.map(item => {
      const el = document.createElement("span");
      el.textContent = item.label;
      el.style.left = item.x + "px";
      el.style.top = item.y + "px";
      return el;
    }));
  };
  function hover() {
    const hit = ctx.hoveredNode ?? ctx.hoveredEdge;
    tooltip.hidden = !hit;
    if (!hit) return;
    tooltip.textContent = hit.label ?? hit.edge?.relation ?? hit.id;
    tooltip.style.left = Math.max(0, Math.min(container.clientWidth - tooltip.offsetWidth, hit.localX + 12)) + "px";
    tooltip.style.top = Math.max(0, hit.localY - tooltip.offsetHeight - 10) + "px";
  }
  const ensure = ctx.ensureRenderer;
  ctx.ensureRenderer = force => {
    const changed = ensure(force);
    badge.textContent = ctx.activeBackend === "webgl" ? "WebGL2" : "Canvas2D";
    return changed;
  };
  ctx.replaceCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.className = "st-studio__canvas";
    ctx.canvas?.remove();
    ctx.canvas = canvas;
    container.prepend(canvas);
    canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      ctx.toggleRenderBackend();
    });
    const events = { wheel: ctx.handleWheel, pointerdown: ctx.handlePointerDown, pointermove: ctx.handlePointerMove,
      pointerup: ctx.handlePointerUp, pointercancel: ctx.handlePointerLeave, pointerleave: ctx.handlePointerLeave,
      click: ctx.handleClick, dblclick: ctx.handleDoubleClick };
    for (const [name, handler] of Object.entries(events)) canvas.addEventListener(name, handler);
    canvas.addEventListener("pointermove", hover);
    canvas.addEventListener("pointerleave", hover);
  };
  ctx.replaceCanvas();
  const mode = () => {
    ctx.theme = { ...readTheme(container), profile: controller.model.dataset.profile };
    ui.palette = ctx.theme.palette;
    ctx.updateDisplayStyle();
    ui.refresh();
  };
  mode();
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  media?.addEventListener("change", mode);
  const observer = new MutationObserver(mode);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-st-theme", "data-color-mode"] });
  const metrics = ctx.overlayCanvas.getContext("2d");
  controller.measure({ pixelRatio: window.devicePixelRatio, measure(text, font) {
    metrics.font = font;
    return metrics.measureText(text).width;
  } });
  let current;
  function update(m) {
    const graph = m.comparison ?? m.graphView;
    const key = m.state.activeView;
    if (current && current !== key) ui.cameras[current] = ctx.camera;
    const restore = current !== key && ui.cameras[key];
    current = key;
    ctx.scene = graph.scene;
    ctx.labelMode = m.comparison ? "plain" : "none";
    ctx.groupTransition = graph.groupTransition;
    ctx.selectedIds = graph.selectedIds;
    ctx.centerOnIds = m.comparison?.selectedIds ?? [];
    ctx.focusId = graph.focusId;
    if (ctx.mounted) {
      ctx.sceneChanged();
      ctx.selectionChanged();
      if (restore) { ctx.camera = restore; ctx.applyCamera(); }
    }
  }
  update(controller.model);
  const cleanup = ctx.mount();
  if (ui.cameras[current]) { ctx.camera = ui.cameras[current]; ctx.applyCamera(); }
  const unsubscribe = controller.subscribe(update);
  return () => {
    ui.cameras[current] = ctx.camera;
    unsubscribe();
    cleanup();
    client.terminate();
    observer.disconnect();
    media?.removeEventListener("change", mode);
    container.replaceChildren();
    ui.canvas = null;
  };
}

export function attachPart(element, kind, view, props) {
  if (kind === "canvas") return mountCanvas(element, view);
  const render = kind === "source" ? props.renderSource : props.renderCitations;
  return render?.(element, view.controller.model);
}
