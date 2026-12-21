<script setup lang="ts">
import { useLiveDiagramLayout } from "./useLiveDiagramLayout.js";
defineOptions({ name: "DiagramSceneFigure" });
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useId, watch } from "vue";
import { getDiagramGlyph } from './diagram-icons/registry.js';
import { createLayoutCache, DEFAULT_FLOW_TOKENS, isArchimateNode, type FlowTokens, type Rect } from "@sentropic/diagram-canvas";
import { useDiagramSceneViewport } from "./useDiagramSceneViewport.js";
import { useArchimatePaint } from "./useArchimatePaint.js";
import {
  INITIAL_FLOW_STATE, visibleOf, effectiveTarget, highlightOf, flowStateOf,
  reduce, describeTarget, announce, flowHitSize, stepChange, stepsOf,
  type FlowState, type FlowAction, type Visible,
} from "@sentropic/diagram-canvas/flowModel";
import {
  collapsedOccurrencesOf, connectorDashArray, connectorDashPaint, connectorMarkerIds, connectorMarkerRef, connectorPath, DEFAULT_EDGE_CORNER_RADIUS, DEFAULT_SCENE_LABELS, extraConnectorMarkers, sceneContentSize, linkLegendBoxStyle, linkLegendSwatchGeometry, resolveSceneAtPaintZoom,
  parseScale, sceneLabelPillStyle, sceneConnectorMask, sceneNodesOnPlane,
  type DiagramSceneSize, type SceneModel, type SceneNodeModel, type SceneLayoutInput, type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import DiagramSceneFallback from "./DiagramSceneFallback.vue";
import DiagramArchimateNode from "./DiagramArchimateNode.vue";
import SceneNode from "./DiagramFlowNode.vue";
import DiagramControlGlyph from "./DiagramControlGlyph.vue";
import type { DiagramSceneFigureProps as SharedSceneFigureProps, DiagramSceneFigureLabels, DiagramSceneCamera } from "@sentropic/diagram-canvas/diagramSceneModel";
export interface DiagramSceneFigureProps extends SharedSceneFigureProps {}
export type { DiagramSceneFigureLabels, DiagramSceneCamera } from "@sentropic/diagram-canvas/diagramSceneModel";

const DEFAULT_LABELS = DEFAULT_SCENE_LABELS;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const props = withDefaults(defineProps<DiagramSceneFigureProps>(), { compact: false });
const emit = defineEmits<{ "update:contentSize": [size: DiagramSceneSize] }>();
const ownedCache = createLayoutCache(), hostId = useId();
const arrowId = 'diagram-arrow-' + hostId;
const markerIds = connectorMarkerIds(arrowId);
const maskId = 'diagram-connector-mask-' + hostId;
const strings = computed(() => ({ ...DEFAULT_LABELS, ...props.labels }));
const flowOptions = computed(() => ({ ...props.flows, countTemplate: strings.value.count }));
const tokens = shallowRef<FlowTokens>(DEFAULT_FLOW_TOKENS);
// §6.1/§9: this host also serves documents that merely carry explicit flows —
// an ERD fed `flows` renders here — so it applies the scale a plan routed at
// (`fit.erdScale`) as the camera's default request and cap floor, like the base
// host. The ref lands the value as soon as the layout commits.
const committedScale = shallowRef<number>();
const { figureEl, controlsEl, frameEl: frame, viewportEl: viewport, measureForCard, measureForNode, measureLines, effectiveMetrics, r7Mode, layoutWidth, architecture, narrowCardsFit: portrait, narrowLayout, portraitScale,
  fit, zoom, readout, placement, viewportStyle, sceneFitInput, resetToFit,
  viewAll, fullscreen, fallbackFullscreen, fullscreenMode,
  setZoom, zoomIn, zoomOut, fitToFrame, setViewAll, toggleViewAll, toggleFullscreen, exitFullscreen, onFigureKeydown, getCamera } = useDiagramSceneViewport(
    props, () => scene.value, camera => props.onCameraChange?.(camera), readFlowTokens,
    undefined, () => ownedCache.clear(), () => {
      const result = layout.value;
      return result.status === "laid-out" && result.fit.narrowCards === true;
    }, committedScale, () => {
      const result = layout.value;
      return result.status === "laid-out" && result.fit.erdPhone === true;
    });
defineExpose({ setZoom, zoomIn, zoomOut, fitToFrame, setViewAll, toggleViewAll, toggleFullscreen, getCamera });
const foldState = shallowRef<readonly SceneOccurrenceRef[]>(props.defaultFolds ?? collapsedOccurrencesOf(props.view));
const collapsedNow = computed(() => props.collapsed ?? foldState.value);
watch(() => [...collapsedNow.value].sort().join('\0'), resetToFit, { flush: 'pre' });
const layoutKeys = computed(() => [
      props.document,
      props.document.revision,
      props.view,
      props.presentation,
      JSON.stringify(props.authoredGeometry ?? null),
      JSON.stringify(props.hints ?? null),
      JSON.stringify(effectiveMetrics.value),
      JSON.stringify(props.rowPack ?? null),
      layoutWidth.value,
      portraitScale.value,
      measureLines.value,
      measureLines.value.version,
      JSON.stringify(flowOptions.value),
      JSON.stringify(tokens.value),
      props.iconBindings,
      props.strictIcons ?? true,
      props.depthParityStart,
      props.registry,
      props.bindings,
      props.resolveGlyph,
      props.legend,
      strings.value.legend,
      strings.value.memberCount?.one,
      strings.value.memberCount?.other,
      props.legendLabels,
      props.palette,
]);

const layoutInput = computed<SceneLayoutInput>(() => ({
    cache: props.layoutCache ?? ownedCache, document: props.document, registry: props.registry, presentation: props.presentation,
    ...(props.iconBindings === undefined ? {} : { iconBindings: props.iconBindings }),
    strictIcons: props.strictIcons ?? true,
    ...(props.depthParityStart === undefined ? {} : { depthParityStart: props.depthParityStart }),
    resolveGlyph: (props.resolveGlyph ?? getDiagramGlyph) as typeof getDiagramGlyph,
    measureLines: measureLines.value, collapsed: collapsedNow.value, flows: flowOptions.value, flowTokens: tokens.value,
    ...(props.view === undefined ? {} : { view: props.view }), ...(props.bindings === undefined ? {} : { bindings: props.bindings }),
    ...(props.authoredGeometry === undefined ? {} : { authoredGeometry: props.authoredGeometry }),
    ...(props.hints === undefined ? {} : { hints: props.hints }),
    ...(props.legend === undefined ? {} : { legend: props.legend }),
    ...(strings.value.legend === undefined ? {} : { legendTitle: strings.value.legend }),
    ...(strings.value.memberCount === undefined ? {} : { memberCount: strings.value.memberCount }),
    ...(props.legendLabels === undefined ? {} : { legendLabels: props.legendLabels }),
    ...(props.palette === undefined ? {} : { palette: props.palette }),
    metrics: effectiveMetrics.value,
    ...(props.rowPack === undefined ? {} : { rowPack: props.rowPack }),
    ...(layoutWidth.value === undefined ? {} : { targetWidth: layoutWidth.value }),
    ...(portraitScale.value === undefined ? {} : { minReadableScale: portraitScale.value }),
}));

const layoutPass = useLiveDiagramLayout(layoutInput, layoutKeys, r7Mode, () => props.foldPresets ?? []);
const layout = computed(() => layoutPass.value.result);
// The committed scale follows every layout commit (and every refusal/fold).
watch(layout, result => {
  committedScale.value = result.status === "laid-out" ? result.fit.erdScale : undefined;
}, { immediate: true });
const isProcessDocument = computed(() => props.document.profileRefs.length === 1 && (props.document.profileRefs[0] === 'process@1' || props.document.profileRefs[0] === 'dataflow@1'));
const scene = computed<SceneModel | undefined>(() => layout.value.status !== "laid-out" ? undefined : resolveSceneAtPaintZoom(layout.value, { document: props.document, presentation: props.presentation, measureLines: measureLines.value, flows: flowOptions.value, metrics: effectiveMetrics.value,
  ...(props.view === undefined ? {} : { view: props.view }),
  ...(props.iconBindings === undefined ? {} : { iconBindings: props.iconBindings }),
  strictIcons: props.strictIcons ?? true,
  ...(props.depthParityStart === undefined ? {} : { depthParityStart: props.depthParityStart }),
  ...(props.legend === undefined ? {} : { legend: props.legend }),
  ...(strings.value.legend === undefined ? {} : { legendTitle: strings.value.legend }),
  ...(strings.value.memberCount === undefined ? {} : { memberCount: strings.value.memberCount }),
  ...(props.legendLabels === undefined ? {} : { legendLabels: props.legendLabels }),
  ...(props.palette === undefined ? {} : { palette: props.palette }),
  resolveGlyph: (props.resolveGlyph ?? getDiagramGlyph) as typeof getDiagramGlyph,
}, { ...sceneFitInput.value }, isProcessDocument.value));
// Paint order (diagram-canvas `scenePaintPlane`): expanded zone frames, the
// connectors, then every box. A zone frame is opaque: painted after the
// connectors it would hide every route that runs inside it.
const paintLayers = computed(() => [
  { plane: "frame" as const, nodes: sceneNodesOnPlane(scene.value?.nodes ?? [], "frame") },
  { plane: "connectors" as const, nodes: [] },
  { plane: "box" as const, nodes: sceneNodesOnPlane(scene.value?.nodes ?? [], "box") },
]);
// The connector layer is masked over the footer text a frame paints itself.
const connectorMask = computed(() => scene.value === undefined ? undefined : sceneConnectorMask(scene.value));
const extraMarkers = computed(() => scene.value === undefined ? [] : extraConnectorMarkers(scene.value.edges.filter(edge => edge.archimate === undefined), markerIds));
const legendEntries = computed(() => scene.value?.linkLegend?.entries.map((entry) => ({
  entry,
  swatch: linkLegendSwatchGeometry(entry, effectiveMetrics.value),
})) ?? []);
onMounted(() => {
  watch(layout, (result) => props.onLayout?.(result), { immediate: true });
  let publishedSize: DiagramSceneSize | undefined;
  watch(layout, (result) => {
    const size = sceneContentSize(result);
    if (publishedSize?.width === size.width && publishedSize?.height === size.height) return;
    publishedSize = size;
    props.onSizeChange?.(size);
    emit("update:contentSize", size);
  }, { immediate: true });
});

const local = shallowRef<FlowState>({ ...INITIAL_FLOW_STATE, selection: props.defaultActiveStep === undefined ? null : { kind: "step", relation: props.defaultActiveStep }, ...(props.defaultScenario === undefined ? {} : { scenario: props.defaultScenario }) });
const state = computed<FlowState>(() => {
  const { scenario: _filter, ...rest } = local.value;
  const filter = props.scenario === undefined ? local.value.scenario : props.scenario ?? undefined;
  return { ...rest, selection: props.activeStep === undefined ? local.value.selection : props.activeStep === null ? null : { kind: "step", relation: props.activeStep }, ...(filter === undefined ? {} : { scenario: filter }) };
});
const selected = computed(() => scene.value === undefined ? null : visibleOf(scene.value, state.value.selection));
const highlight = computed(() => scene.value === undefined ? undefined : highlightOf(scene.value, state.value));
const steps = computed(() => scene.value === undefined ? [] : stepsOf(scene.value));
const live = shallowRef("");
const pendingNavigation = shallowRef<string>();
const badgeCursor = shallowRef<string>(), nodeCursor = shallowRef<string>();
const badgeTab = computed(() => scene.value?.badges.find((b) => b.id === badgeCursor.value)?.id ?? scene.value?.badges.find((b) => same(b.target, selected.value))?.id ?? scene.value?.badges[0]?.id);
const nodeTab = computed(() => scene.value?.nodeTargets.find((n) => n.occurrence === nodeCursor.value)?.occurrence ?? (selected.value?.kind === "box" ? scene.value?.nodeTargets.find((n) => n.occurrence === (selected.value as { occurrence: string }).occurrence)?.occurrence : undefined) ?? scene.value?.nodeTargets[0]?.occurrence);
const stateOf = (id: string) => highlight.value === undefined ? undefined : flowStateOf(highlight.value, id);
const boxTarget = (occurrence: string): Visible => ({ kind: "box", occurrence });
const description = (target: Visible) => scene.value === undefined ? "" : describeTarget(scene.value, target, strings.value);
const descriptionId = (group: string, id: string) => `${hostId}-${group}-${encodeURIComponent(id)}`;
function dispatch(action: FlowAction): void {
  const current = scene.value;
  if (current === undefined || steps.value.length === 0) return;
  const before = effectiveTarget(current, state.value), change = reduce(current, state.value, action);
  let next = change.state;
  if (props.activeStep !== undefined && change.emit.includes("step")) next = { ...next, selection: state.value.selection };
  if (props.scenario !== undefined && change.emit.includes("scenario")) { const { scenario: _filter, ...rest } = next; next = { ...rest, ...(state.value.scenario === undefined ? {} : { scenario: state.value.scenario }) }; }
  local.value = next;
  if (change.emit.includes("step")) props.onStepChange?.(stepChange(current, change.state.selection));
  if (change.emit.includes("scenario")) props.onScenarioChange?.(change.state.scenario ?? null);
  const displayed = effectiveTarget(current, next);
  if (!same(before, displayed)) props.onHighlightChange?.(displayed);
  if (["next", "previous", "first", "last"].includes(action.type) && change.emit.includes("step")) {
    if (props.activeStep === undefined) live.value = announce(current, next, strings.value);
    else pendingNavigation.value = change.state.selection?.kind === "step" ? change.state.selection.relation : undefined;
  } else if (change.emit.includes("step")) pendingNavigation.value = undefined;
}
watch([state, pendingNavigation], () => {
  if (scene.value !== undefined && pendingNavigation.value !== undefined && state.value.selection?.kind === "step" && state.value.selection.relation === pendingNavigation.value) {
    live.value = announce(scene.value, state.value, strings.value); pendingNavigation.value = undefined;
  }
});
function targetAt(element: EventTarget | null): Visible | null {
  if (!(element instanceof Element) || scene.value === undefined) return null;
  const target = element.closest<HTMLElement>("[data-flow-badge],[data-flow-node],[data-flow-hit],[data-scene-occurrence]");
  if (target === null) return null;
  if (target.dataset["flowBadge"] !== undefined) return scene.value.badges.find((b) => b.id === target.dataset["flowBadge"])?.target ?? null;
  const edge = scene.value.edges.find((e) => e.occurrence === target.dataset["flowHit"]);
  if (edge !== undefined) return edge.bundle === undefined ? { kind: "edge", occurrence: edge.occurrence } : { kind: "bundle", id: edge.bundle.id };
  const node = target.dataset["flowNode"] ?? target.dataset["sceneOccurrence"];
  return node !== undefined && scene.value.nodeTargets.some((n) => n.occurrence === node) ? boxTarget(node) : null;
}
let suppressClick = false;
function click(event: MouseEvent): void {
  if (suppressClick) { suppressClick = false; return; }
  const element = event.target as Element;
  if (element.closest("button[aria-expanded],input,select,textarea,a,[contenteditable=true]")) return;
  const target = targetAt(element);
  if (target !== null) { if (element.closest("[data-flow-badge],[data-flow-node],[data-flow-hit]")) dispatch({ type: "activate", target }); }
  else if (!element.closest("button")) dispatch({ type: "escape" });
}
function focusFoldToggle(occurrence: string): void {
  const zone = [...(viewport.value?.querySelectorAll<HTMLElement>("[data-scene-occurrence]") ?? [])]
    .find((element) => element.dataset["sceneOccurrence"] === occurrence);
  zone?.querySelector<HTMLElement>("button[aria-expanded]")?.focus({ preventScroll: true });
}
function toggle(node: SceneNodeModel): void {
  const occurrence = node.foldOccurrence ?? node.occurrence;
  const wasCollapsed = collapsedNow.value.includes(occurrence);
  const next = wasCollapsed ? collapsedNow.value.filter((id) => id !== occurrence) : [...collapsedNow.value, occurrence];
  if (props.collapsed === undefined) foldState.value = next;
  props.onFoldChange?.(next, { occurrence, collapsed: !wasCollapsed });
  void nextTick(() => focusFoldToggle(node.occurrence));
}
function captureClick(event: MouseEvent): void {
  if (steps.value.length === 0) return;
  if (event.detail === 0) suppressClick = false;
  if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopPropagation(); return; }
  const element = (event.target as Element).closest("button[aria-expanded]")?.closest<HTMLElement>("[data-scene-occurrence]");
  const node = scene.value?.nodes.find((n) => n.occurrence === element?.dataset["sceneOccurrence"]);
  if (node !== undefined) { event.stopPropagation(); toggle(node); }
}
function rove(event: KeyboardEvent): boolean {
  const element = event.target as HTMLElement;
  const group = element.hasAttribute("data-flow-badge") ? "[data-flow-badge]" : element.hasAttribute("data-flow-node") ? "[data-flow-node]" : undefined;
  if (group === undefined || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return false;
  const candidates = [...(viewport.value?.querySelectorAll<HTMLElement>(group) ?? [])], current = candidates.indexOf(element);
  const index = event.key === "Home" ? 0 : event.key === "End" ? candidates.length - 1 : Math.max(0, Math.min(candidates.length - 1, current + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1)));
  const next = candidates[index];
  if (next !== undefined) { if (group === "[data-flow-badge]") badgeCursor.value = next.dataset["flowBadge"]; else nodeCursor.value = next.dataset["flowNode"]; next.focus(); }
  event.preventDefault(); return true;
}
function keydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement;
  if (target !== event.currentTarget && target.closest("input,textarea,select,[contenteditable]")) return;
  if (!event.shiftKey && event.key === "Escape" && fallbackFullscreen.value) { exitFullscreen(); event.preventDefault(); return; }
  if (!event.shiftKey && rove(event)) return;
  if (!event.shiftKey && steps.value.length > 0 && ["]", "[", "Escape"].includes(event.key)) {
    if (event.key === "Escape" && state.value.selection === null && viewAll.value && !fullscreen.value) { setViewAll(false); event.preventDefault(); return; }
    dispatch({ type: event.key === "]" ? "next" : event.key === "[" ? "previous" : "escape" }); event.preventDefault(); return;
  }
  if (event.key === "+" || event.key === "=") zoomIn(); else if (event.key === "-" || event.key === "_") zoomOut(); else if (event.key === "0") fitToFrame(); else return;
  event.preventDefault();
}
let removedSelection: string | undefined;
watch(scene, (current, previous) => {
  if (current === undefined || previous === undefined) return;
  const focused = viewport.value?.ownerDocument.activeElement as HTMLElement | null;
  const foldOccurrence = focused?.matches("button[aria-expanded]") && viewport.value?.contains(focused)
    ? focused.closest<HTMLElement>("[data-scene-occurrence]")?.dataset["sceneOccurrence"]
    : undefined;
  if (foldOccurrence !== undefined && focused != null) {
    void nextTick(() => {
      if (!focused.isConnected && focused.ownerDocument.activeElement === focused.ownerDocument.body) {
        focusFoldToggle(foldOccurrence);
      }
    });
  }
  const group = focused?.hasAttribute("data-flow-badge") ? "[data-flow-badge]" : focused?.hasAttribute("data-flow-node") ? "[data-flow-node]" : undefined;
  if (group !== undefined) void nextTick(() => { if (focused != null && !focused.isConnected) (viewport.value?.querySelector<HTMLElement>(`${group}[tabindex="0"]`) ?? viewport.value)?.focus({ preventScroll: true }); });
  const before = state.value, repaired = reduce(current, before, { type: "repair" });
  local.value = { ...repaired.state, selection: props.activeStep === undefined ? repaired.state.selection : before.selection };
  if (before.selection?.kind === "step" && repaired.state.selection === null && removedSelection !== before.selection.relation) { removedSelection = before.selection.relation; props.onStepChange?.(null); }
  else if (repaired.state.selection !== null) removedSelection = undefined;
}, { flush: "pre" });
function scrollSelection(): void {
  const current = scene.value, element = viewport.value;
  if (current === undefined || element === undefined) return;
  const target = visibleOf(current, state.value.selection);
  const occurrence = target?.kind === "bundle" ? current.edges.find((e) => e.bundle?.id === target.id)?.occurrence : target?.occurrence;
  const points = current.edges.find((e) => e.occurrence === occurrence)?.points;
  const routeBox = points === undefined || points.length === 0 ? undefined : { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)), width: Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x)), height: Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y)) };
  const box = current.badges.find((b) => b.occurrence === occurrence)?.box ?? current.nodes.find((n) => n.occurrence === occurrence)?.rect ?? routeBox;
  if (box === undefined) return;
  const left = box.x * zoom.value + placement.value.translateX, top = box.y * zoom.value + placement.value.translateY;
  if (left < element.scrollLeft) element.scrollLeft = left; else if (left + box.width * zoom.value > element.scrollLeft + element.clientWidth) element.scrollLeft = left + box.width * zoom.value - element.clientWidth;
  if (top < element.scrollTop) element.scrollTop = top; else if (top + box.height * zoom.value > element.scrollTop + element.clientHeight) element.scrollTop = top + box.height * zoom.value - element.clientHeight;
}
watch(() => JSON.stringify([state.value.selection, selected.value]), () => { badgeCursor.value = undefined; nodeCursor.value = undefined; void nextTick(scrollSelection); });

function readFlowTokens(token: (name: string) => string | undefined): void {
  const next = { ...DEFAULT_FLOW_TOKENS };
  for (const key of Object.keys(next) as (keyof FlowTokens)[]) {
    const value = token(`--st-component-diagramScene-${key}`);
    if (key === 'flowArrowPath') { if (value) next.flowArrowPath = value; }
    else { const parsed = parseScale(value); if (parsed !== undefined) (next as unknown as Record<string, number>)[key] = parsed; }
  }
  if (!same(next, tokens.value)) tokens.value = next;
}
const touches = new Map<number, { x: number; y: number }>();
let touchOrigin: { x: number; y: number } | undefined, pinch: { distance: number; zoom: number } | undefined;
const distance = () => { const [a, b] = [...touches.values()]; return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y); };
function pointerDown(event: PointerEvent): void { suppressClick = false; if (event.pointerType !== "touch") return; touchOrigin = { x: event.clientX, y: event.clientY }; touches.set(event.pointerId, touchOrigin); pinch = touches.size === 2 ? { distance: distance(), zoom: zoom.value } : undefined; }
function pointerMove(event: PointerEvent): void { if (!touches.has(event.pointerId)) return; if (touchOrigin !== undefined && (event.clientX !== touchOrigin.x || event.clientY !== touchOrigin.y)) suppressClick = true; touches.set(event.pointerId, { x: event.clientX, y: event.clientY }); if (pinch !== undefined && pinch.distance > 0) { event.preventDefault(); setZoom(pinch.zoom * distance() / pinch.distance); } }
const pointerEnd = (event: PointerEvent) => { touches.delete(event.pointerId); pinch = undefined; };
onBeforeUnmount(() => { touches.clear(); ownedCache.dispose(); });

const edgeCornerRadius = computed(() => effectiveMetrics.value.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS);
const { hasArchimateEdges, shafts: archimateShafts, heads: archimateHeads } = useArchimatePaint(scene, edgeCornerRadius);
// The shared ArchiMate head layer merges into the existing marker v-for
// below: a standalone `v-if` would leave a Vue comment placeholder in the
// desktop DOM of every non-ArchiMate scene, breaking byte identity with
// pre-ArchiMate output (see DiagramSceneFigure.nonArchimateDom.test.ts).
const connectorMarkerLayers = computed(() => [
  ...(hasArchimateEdges.value ? [{ key: "archimate-heads", heads: true, html: archimateHeads.value }] : []),
  ...(scene.value?.edges ?? []).flatMap((edge) => edge.markers !== undefined && edge.archimate === undefined
    ? [{ key: edge.occurrence, heads: false, html: edge.markers }] : []),
]);
const pathOf = (items: readonly { readonly x: number; readonly y: number }[], endTrim = 0) => connectorPath(items, edgeCornerRadius.value, endTrim);
const pointsOf = (items: readonly { readonly x: number; readonly y: number }[]) => items.map((point) => `${point.x},${point.y}`).join(" ");
const boxStyle = (rect: Rect) => `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px`;
const labelStyle = (label: SceneModel["labels"][number]) => boxStyle(label.box) + sceneLabelPillStyle(label, architecture.value);

function selectNode(node: SceneNodeModel): void {
  if (suppressClick) { suppressClick = false; return; }
  dispatch({ type: "activate", target: boxTarget(node.occurrence) });
  props.onSelect?.({ entityId: node.entity });
}
function changeScenario(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  dispatch(value === "all" ? { type: "scenario" } : { type: "scenario", id: value.slice("scenario:".length) });
}
const scenarioId = useId();
</script>

<template>
  <figure ref="figureEl" :class="['st-diagramSceneFigure', props.compact ? 'st-diagramSceneFigure--compact' : undefined, props.fitToWindow ? 'st-diagramSceneFigure--fitToWindow' : undefined, fullscreen ? 'st-diagramSceneFigure--fullscreen' : undefined, fallbackFullscreen ? 'st-diagramSceneFigure--fullscreenFallback' : undefined]" :aria-label="props.label ?? props.title" :data-zoom="zoom" :data-zoom-readout="readout" :data-layout-target="narrowLayout ? 'narrow' : undefined" :data-fit-to-window="props.fitToWindow ? 'true' : undefined" :data-view-all="viewAll ? 'true' : undefined" :data-fullscreen="fullscreenMode" :data-scene-refused="layout.status === 'refused' ? layout.refusals[0]?.code : undefined" @keydown="onFigureKeydown">
    <figcaption v-if="props.title !== undefined" class="st-diagramSceneFigure-title">{{ props.title }}</figcaption>
    <div ref="controlsEl" class="st-diagramSceneFigure-controls" role="group" :aria-label="strings.controls">
      <button type="button" class="st-iconButton st-iconButton--sm st-iconButton--secondary" :aria-label="strings.zoomOut" :disabled="zoom <= fit.minZoom" @click="zoomOut"><DiagramControlGlyph size="var(--st-component-button-anatomy-density-sm-fontSize)" /></button>
      <output class="st-diagramSceneFigure-readout" aria-live="polite" :aria-label="strings.zoomLevel(readout)">{{ readout }} %</output>
      <button type="button" class="st-iconButton st-iconButton--sm st-iconButton--secondary" :aria-label="strings.zoomIn" :disabled="zoom >= fit.maxZoom" @click="zoomIn"><DiagramControlGlyph plus size="var(--st-component-button-anatomy-density-sm-fontSize)" /></button>
      <button type="button" class="st-button st-button--secondary st-button--sm" @click="fitToFrame">{{ strings.fit }}</button>
      <button type="button" class="st-button st-button--secondary st-button--sm st-diagramSceneFigure-viewAll" :aria-pressed="viewAll" @click="toggleViewAll"><DiagramControlGlyph kind="view-all" size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" /><span>{{ strings.viewAll }}</span></button>
      <button type="button" class="st-iconButton st-iconButton--sm st-iconButton--secondary st-diagramSceneFigure-fullscreen" :aria-label="strings.fullscreen" :aria-pressed="fullscreen" @click="toggleFullscreen"><DiagramControlGlyph :kind="fullscreen ? 'exit-fullscreen' : 'fullscreen'" size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" /></button>
    </div>
    <div v-if="steps.length > 0" class="st-diagramSceneFigure-flowNavigator" role="group" :aria-label="strings.navigator">
      <button type="button" class="st-button st-button--secondary st-button--sm" @click="dispatch({ type: 'previous' })">{{ strings.previous }}</button>
      <output :aria-label="strings.step">{{ scene === undefined ? '' : announce(scene, state, strings) }}</output>
      <button type="button" class="st-button st-button--secondary st-button--sm" @click="dispatch({ type: 'next' })">{{ strings.next }}</button>
      <div v-if="scene !== undefined && scene.flows.scenarios.length >= 2" class="st-field">
        <label class="st-field__control" :for="scenarioId"><span class="st-field__label">{{ strings.scenario }}</span>
          <select :id="scenarioId" class="st-select st-select--md" :value="state.scenario === undefined ? 'all' : `scenario:${state.scenario}`" @change="changeScenario">
            <option value="all">{{ strings.allScenarios }}</option>
            <option v-for="entry in scene.flows.scenarios" :key="entry.id" :value="`scenario:${entry.id}`">{{ entry.label || strings.scenario }}</option>
          </select>
        </label>
      </div>
      <output class="st-diagramSceneFigure-flowDescription" aria-live="polite">{{ live }}</output>
    </div>
    <div ref="frame" class="st-diagramSceneFigure-frame">
      <p v-if="layout.status === 'refused'" class="st-diagramSceneFigure-refused" role="alert">Diagram unavailable ({{ layout.refusals[0]?.code ?? 'refused' }})</p>
      <div ref="viewport" class="st-diagramSceneFigure-viewport" role="group" tabindex="0" :aria-label="strings.viewport" :aria-keyshortcuts="steps.length > 0 ? '+ - 0 [ ] Escape' : '+ - 0'" :aria-busy="layoutPass.pending" :data-pans="placement.overflowX || placement.overflowY ? 'true' : 'false'"
        :style="viewportStyle + (steps.length > 0 ? `;--st-diagramSceneFigure-flowHit:${flowHitSize(zoom, tokens)}px` : '')"
        @keydown="keydown" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerEnd" @pointercancel="pointerEnd"
        @pointerover="dispatch({ type: 'hover', target: targetAt($event.target) })" @pointerout="dispatch({ type: 'hover', target: targetAt($event.relatedTarget) })"
        @focusin="dispatch({ type: 'focus', target: targetAt($event.target) })" @focusout="dispatch({ type: 'focus', target: targetAt($event.relatedTarget) })" @click="click" @click.capture="captureClick">
        <div class="st-diagramSceneFigure-extent" :style="`width:${placement.contentWidth}px;height:${placement.contentHeight}px`">
          <div class="st-diagramSceneFigure-world" :style="`transform:translate(${placement.translateX}px,${placement.translateY}px) scale(${zoom})`" :data-flow-active="highlight !== undefined && (highlight.primary.size > 0 || highlight.dimmed.size > 0) ? 'true' : undefined">
            <template v-if="scene !== undefined">
              <template v-for="layer in paintLayers" :key="layer.plane">
              <svg v-if="layer.plane === 'connectors'" class="st-diagramSceneFigure-edges" :data-process-connectors="scene.processConnectors ? '' : undefined" aria-hidden="true">
                <defs><marker :id="arrowId" viewBox="0 0 10 10" refX="9" refY="5" :markerUnits="scene.r7Connectors ? 'userSpaceOnUse' : undefined" :markerWidth="scene.r7Connectors ? '10.5' : '7'" :markerHeight="scene.r7Connectors ? '10.5' : '7'" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" :fill="scene.r7Connectors && !scene.processConnectors ? 'var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))' : 'var(--st-component-diagramScene-edgeStroke, #64748b)'" /></marker><marker v-for="marker in extraMarkers" :key="marker.id" :id="marker.id" :data-arrowhead-kind="marker.kind" :data-arrowhead-emphasis="marker.emphasis" :viewBox="marker.viewBox" :refX="marker.refX" :refY="marker.refY" :markerUnits="marker.markerUnits" :markerWidth="marker.markerWidth" :markerHeight="marker.markerHeight" :orient="marker.orient"><path :d="marker.path" :fill="marker.fill" :stroke="marker.stroke" :stroke-width="marker.strokeWidth" /></marker><mask v-if="connectorMask !== undefined" :id="maskId" maskUnits="userSpaceOnUse" :x="connectorMask.region.x" :y="connectorMask.region.y" :width="connectorMask.region.width" :height="connectorMask.region.height"><rect :x="connectorMask.region.x" :y="connectorMask.region.y" :width="connectorMask.region.width" :height="connectorMask.region.height" fill="#fff" /><rect v-for="(cutout, index) in connectorMask.cutouts" :key="index" :data-scene-cutout="index" :x="cutout.x" :y="cutout.y" :width="cutout.width" :height="cutout.height" fill="#000" /></mask></defs>
                <g data-scene-connectors="" :mask="connectorMask === undefined ? undefined : `url(#${maskId})`">
                <template v-for="edge in scene.edges" :key="edge.occurrence">
                  <g v-if="edge.archimate !== undefined" :data-archimate-live-edge="edge.occurrence" v-html="archimateShafts.get(edge.occurrence) ?? ''" />
                  <template v-else-if="edge.r7">
                    <path :marker-end="edge.head === undefined ? connectorMarkerRef(edge, markerIds) : undefined" :stroke-dasharray="connectorDashArray(edge.strokeStyle)" :style="connectorDashPaint(edge.strokeStyle)" class="st-diagramSceneFigure-edge" :data-scene-edge="edge.occurrence" data-connector-mode="r7" :data-edge-stroke="edge.strokeStyle" :data-edge-arrowhead="edge.arrowhead" :data-edge-emphasis="edge.emphasis" :data-edge-tip="edge.head === undefined ? undefined : `${edge.head.tip.x},${edge.head.tip.y}`" :data-edge-pullback="edge.head === undefined ? undefined : edge.head.pullbackWorld" :data-flow-step="edge.flow?.relation" :data-flow-bundle="edge.bundle?.id" :data-flow-state="stateOf(edge.occurrence)" :d="pathOf(edge.points, edge.head?.pullbackWorld ?? 0)" />
                    <path v-if="edge.head !== undefined" class="st-diagramSceneFigure-edgeHead" data-connector-part="head" :data-head-for="edge.occurrence" :data-edge-emphasis="edge.emphasis" :d="edge.head.path" :fill="edge.emphasis === 'emphasis' ? 'var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive, #001f33))' : scene.processConnectors ? 'var(--st-component-diagramScene-edgeStroke, #64748b)' : 'var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))'" />
                  </template>
                  <polyline v-else :marker-end="edge.markers === undefined && !edge.directed ? `url(#${arrowId})` : undefined" class="st-diagramSceneFigure-edge" :data-scene-edge="edge.occurrence" :data-flow-step="edge.flow?.relation" :data-flow-bundle="edge.bundle?.id" :data-flow-state="stateOf(edge.occurrence)" :points="pointsOf(edge.points)" />
                  <template v-if="edge.directed">
                    <polyline class="st-diagramSceneFigure-flowHit" :data-flow-hit="edge.occurrence" :points="pointsOf(edge.points)" />
                    <path v-for="(arrow, index) in edge.arrows" :key="index" class="st-diagramSceneFigure-flowArrow" :data-flow-arrow="edge.occurrence" :data-flow-state="stateOf(edge.occurrence)" :d="tokens.flowArrowPath" :transform="`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) translate(${-tokens.flowArrowLength} ${-tokens.flowArrowWidth / 2})`" />
                  </template>
                </template>
                <g v-for="layer in connectorMarkerLayers" :key="layer.key" :data-archimate-live-heads="layer.heads ? '' : undefined" v-html="layer.html" />
                <template v-for="label in scene.labels.filter(label => label.leader)" :key="label.occurrence">
                  <path v-if="scene.r7Connectors && !label.erd" class="st-diagramSceneFigure-edge" data-connector-mode="r7" :data-scene-leader="portrait ? label.occurrence : undefined" :d="pathOf(label.leader!)" />
                  <polyline v-else class="st-diagramSceneFigure-edge" :data-scene-leader="portrait ? label.occurrence : undefined" :points="pointsOf(label.leader!)" />
                </template>
                </g>
              </svg>
              <template v-else>
              <div v-for="node in layer.nodes" :key="node.occurrence" class="st-diagramSceneFigure-node" :data-scene-occurrence="node.occurrence" :data-scene-kind="node.kind" :data-authored-legend="scene.r7Connectors && node.presentation?.form === 'legend' ? '' : undefined" :data-flow-state="stateOf(node.occurrence)" :style="boxStyle(node.rect)">
                <DiagramArchimateNode v-if="isArchimateNode(props.document, node)" :document="props.document" :node="node" :measure="measureForCard(node.collapsed)" :expand="strings.expand" :collapse="strings.collapse" :select="() => selectNode(node)" :toggle="() => toggle(node)" />
                <SceneNode v-else :fixed="!!authoredGeometry" :node="node" :measure="measureForNode(node)" :complete-text="(portrait && !architecture && !authoredGeometry) || undefined" :container-padding="effectiveMetrics.containerPadding" :hide-toggle="scene.r7Connectors && node.presentation?.form === 'legend'" :link-widths="effectiveMetrics" :expand="strings.expand" :collapse="strings.collapse" :resolve-glyph="props.resolveGlyph ?? getDiagramGlyph" :select="() => selectNode(node)" :toggle="() => toggle(node)" />
              </div>
              </template>
              </template>
              <template v-for="badge in scene.badges" :key="badge.id">
                <button type="button" class="st-diagramSceneFigure-flowBadge" :data-flow-badge="badge.id" :data-flow-state="stateOf(badge.occurrence)" :aria-pressed="same(selected, badge.target)" :aria-describedby="descriptionId('badge', badge.id)" :tabindex="badgeTab === badge.id ? 0 : -1" :style="boxStyle(badge.box)">{{ badge.text }}</button>
                <span class="st-diagramSceneFigure-flowDescription" :id="descriptionId('badge', badge.id)">{{ description(badge.target) }}</span>
              </template>
              <template v-for="target in scene.nodeTargets" :key="target.occurrence">
                <button type="button" class="st-diagramSceneFigure-flowNode" :data-flow-node="target.occurrence" :data-flow-state="stateOf(target.occurrence)" :aria-label="description(boxTarget(target.occurrence))" :aria-pressed="selected?.kind === 'box' && selected.occurrence === target.occurrence" :aria-describedby="descriptionId('node', target.occurrence)" :tabindex="nodeTab === target.occurrence ? 0 : -1" :style="`left:${target.anchor.x}px;top:${target.anchor.y}px`">{{ strings.node }}</button>
                <span class="st-diagramSceneFigure-flowDescription" :id="descriptionId('node', target.occurrence)">{{ description(boxTarget(target.occurrence)) }}</span>
              </template>
              <div v-for="label in scene.labels" :key="label.occurrence" class="st-diagramSceneFigure-edgeLabel" :data-scene-label="label.occurrence" :data-on-route="label.onRoute ? '' : undefined" :data-connector-mode="scene.r7Connectors && !label.erd ? 'r7' : undefined" :title="label.title" :data-erd-label="label.erd || undefined" :data-erd-pill="label.erdPill ? '' : undefined" :style="labelStyle(label)">
                <template v-if="label.bundle !== undefined">
                  <strong class="st-diagramSceneFigure-bundleHeader">{{ label.bundle.header }}</strong>{{ ' ' }}<div v-for="(group, index) in label.bundle.groups" :key="index" class="st-diagramSceneFigure-bundleRelation" :data-bundle-relation="index">
                    <span aria-hidden="true">•</span><div><span v-for="(line, i) in group.lines" :key="i">{{ line }}</span></div>
                  </div>
                </template>
                <template v-else><template v-for="(line, index) in label.lines" :key="index">{{ label.spaceBefore?.[index] ? ' ' : '' }}<span>{{ line }}</span></template></template>
              </div>
              <aside v-if="scene.linkLegend !== undefined" class="st-diagramSceneFigure-legend" :aria-label="scene.linkLegend.title" data-scene-legend="" :data-legend-anchor="scene.linkLegend.anchor" :style="linkLegendBoxStyle(scene.linkLegend)">
                <details open>
                  <summary class="st-diagramSceneFigure-legendTitle" :aria-label="scene.linkLegend.title">
                    <span>{{ scene.linkLegend.title }}</span>
                    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <path d="M2 5h4m3 0h11M2 11h4m3 0h11M2 17h4m3 0h11" />
                    </svg>
                  </summary>
                  <ul class="st-diagramSceneFigure-legendList">
                    <li v-for="{ entry, swatch } in legendEntries" :key="entry.key" class="st-diagramSceneFigure-legendItem" :data-legend-style="entry.key" :data-edge-stroke="entry.strokeStyle" :data-edge-arrowhead="entry.arrowhead" :data-edge-emphasis="entry.emphasis">
                      <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="swatch.viewBox" aria-hidden="true">
                        <path :data-legend-swatch="entry.key" :d="swatch.linePath" fill="none" :stroke="swatch.stroke" :stroke-width="swatch.strokeWidth" :stroke-dasharray="swatch.dashArray" :style="connectorDashPaint(entry.strokeStyle)" />
                        <path v-if="swatch.arrowPath !== undefined" :d="swatch.arrowPath" :fill="swatch.arrowFill" :stroke="swatch.arrowStroke" :stroke-width="swatch.arrowStrokeWidth" />
                      </svg>
                      <span class="st-diagramSceneFigure-legendLabel">{{ entry.label }}</span>
                    </li>
                    <li v-for="mark in scene.linkLegend.entityMarks ?? []" :key="mark.kind" class="st-diagramSceneFigure-legendItem" :data-legend-mark="mark.kind">
                      <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="`0 0 ${scene.linkLegend.swatchWidth} ${scene.linkLegend.swatchHeight}`" aria-hidden="true">
                        <rect v-if="mark.kind === 'proposed'" x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" stroke-dasharray="4 3" />
                        <template v-else>
                          <rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" />
                          <path d="M19 9h6m-3-3v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                        </template>
                      </svg>
                      <span class="st-diagramSceneFigure-legendLabel">{{ mark.label }}</span>
                    </li>
                  </ul>
                </details>
              </aside>
            </template>
          </div>
        </div>
      </div>
    </div>
    <DiagramSceneFallback :scene="scene" :document="props.document" :contains-label="strings.contains" />
  </figure>
</template>
