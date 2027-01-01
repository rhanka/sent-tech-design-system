import { createLayoutClient } from "@sentropic/graph/layout-client";
import { translate } from "../widgets.js";
import { shouldKeepCameraOnDatasetChange } from "./bindReadPixelRatio.js";
import { createContext } from "./context.js";
import { bindMerge } from "./merge.js";
import { readTheme } from "./theme.js";

/** Hover tooltip lines: node label/type/degree, or source/relation/target. */
export function tooltipLines({ node, edge } = {}, tr) {
  if (node) {
    const type = node.type ?? node.node_type ?? node.nodeType;
    return [node.label ?? node.id, type,
      Number.isFinite(node.degree) ? `${tr("Degree", "Degré")}: ${node.degree}` : undefined]
      .filter(line => line != null && line !== "");
  }
  if (edge) {
    return [edge.sourceLabel, edge.edge?.relation ?? edge.edge?.label ?? tr("edge", "lien"), edge.targetLabel]
      .filter(line => line != null && line !== "");
  }
  return [];
}

export function mountCanvas(container, view) {
  const { ui, controller } = view;
  const ctx = createContext();
  const client = createLayoutClient({ dispatch: controller.model.dataset.layoutDispatch ?? "auto" });
  // Snapshot identity follows the dataset OBJECT, not id+revision alone:
  // window and full scene of one load may share both yet be new graphs.
  let datasetEpoch = 0;
  let snapshotId = JSON.stringify([controller.model.dataset.id, controller.model.dataset.revision, datasetEpoch]);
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
  const badge = make("button", "backend");
  badge.type = "button";
  badge.setAttribute("aria-live", "polite");
  badge.style.pointerEvents = "auto";
  function updateBadge() {
    const tr = translate(controller.model);
    badge.title = tr(
      "Render backend — click or press Ctrl+Shift+X to switch",
      "Moteur de rendu — cliquer ou Ctrl+Shift+X pour changer",
    );
    if (ctx.backendError) {
      badge.textContent = tr(
        "Canvas2D failed — retry",
        "Échec Canvas2D — réessayer",
      );
      badge.setAttribute("aria-live", "assertive");
      badge.dataset.unavailable = "true";
      badge.dataset.error = "true";
    } else if (ctx.backendUnavailable && ctx.activeBackend !== "webgl") {
      badge.textContent = tr(
        "Simplified display",
        "Affichage simplifié",
      );
      badge.setAttribute("aria-live", "polite");
      badge.dataset.unavailable = "true";
      delete badge.dataset.error;
    } else {
      badge.textContent = ctx.activeBackend === "webgl"
        ? tr("Render: WebGL2 (beta)", "Rendu : WebGL2 (bêta)")
        : tr("Render: Canvas2D", "Rendu : Canvas2D");
      badge.setAttribute("aria-live", "polite");
      delete badge.dataset.unavailable;
      delete badge.dataset.error;
    }
  }
  badge.addEventListener("click", () => {
    ctx.toggleRenderBackend();
  });
  ctx.onBackendChange = updateBadge;
  const tooltip = make("span", "tooltip");
  tooltip.setAttribute("role", "status");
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
    const lines = tooltipLines(
      ctx.hoveredNode ? { node: ctx.hoveredNode } : { edge: ctx.hoveredEdge },
      translate(controller.model),
    );
    tooltip.replaceChildren(...lines.flatMap((line, index) => {
      const el = document.createElement(index === 0 ? "strong" : "span");
      el.textContent = line;
      el.style.display = "block";
      return index === 0 ? [el] : [document.createTextNode("\n"), el];
    }));
    tooltip.style.left = Math.max(0, Math.min(container.clientWidth - tooltip.offsetWidth, hit.localX + 12)) + "px";
    tooltip.style.top = Math.max(0, hit.localY - tooltip.offsetHeight - 10) + "px";
  }
  const ensure = ctx.ensureRenderer;
  ctx.ensureRenderer = force => {
    const changed = ensure(force);
    updateBadge();
    return changed;
  };
  ctx.replaceCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.className = "st-studio__canvas";
    ctx.canvas?.remove();
    ctx.canvas = canvas;
    container.prepend(canvas);
    canvas.addEventListener("webglcontextlost", event => {
      ctx.handleContextLost(event);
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
  // Gear settings popover: Escape or an outside pointerdown closes it. The
  // popover lives in the controls block beside this canvas host; a pointer
  // down on the gear itself is inside that host and toggles via click.
  function closeSettings() {
    if (!ui.settings) return;
    ui.settings = false;
    ui.refresh();
  }
  function settingsHost() {
    const root = container.closest(".st-studio") ?? container.ownerDocument ?? document;
    const popover = root.querySelector(".st-studio__popover");
    return popover?.closest(".st-studio__controls") ?? popover;
  }
  function onSettingsPointerDown(event) {
    if (!ui.settings) return;
    const host = settingsHost();
    if (host && !host.contains(event.target)) closeSettings();
  }
  function onSettingsKeydown(event) {
    if (ui.settings && event.key === "Escape") {
      event.preventDefault();
      closeSettings();
    }
  }
  window.addEventListener("pointerdown", onSettingsPointerDown);
  window.addEventListener("keydown", onSettingsKeydown);
  const observer = new MutationObserver(mode);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-st-theme", "data-color-mode"] });
  const metrics = ctx.overlayCanvas.getContext("2d");
  controller.measure({ pixelRatio: window.devicePixelRatio, measure(text, font) {
    metrics.font = font;
    return metrics.measureText(text).width;
  } });
  let current;
  let lastDataset = controller.model.dataset;
  function update(m) {
    let datasetChanged = false;
    if (m.dataset && m.dataset !== lastDataset) {
      datasetChanged = true;
      // In-place dataset replacement (window -> full): refresh the layout
      // snapshot identity and the theme profile the payload is built from.
      lastDataset = m.dataset;
      snapshotId = JSON.stringify([m.dataset.id, m.dataset.revision, ++datasetEpoch]);
      if (ctx.theme) ctx.theme = { ...ctx.theme, profile: m.dataset.profile };
    }
    const graph = m.comparison ?? m.graphView;
    const key = m.state.activeView;
    if (current && current !== key) ui.cameras[current] = ctx.camera;
    const restore = current !== key && ui.cameras[key];
    current = key;
    const previousScene = ctx.scene;
    ctx.scene = graph.scene;
    // Names stay visible in every view at the opening fit (graph included);
    // updateLabels still limits them by degree/eligibility and skips nodes
    // whose in-box renderer label already draws the name.
    ctx.labelMode = "plain";
    ctx.groupTransition = graph.groupTransition;
    ctx.selectedIds = graph.selectedIds;
    ctx.centerOnIds = m.comparison?.selectedIds ?? [];
    ctx.focusId = graph.focusId;
    if (ctx.mounted) {
      // A live dataset replacement (window -> full) may keep the camera
      // the user moved to, but only under the shared rule: the previous
      // scene had a node, a new node sits inside that camera's viewport,
      // the camera is finite with in-bounds zoom, and the canvas had a
      // size. An empty waiting scene therefore always Fits the real one.
      const rect = container.getBoundingClientRect?.();
      const keepCandidate = datasetChanged ? {
        camera: { ...ctx.camera },
        previousNodeCount: previousScene?.nodes?.length ?? 0,
        canvasHadSize: rect
          ? rect.width > 0 && rect.height > 0
          : (ctx.canvas?.width ?? 0) > 0 && (ctx.canvas?.height ?? 0) > 0,
      } : null;
      ctx.keepCameraCandidate = keepCandidate;
      try {
        ctx.sceneChanged();
      } finally {
        ctx.keepCameraCandidate = null;
      }
      ctx.selectionChanged();
      if (restore) { ctx.camera = restore; ctx.applyCamera(); }
      else if (keepCandidate) {
        const keep = shouldKeepCameraOnDatasetChange({
          ...keepCandidate,
          positions: ctx.payload?.renderGraph?.positions,
          viewportWidth: ctx.canvas?.width,
          viewportHeight: ctx.canvas?.height,
        });
        if (keep) { ctx.camera = { ...keepCandidate.camera }; ctx.applyCamera(); }
        else if (ctx.camera.x === keepCandidate.camera.x
          && ctx.camera.y === keepCandidate.camera.y
          && ctx.camera.zoom === keepCandidate.camera.zoom) {
          // Group-transition paths render without fitting; fit here.
          ctx.fitAndRender();
        }
      }
      updateBadge();
    }
  }
  update(controller.model);
  const cleanup = ctx.mount();
  const mergePlayer = bindMerge(ctx);
  controller.setMergePlayer?.(mergePlayer);
  updateBadge();
  if (ui.cameras[current]) { ctx.camera = ui.cameras[current]; ctx.applyCamera(); }
  const unsubscribe = controller.subscribe(update);
  return () => {
    mergePlayer.cancel();
    controller.setMergePlayer?.(null);
    ui.cameras[current] = ctx.camera;
    unsubscribe();
    cleanup();
    ctx.paintBoxTextOverlay();
    ctx.onBackendChange = undefined;
    client.terminate();
    observer.disconnect();
    media?.removeEventListener("change", mode);
    window.removeEventListener("pointerdown", onSettingsPointerDown);
    window.removeEventListener("keydown", onSettingsKeydown);
    container.replaceChildren();
    ui.canvas = null;
  };
}

export function attachPart(element, kind, view, props) {
  if (kind === "canvas") return mountCanvas(element, view);
  const render = kind === "source" ? props.renderSource : props.renderCitations;
  return render?.(element, view.controller.model);
}
