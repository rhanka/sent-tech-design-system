import { useImperativeHandle, useMemo, useRef } from "preact/hooks";
import { Maximize2, Minimize2, Minus, Phone, Plus, Scan, Smartphone } from "lucide-preact";
import {
  archimateEdgeFragments,
  archimateHeadLayer,
  archimateNodeFragment,
  connectorPath,
  isArchimateNode,
  LINK_STROKE,
  type Rect,
} from "@sentropic/diagram-canvas";
import { archimateFoldSide, projectCardProps, projectZoneProps } from "@sentropic/diagram-canvas/diagramCardModel";
import { renderProcessCardSvg } from "@sentropic/diagram-canvas/diagram-render";
import {
  connectorDashArray,
  connectorDashPaint,
  connectorMarkerIds,
  connectorMarkerRef,
  extraConnectorMarkers,
  linkLegendBoxStyle,
  linkLegendSwatchGeometry,
  processLegendBoxStyle,
  sceneBridges,
  sceneConnectorMask,
  sceneLabelPillStyle,
  sceneNodesOnPlane,
  sceneTextRows,
  resolveSceneLabels,
  sceneUsesFlowConnectors,
  type DiagramSceneCamera,
  type DiagramSceneFigureLabels,
  type DiagramSceneFigureProps as SceneFigureContract,
  type SceneLabelModel,
  type SceneModel,
  type ProcessRoleLegend,
  type SceneNodeModel,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import { Button } from "./Button.js";
import { classNames } from "./classNames.js";
import { DiagramCard } from "./DiagramCard.js";
import { DiagramZone } from "./DiagramZone.js";
import { css, defined } from "./diagram/css.js";
import { DiagramFoldToggle } from "./diagram/DiagramFoldToggle.js";
import { useDiagramScene, type DiagramSceneState } from "./diagram/useDiagramScene.js";
import { IconButton } from "./IconButton.js";
import { forwardRef, type ComponentChildren, type ForwardedRef, type TargetedKeyboardEvent, type TargetedPointerEvent } from "./runtime.js";
import { useValue, writeSignalValue, type MaybeSignal } from "./signals.js";

export type { DiagramSceneCamera, DiagramSceneFigureLabels };

/** Props that also accept a signal. */
type SignalProps = "document" | "view" | "presentation" | "collapsed" | "title" | "label" | "portrait";
/** Numbered-flow navigation is not part of this port; `contentSize` is a Svelte binding (use `onSizeChange`). */
type UnsupportedProps =
  | "flows" | "scenario" | "defaultScenario" | "activeStep" | "defaultActiveStep"
  | "onStepChange" | "onScenarioChange" | "onHighlightChange" | "contentSize";

/** The figure contract once its signals are read. */
export interface ResolvedSceneFigureProps extends Omit<SceneFigureContract, UnsupportedProps> {
  /** Paint each relation label on its route instead of beside it. */
  onRouteLabels?: boolean;
  /** The reader toggled the portrait mode: the new value, as Svelte writes its bindable `portrait`. */
  onPortraitChange?: (portrait: boolean) => void;
}

export interface DiagramSceneFigureProps extends Omit<ResolvedSceneFigureProps, SignalProps> {
  document: MaybeSignal<ResolvedSceneFigureProps["document"]>;
  presentation: MaybeSignal<ResolvedSceneFigureProps["presentation"]>;
  view?: MaybeSignal<ResolvedSceneFigureProps["view"]>;
  /** Controlled fold state: collapsed occurrence ids. */
  collapsed?: MaybeSignal<ResolvedSceneFigureProps["collapsed"]>;
  title?: MaybeSignal<string | undefined>;
  /** Accessible name of the figure. Defaults to `title`. */
  label?: MaybeSignal<string | undefined>;
  portrait?: MaybeSignal<boolean | undefined>;
}

/** Imperative camera, through `ref`. */
export interface DiagramSceneFigureHandle {
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitToFrame: () => void;
  setViewAll: (enabled: boolean) => void;
  toggleViewAll: () => void;
  toggleFullscreen: () => void;
  getCamera: () => DiagramSceneCamera;
}

const PROFILES = ["generic@2", "archimate@2", "process@1"];

/** Why this port does not draw a document, or `undefined` when it does. */
function refusalOf({ profileRefs, relations }: ResolvedSceneFigureProps["document"]): string | undefined {
  if (profileRefs.length === 0 || profileRefs.some((profile) => !PROFILES.includes(profile))) return "unsupported-profile";
  return Object.values(relations).some((relation) => relation.type === "flow-step") ? "relation-type-unsupported" : undefined;
}

/**
 * `DiagramSceneFigure` — an interactive diagram: engine layout, cards and
 * zones that fold in place, zoom, pan, full screen. Port of the Svelte
 * `DiagramSceneFigure` for `generic@2`, `archimate@2` and `process@1` documents, with
 * class names, attributes and geometry, all taken from
 * `@sentropic/diagram-canvas`. Any other profile is refused with a visible
 * message.
 *
 * Only containers fold; a leaf card never carries a toggle. Folds are internal
 * unless `collapsed` is given, in which case `onFoldChange` reports the intent
 * and the host updates the prop. Toggling portrait reports through
 * `onPortraitChange` and writes a host `portrait` signal back, like Svelte's
 * bindable `portrait`.
 */
export const DiagramSceneFigure = forwardRef<DiagramSceneFigureHandle, DiagramSceneFigureProps>(function DiagramSceneFigure(props, ref) {
  const rawPortrait = props.portrait;
  const onPortraitChange = (next: boolean) => {
    // Svelte's bindable `portrait` writes the host variable on toggle; a
    // writable signal is its Preact twin (`writeSignalValue` leaves a
    // read-only computed signal untouched rather than throwing). The
    // callback tells every host, so a computed-backed one stays in sync.
    writeSignalValue(rawPortrait, next);
    props.onPortraitChange?.(next);
  };
  const resolved = defined({
    ...props,
    document: useValue(props.document),
    view: useValue(props.view),
    presentation: useValue(props.presentation),
    collapsed: useValue(props.collapsed),
    title: useValue(props.title),
    label: useValue(props.label),
    portrait: useValue(props.portrait),
    onPortraitChange,
  }) as ResolvedSceneFigureProps;
  const refusal = refusalOf(resolved.document);
  if (refusal === undefined) return <SceneFigure figure={resolved} handle={ref} />;
  const { title, label } = resolved;
  return (
    <figure className="st-diagramSceneFigure" aria-label={label ?? title} data-scene-refused={refusal}>
      {title === undefined ? null : <figcaption className="st-diagramSceneFigure-title">{title}</figcaption>}
      <div className="st-diagramSceneFigure-frame"><Refusal message={resolveSceneLabels(undefined, resolved.labels).unavailable(refusal)} /></div>
    </figure>
  );
});

function Refusal({ message }: { message: string }) {
  return <p className="st-diagramSceneFigure-refused" role="alert">{message}</p>;
}

const GLYPH_SIZE = "var(--st-component-button-anatomy-density-sm-fontSize)";
const CONTROL_GLYPH_SIZE = `var(--st-component-diagramScene-controlIconSize, ${GLYPH_SIZE})`;

function SceneFigure({ figure, handle }: { figure: ResolvedSceneFigureProps; handle: ForwardedRef<DiagramSceneFigureHandle> }) {
  const state = useDiagramScene(figure);
  const { strings, scene, layout, pending, placement, zoom, readout, fit, animating, eased } = state;
  const PortraitGlyph = sceneUsesFlowConnectors(figure.document.profileRefs) ? Phone : Smartphone;
  const { setZoom, zoomIn, zoomOut, fitToFrame, setViewAll, toggleViewAll, toggleFullscreen, getCamera } = state;
  useImperativeHandle(handle, () => ({ setZoom, zoomIn, zoomOut, fitToFrame, setViewAll, toggleViewAll, toggleFullscreen, getCamera }));

  function onFigureKeyDown(event: TargetedKeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (state.fallbackFullscreen) state.exitFullscreen();
    else if (state.viewAll && !state.fullscreen) setViewAll(false);
    else return;
    event.preventDefault();
  }

  function onViewportKeyDown(event: TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target !== event.currentTarget && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
    if (event.key === "+" || event.key === "=") zoomIn();
    else if (event.key === "-" || event.key === "_") zoomOut();
    else if (event.key === "0") fitToFrame();
    else return;
    event.preventDefault();
  }

  // One finger scrolls the viewport, two fingers zoom it.
  const touches = useRef(new Map<number, { x: number; y: number }>()).current;
  const pinch = useRef<{ distance: number; zoom: number } | undefined>(undefined);
  function touchDistance() {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  function onPointerDown(event: TargetedPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch.current = touches.size === 2 ? { distance: touchDistance(), zoom: state.currentZoom() } : undefined;
  }
  function onPointerMove(event: TargetedPointerEvent<HTMLDivElement>) {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current === undefined || pinch.current.distance <= 0) return;
    event.preventDefault();
    setZoom(pinch.current.zoom * touchDistance() / pinch.current.distance);
  }
  function onPointerEnd(event: TargetedPointerEvent<HTMLDivElement>) {
    touches.delete(event.pointerId);
    pinch.current = undefined;
  }

  const rows = useMemo(() => (scene === undefined ? [] : sceneTextRows(scene, figure.document, figure.labels)), [scene, figure.document, figure.labels]);

  return (
    <figure
      ref={state.figureRef}
      className={classNames(
        "st-diagramSceneFigure",
        figure.compact && "st-diagramSceneFigure--compact",
        figure.fitToWindow && "st-diagramSceneFigure--fitToWindow",
        state.fullscreen && "st-diagramSceneFigure--fullscreen",
        state.fallbackFullscreen && "st-diagramSceneFigure--fullscreenFallback",
        state.stackedHeader && "st-diagramSceneFigure--stackedHeader",
      )}
      lang={state.figureLanguage}
      aria-label={figure.label ?? figure.title}
      data-zoom={zoom}
      data-zoom-readout={readout}
      data-layout-target={state.narrowCards ? "narrow" : undefined}
      data-fit-to-window={figure.fitToWindow ? "true" : undefined}
      data-view-all={state.viewAll ? "true" : undefined}
      data-fullscreen={state.fullscreenMode}
      data-scene-layout-pending={pending ? "" : undefined}
      data-scene-refused={layout.status === "refused" ? layout.refusals[0]?.code : undefined}
      onKeyDown={onFigureKeyDown}
    >
      {figure.title === undefined ? null : <figcaption className="st-diagramSceneFigure-title">{figure.title}</figcaption>}
      <div ref={state.controlsRef} className="st-diagramSceneFigure-controls" role="group" aria-label={strings.controls}>
        <IconButton size="sm" variant="secondary" aria-label={strings.zoomOut} disabled={zoom <= fit.minZoom} onClick={zoomOut}>
          <Minus size={GLYPH_SIZE} aria-hidden="true" />
        </IconButton>
        <output className="st-diagramSceneFigure-readout" aria-live="polite" aria-label={strings.zoomLevel(readout)}>{strings.zoomReadout(readout)}</output>
        <IconButton size="sm" variant="secondary" aria-label={strings.zoomIn} disabled={zoom >= fit.maxZoom} onClick={zoomIn}>
          <Plus size={GLYPH_SIZE} aria-hidden="true" />
        </IconButton>
        <Button size="sm" variant="secondary" onClick={fitToFrame}>{strings.fit}</Button>
        <Button size="sm" variant="secondary" className="st-diagramSceneFigure-viewAll" aria-pressed={state.viewAll} onClick={toggleViewAll}>
          <Scan size={CONTROL_GLYPH_SIZE} aria-hidden="true" />
          <span>{strings.viewAll}</span>
        </Button>
        {strings.portrait === undefined ? null : (
          <Button size="sm" variant="secondary" className="st-diagramSceneFigure-portrait" aria-pressed={state.portraitActive} onClick={state.togglePortrait}>
            <PortraitGlyph size={CONTROL_GLYPH_SIZE} aria-hidden="true" />
            <span>{strings.portrait}</span>
          </Button>
        )}
        <IconButton size="sm" variant="secondary" className="st-diagramSceneFigure-fullscreen" aria-label={strings.fullscreen} aria-pressed={state.fullscreen} onClick={toggleFullscreen}>
          {state.fullscreen ? <Minimize2 size={CONTROL_GLYPH_SIZE} aria-hidden="true" /> : <Maximize2 size={CONTROL_GLYPH_SIZE} aria-hidden="true" />}
        </IconButton>
      </div>
      <div ref={state.frameRef} className="st-diagramSceneFigure-frame">
        {layout.status === "refused" ? <Refusal message={strings.unavailable(layout.refusals[0]?.code ?? "refused")} /> : null}
        {/* Focusable, so the keyboard reaches both the scroll (arrow keys) and the camera (+, −, 0). */}
        <div
          ref={state.viewportRef}
          className="st-diagramSceneFigure-viewport"
          role="group"
          tabIndex={0}
          aria-label={strings.viewport}
          aria-keyshortcuts="+ - 0"
          aria-busy={animating || pending}
          data-pans={placement.overflowX || placement.overflowY ? "true" : "false"}
          style={css(state.viewportStyle)}
          onKeyDown={onViewportKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <div className="st-diagramSceneFigure-extent" style={css(`width:${placement.contentWidth}px;height:${placement.contentHeight}px`)}>
            <div className="st-diagramSceneFigure-world" style={css(`transform:translate(${placement.translateX}px,${placement.translateY}px) scale(${zoom})`)}>
              {scene === undefined ? null : <SceneWorld figure={figure} state={state} scene={scene} opacity={animating ? eased : undefined} />}
            </div>
          </div>
        </div>
      </div>
      {scene?.linkLegend?.belowFrame && <SceneLegend scene={scene} metrics={state.metrics} />}
      {scene?.processLegend?.belowFrame && <ProcessLegend legend={scene.processLegend} />}
      {scene === undefined ? null : <div className="st-diagramSceneFigure-fallback">{rows.map((row, index) => <p key={index}>{row}</p>)}</div>}
    </figure>
  );
}

interface SceneWorldProps {
  figure: ResolvedSceneFigureProps;
  state: DiagramSceneState;
  scene: SceneModel;
  /** Set while a fold transition runs: connectors, labels and entering boxes fade in. */
  opacity: number | undefined;
}

/**
 * The painted scene. Paint order (`scenePaintPlane`): expanded zone frames,
 * connectors, boxes, labels. A zone frame is opaque: painted after the
 * connectors, it would hide every route that runs inside it.
 */
function SceneWorld({ figure, state, scene, opacity }: SceneWorldProps) {
  const { architecture, metrics, edgeCornerRadius, narrowCards, instance } = state;
  const box = (node: SceneNodeModel) => <SceneNode key={node.occurrence} figure={figure} state={state} scene={scene} node={node} opacity={opacity} />;
  // The same vnode on every frame of a transition: nothing below it is diffed.
  const connectors = useMemo(
    () => <SceneConnectors scene={scene} radius={edgeCornerRadius} narrowCards={narrowCards} instance={instance}
      bridges={architecture || scene.edges.some((edge) => edge.archimate !== undefined) ? sceneBridges(scene, figure.linkBridges, edgeCornerRadius) : undefined} />,
    [scene, architecture, edgeCornerRadius, narrowCards, instance, figure.linkBridges],
  );
  return (
    <>
      {sceneNodesOnPlane(scene.nodes, "frame").map(box)}
      <svg
        className="st-diagramSceneFigure-edges"
        data-process-connectors={scene.processConnectors ? "" : undefined}
        aria-hidden="true"
        style={opacity === undefined ? undefined : { opacity }}
      >
        {connectors}
      </svg>
      {sceneNodesOnPlane(scene.nodes, "box").map(box)}
      {scene.labels.map((label) => (
        <div
          key={label.occurrence}
          className="st-diagramSceneFigure-edgeLabel"
          data-scene-label={label.occurrence}
          data-on-route={label.onRoute ? "" : undefined}
          data-process-pill={scene.processConnectors && label.bundle === undefined ? "" : undefined}
          data-connector-mode={scene.r7Connectors ? "r7" : undefined}
          title={label.title}
          style={css(`left:${label.box.x}px;top:${label.box.y}px;width:${label.box.width}px;height:${label.box.height}px${sceneLabelPillStyle(label, architecture)}${opacity === undefined ? "" : `;opacity:${opacity}`}`)}
        >
          {labelContent(label)}
        </div>
      ))}
      {scene.linkLegend && !scene.linkLegend.belowFrame && <SceneLegend scene={scene} metrics={metrics} opacity={opacity} />}
      {scene.processLegend && !scene.processLegend.belowFrame && <ProcessLegend legend={scene.processLegend} />}
    </>
  );
}

function labelContent(label: SceneLabelModel): ComponentChildren {
  if (label.bundle === undefined) {
    return label.lines.flatMap((line, index) => [label.spaceBefore?.[index] ? " " : null, <span key={index}>{line}</span>]);
  }
  return (
    <>
      <strong className="st-diagramSceneFigure-bundleHeader">{label.bundle.header}</strong>{" "}
      {label.bundle.groups.map((group, index) => (
        <div key={index} className="st-diagramSceneFigure-bundleRelation" data-bundle-relation={index}>
          <span aria-hidden="true">•</span>
          <div>{group.lines.map((line, row) => <span key={row}>{line}</span>)}</div>
        </div>
      ))}
    </>
  );
}

/* ── boxes ───────────────────────────────────────────────────────── */

function SceneNode({ figure, state, scene, node, opacity }: SceneWorldProps & { node: SceneNodeModel }) {
  const rect = state.displayed.get(node.occurrence) ?? node.rect;
  const entering = opacity !== undefined && state.origin?.has(node.occurrence) !== true;
  const authoredLegend = scene.r7Connectors === true && node.presentation?.form === "legend";
  // Kept while the box only moves: an animation frame lays no text out again.
  const content = useMemo(
    () => nodeContent(figure, state, node, rect, authoredLegend),
    [node, scene, state.measures, state.resolveGlyph, state.metrics, state.portraitActive, figure.document, figure.authoredGeometry,
      state.strings.expand, state.strings.collapse, rect.width, rect.height],
  );
  return (
    <div
      className="st-diagramSceneFigure-node"
      data-scene-occurrence={node.occurrence}
      data-scene-kind={node.kind}
      data-authored-legend={authoredLegend ? "" : undefined}
      lang={authoredLegend ? scene.legendLanguage : undefined}
      style={css(`left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px${entering ? `;opacity:${opacity}` : ""}`)}
    >
      {content}
    </div>
  );
}

function nodeContent(figure: ResolvedSceneFigureProps, state: DiagramSceneState, node: SceneNodeModel, rect: Rect, authoredLegend: boolean): ComponentChildren {
  const { measures, strings, resolveGlyph, select, toggleFold } = state;
  const { document: source, authoredGeometry } = figure;
  const onToggle = () => toggleFold(node);
  const foldLabel = (title: string) => (node.collapsed ? strings.expand(title) : strings.collapse(title));

  if (node.processBox !== undefined) {
    return <div className="st-diagramProcess-svg" role="presentation" onClick={() => select({ entityId: node.entity })}
      dangerouslySetInnerHTML={{ __html: renderProcessCardSvg(node.processBox) }} />;
  }

  if (isArchimateNode(source, node)) {
    // The same fragment builder as `renderSceneSvg` and the Svelte host.
    const fragment = archimateNodeFragment(source, node, node.collapsed ? measures.folded : measures.open, { live: true });
    return (
      <>
        <div className="st-diagramArchimate-svg" data-archimate-live="" role="presentation" onClick={() => select({ entityId: node.entity })}>
          <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${rect.width} ${rect.height}`} dangerouslySetInnerHTML={{ __html: fragment }} />
        </div>
        {node.kind === "zone" ? (
          <DiagramFoldToggle
            profile="Archimate"
            collapsed={node.collapsed}
            side={archimateFoldSide(source.entities[node.entity]?.type, node.presentation?.foldSide)}
            label={foldLabel(node.text)}
            onToggle={onToggle}
          />
        ) : null}
      </>
    );
  }

  const painted = defined({
    tone: node.tone,
    tonePaint: node.tonePaint,
    completeText: (state.narrowCards && !state.architecture && !state.portraitActive && authoredGeometry === undefined) || undefined,
  });
  if (node.kind === "card") {
    const projected = projectCardProps(node.presentation, { entityId: node.entity, resolveGlyph, profile: figure.document.entities[node.entity]?.profile });
    return projected.kind !== "card" ? null : (
      <DiagramCard
        {...projected.props}
        {...painted}
        {...(authoredGeometry === undefined ? {} : { fixedSize: node.rect })}
        autoSize
        height={node.rect.height}
        measure={measures.open}
        onSelect={select}
      />
    );
  }
  if (node.kind === "zone") {
    const projected = projectZoneProps(node.presentation, defined({
      containerPadding: state.metrics["containerPadding"],
      entityId: node.entity,
      collapsed: node.collapsed,
      toggleLabel: authoredLegend ? undefined : foldLabel(node.presentation?.text.title ?? ""),
      width: rect.width,
      resolveGlyph,
    }));
    const legend = node.combinedLegend;
    return (
      <>
        {projected.kind !== "zone" ? null : (
          <DiagramZone
            {...projected.props}
            {...painted}
            autoSize={authoredGeometry === undefined}
            height={rect.height}
            measure={node.collapsed ? measures.folded : measures.zone}
            onSelect={select}
            onToggle={onToggle}
          />
        )}
        {legend === undefined ? null : (
          <div
            className="st-diagramSceneFigure-authoredCombined"
            style={css(`top:${legend.topOffset - legend.rowGap}px;left:${legend.padding}px;right:${legend.padding}px;--st-diagram-legend-header-gap:${legend.headerGap}px;--st-diagram-legend-row-height:${legend.rowHeight}px;--st-diagram-legend-row-gap:${legend.rowGap}px;--st-diagram-legend-swatch-width:${legend.swatchWidth}px;--st-diagram-legend-swatch-height:${legend.swatchHeight}px;--st-diagram-legend-swatch-gap:${legend.swatchGap}px;--st-diagram-legend-font-size:${legend.fontSize}px`)}
          >
            <LegendList legend={legend} metrics={state.metrics} />
          </div>
        )}
      </>
    );
  }
  if (node.kind === "legend-key" && node.swatch !== undefined) {
    return (
      <div className="st-diagramSceneFigure-label st-diagramSceneFigure-legendKey" data-entity={node.entity}>
        <span className="st-diagramSceneFigure-legendKeySwatch" data-legend-key-swatch="" style={css(`background:${node.swatch.fill};border-color:${node.swatch.stroke}`)} aria-hidden="true" />
        <span className="st-diagramSceneFigure-legendKeyText">{node.text}</span>
      </div>
    );
  }
  return <div className="st-diagramSceneFigure-label" data-entity={node.entity}>{node.text}</div>;
}

function ProcessLegend({ legend }: { legend: ProcessRoleLegend }) {
  return (
    <aside className="st-diagramSceneFigure-legend" role="region" aria-label={legend.title}
      data-scene-legend="" data-process-legend="" data-legend-anchor={legend.anchor}
      style={css(processLegendBoxStyle(legend))}>
      <div className="st-diagramSceneFigure-legendTitle">{legend.title}</div>
      <ul className="st-diagramSceneFigure-legendList">
        {legend.entries.map(entry => (
          <li key={entry.category} className="st-diagramSceneFigure-legendItem" data-process-role={entry.category}>
            <svg className="st-diagramSceneFigure-legendSwatch" viewBox={`0 0 ${legend.swatchWidth} ${legend.swatchHeight}`} aria-hidden="true">
              <rect x="0" y="0" width={legend.swatchWidth} height={legend.swatchHeight} rx="4"
                fill={entry.fill} stroke={entry.stroke} strokeWidth="1.5" />
            </svg>
            <span className="st-diagramSceneFigure-legendLabel">{entry.label}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function SceneLegend({ scene, metrics, opacity }: { scene: SceneModel; metrics: Record<string, number>; opacity?: number | undefined }) {
  if (!scene.linkLegend) return null;
  return (
    <aside
      className="st-diagramSceneFigure-legend"
      aria-label={scene.linkLegend.title}
      data-scene-legend=""
      lang={scene.legendLanguage}
      data-legend-anchor={scene.linkLegend.anchor}
      style={css(linkLegendBoxStyle(scene.linkLegend, opacity))}
    >
      <details open>
        <summary className="st-diagramSceneFigure-legendTitle" aria-label={scene.linkLegend.title}>
          <span>{scene.linkLegend.title}</span>
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M2 5h4m3 0h11M2 11h4m3 0h11M2 17h4m3 0h11" />
          </svg>
        </summary>
        <LegendList legend={scene.linkLegend} metrics={metrics} />
      </details>
    </aside>
  );
}

function LegendList({ legend, metrics }: { legend: NonNullable<SceneModel["linkLegend"] | SceneNodeModel["combinedLegend"]>; metrics: Record<string, number> }) {
  return (
    <ul className="st-diagramSceneFigure-legendList">
      {legend.entries.map((entry) => {
        const swatch = linkLegendSwatchGeometry(entry, metrics);
        return (
          <li key={entry.key} className="st-diagramSceneFigure-legendItem" data-legend-style={entry.key} data-edge-stroke={entry.strokeStyle} data-edge-arrowhead={entry.arrowhead} data-edge-emphasis={entry.emphasis}>
            <svg className="st-diagramSceneFigure-legendSwatch" viewBox={swatch.viewBox} aria-hidden="true">
              <path data-legend-swatch={entry.key} d={swatch.linePath} fill="none" stroke={swatch.stroke} strokeWidth={swatch.strokeWidth} strokeDasharray={swatch.dashArray} style={css(connectorDashPaint(entry.strokeStyle))} />
              {swatch.arrowPath === undefined ? null : <path d={swatch.arrowPath} fill={swatch.arrowFill} stroke={swatch.arrowStroke} strokeWidth={swatch.arrowStrokeWidth} />}
            </svg>
            <span className="st-diagramSceneFigure-legendLabel">{entry.label}</span>
          </li>
        );
      })}
      {(legend.entityMarks ?? []).map((mark) => (
        <li key={mark.kind} className="st-diagramSceneFigure-legendItem" data-legend-mark={mark.kind}>
          <svg className="st-diagramSceneFigure-legendSwatch" viewBox={`0 0 ${legend.swatchWidth} ${legend.swatchHeight}`} aria-hidden="true">
            {mark.kind === "proposed" ? (
              <rect x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" strokeWidth="1.5" strokeDasharray="4 3" />
            ) : (
              <>
                <rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" strokeWidth="1.5" />
                <path d="M19 9h6m-3-3v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </>
            )}
          </svg>
          <span className="st-diagramSceneFigure-legendLabel">{mark.label}</span>
        </li>
      ))}
    </ul>
  );
}

/* ── connectors ──────────────────────────────────────────────────── */

interface SceneConnectorsProps {
  scene: SceneModel;
  radius: number;
  narrowCards: boolean;
  instance: string;
  bridges: ReturnType<typeof sceneBridges>;
}

const EDGE_STROKE = "var(--st-component-diagramScene-edgeStroke, #64748b)";
const EMPHASIS_STROKE = "var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive, #001f33))";

function SceneConnectors({ scene, radius, narrowCards, instance, bridges }: SceneConnectorsProps) {
  const arrowId = `diagram-arrow-${instance}`;
  const maskId = `diagram-connector-mask-${instance}`;
  const markerIds = connectorMarkerIds(arrowId);
  const r7 = scene.r7Connectors === true;
  const ink = { radius, ink: LINK_STROKE };
  const hasArchimate = scene.edges.some((edge) => edge.archimate !== undefined);
  const shafts = hasArchimate ? archimateEdgeFragments(scene.edges, { ...ink, bridges: bridges?.options }) : undefined;
  // The layer is masked over the footer text a frame paints itself, so a route
  // leaving a zone passes behind it.
  const mask = sceneConnectorMask(scene);
  const path = (points: readonly { readonly x: number; readonly y: number }[], endTrim = 0) => connectorPath(points, radius, endTrim);
  const polyline = (points: readonly { readonly x: number; readonly y: number }[]) => points.map(({ x, y }) => `${x},${y}`).join(" ");
  return (
    <>
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerUnits={r7 ? "userSpaceOnUse" : undefined} markerWidth={r7 ? "10.5" : "7"} markerHeight={r7 ? "10.5" : "7"} orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10Z" fill={r7 ? LINK_STROKE : EDGE_STROKE} />
        </marker>
        {extraConnectorMarkers(scene.edges.filter((edge) => edge.archimate === undefined), markerIds).map((marker) => (
          <marker key={marker.id} id={marker.id} data-arrowhead-kind={marker.kind} data-arrowhead-emphasis={marker.emphasis} viewBox={marker.viewBox} refX={marker.refX} refY={marker.refY} markerUnits={marker.markerUnits} markerWidth={marker.markerWidth} markerHeight={marker.markerHeight} orient={marker.orient}>
            <path d={marker.path} fill={marker.fill} stroke={marker.stroke} strokeWidth={marker.strokeWidth} />
          </marker>
        ))}
        {mask === undefined ? null : (
          <mask id={maskId} maskUnits="userSpaceOnUse" x={mask.region.x} y={mask.region.y} width={mask.region.width} height={mask.region.height}>
            <rect x={mask.region.x} y={mask.region.y} width={mask.region.width} height={mask.region.height} fill="#fff" />
            {mask.cutouts.map((cutout, index) => <rect key={index} data-scene-cutout={index} x={cutout.x} y={cutout.y} width={cutout.width} height={cutout.height} fill="#000" />)}
          </mask>
        )}
      </defs>
      <g data-scene-connectors="" mask={mask === undefined ? undefined : `url(#${maskId})`}>
        {scene.edges.map((edge) => {
          if (edge.archimate !== undefined) {
            return <g key={edge.occurrence} data-archimate-live-edge={edge.occurrence} dangerouslySetInnerHTML={{ __html: shafts?.get(edge.occurrence) ?? "" }} />;
          }
          if (!edge.r7) {
            return <polyline key={edge.occurrence} markerEnd={edge.markers === undefined ? `url(#${arrowId})` : undefined} className="st-diagramSceneFigure-edge" data-scene-edge={edge.occurrence} points={polyline(edge.points)} />;
          }
          const { head } = edge;
          return [
            <path
              key={edge.occurrence}
              className="st-diagramSceneFigure-edge"
              data-scene-edge={edge.occurrence}
              data-comb-carrier={edge.combCarrier}
              data-connector-mode="r7"
              data-edge-stroke={edge.strokeStyle}
              data-edge-arrowhead={edge.arrowhead}
              data-edge-emphasis={edge.emphasis}
              data-edge-tip={head && `${head.tip.x},${head.tip.y}`}
              data-edge-pullback={head?.pullbackWorld}
              markerEnd={head === undefined ? connectorMarkerRef(edge, markerIds) : undefined}
              strokeDasharray={connectorDashArray(edge.strokeStyle)}
              style={css(connectorDashPaint(edge.strokeStyle))}
              d={bridges?.paths.get(edge.occurrence) ?? path(edge.points, head?.pullbackWorld ?? 0)}
            />,
            head === undefined ? null : (
              <path key={`${edge.occurrence}/head`} className="st-diagramSceneFigure-edgeHead" data-connector-part="head" data-head-for={edge.occurrence} data-edge-emphasis={edge.emphasis} d={head.path} fill={edge.emphasis === "emphasis" ? EMPHASIS_STROKE : scene.processConnectors ? EDGE_STROKE : LINK_STROKE} />
            ),
          ];
        })}
        {/* One layer above every shaft: the head of a shared fan is painted once. */}
        {hasArchimate ? <g data-archimate-live-heads="" dangerouslySetInnerHTML={{ __html: archimateHeadLayer(scene.edges, ink) }} /> : null}
        {scene.edges.map((edge) => (edge.markers ? <g key={edge.occurrence} dangerouslySetInnerHTML={{ __html: edge.markers }} /> : null))}
        {scene.labels.map((label) => {
          if (!label.leader) return null;
          return r7
            ? <path key={label.occurrence} className="st-diagramSceneFigure-edge" data-scene-leader={label.occurrence} data-connector-mode="r7" d={path(label.leader)} />
            : <polyline key={label.occurrence} className="st-diagramSceneFigure-edge" data-scene-leader={narrowCards ? label.occurrence : undefined} points={polyline(label.leader)} />;
        })}
      </g>
    </>
  );
}
