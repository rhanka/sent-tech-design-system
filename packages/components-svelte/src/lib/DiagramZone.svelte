<script lang="ts">
  import { resolveDirectDiagramTone } from "@sentropic/diagram-canvas/categoryTone";
  import { lineBoxHeight } from "./diagramCardModel.js";
  const descriptionId = $props.id();
  import type { CardDrawing } from "@sentropic/diagram-canvas";
  import type { Snippet } from "svelte";
  import DiagramCard from "./DiagramCard.svelte";
  import DiagramDrawing from "./DiagramDrawing.svelte";
  import DiagramZoneHeader from "./DiagramZoneHeader.svelte";
  import {
    anatomyZoneGeometry,
    defaultCardMeasure,
    resolveDiagramAlign,
    zoneFullText,
    layoutZone,
    zoneCollapsedCardProps,
    type CardLineMeasure,
    type DiagramZoneProps as DiagramZoneData,
    type ZoneDiagnostic,
  } from "./diagramCardModel.js";

  /**
   * `DiagramZone` — the wrapping diagram card (DC-2, spec §6).
   *
   * Collapsed, the zone IS the atomic card (§6.2): `DiagramCard` with the
   * subtitle as the centred body, the footer pinning the rule, and the
   * "+" `IconButton` in the top-right toggle slot. Expanded, the component
   * paints the frame, the shared header (`DiagramZoneHeader` =
   * `DiagramCardHeader` + subtitle), the header rule and the toggle around
   * the occurrence box it is given (`x`/`y`/`width`/`height`); children are
   * host-rendered content and are positioned by the host layout, never by
   * the zone (§6.1).
   *
   * Both states render inside the SAME positioning wrapper
   * (`.st-diagramZone-pos`, absolute at `x`/`y`): folding never moves the
   * zone occurrence. Owner A11 keeps all content visible and grows the zone;
   * explicit hard-cap overflow remains diagnostic.
   *
   * The component owns no view state: `collapsed` is a prop (§4.3) and
   * activating the toggle emits the §7.2 intent through `onToggle`.
   */
  export interface DiagramZoneProps extends DiagramZoneData {
    /** Text measurer, shared with the card and the pure renderer. */
    measure?: CardLineMeasure;
    /** §7.2 intent out: collapse/expand with the zone as target. */
    onToggle?: (event: { entityId: string; collapsed: boolean }) => void;
    /** Select intent (§4.6). */
    onSelect?: (event: { entityId: string }) => void;
    /** The notation's own drawing. The component then mounts it instead of its text slots. */
    drawing?: CardDrawing | undefined;
    /** One call per zone diagnostic the layout raises. */
    onDiagnostic?: (diagnostic: ZoneDiagnostic) => void;
    /** Expanded state only: host-rendered children (cards, sub-zones). */
    children?: Snippet;
  }

  let {
    entityId,
    containerPadding,
    autoSize,
    completeText,
    kicker,
    title,
    subtitle,
    description,
    footer,
    legacyFooterCaption,
    icon,
    iconGlyph,
    tone,
    tonePaint,
    proposed,
    collapsed,
    toggleLabel,
    align,
    anatomy,
    depth,
    depthParityStart,
    x = 0,
    y = 0,
    width,
    height,
    foldedWidth,
    compactType,
    measure = defaultCardMeasure,
    drawing,
    onToggle,
    onSelect,
    onDiagnostic,
    children,
  }: DiagramZoneProps = $props();

  const zoneProps = $derived({
    entityId,
    ...(completeText ? { completeText: true } : {}),
    ...(containerPadding === undefined ? {} : { containerPadding }),
    ...(autoSize === undefined ? {} : { autoSize }),
    ...(kicker === undefined ? {} : { kicker }),
    title,
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(description === undefined ? {} : { description }),
    ...(footer === undefined ? {} : { footer }),
    ...(legacyFooterCaption ? { legacyFooterCaption: true } : {}),
    ...(icon === undefined ? {} : { icon }),
    ...(iconGlyph === undefined ? {} : { iconGlyph }),
    ...(tone === undefined ? {} : { tone }),
    ...(tonePaint === undefined ? {} : { tonePaint }),
    ...(proposed === undefined ? {} : { proposed }),
    collapsed,
    ...(toggleLabel === undefined ? {} : { toggleLabel }),
    ...(align === undefined ? {} : { align }),
    ...(anatomy === undefined ? {} : { anatomy }),
    ...(depth === undefined ? {} : { depth }),
    ...(depthParityStart === undefined ? {} : { depthParityStart }),
    x,
    y,
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(foldedWidth === undefined ? {} : { foldedWidth }),
    ...(compactType ? { compactType: true } : {}),
  });

  // Children geometry is host layout data (§6.1): the Svelte zone paints
  // around the supplied box, so the layout pass sees no child specs.
  const layout = $derived(layoutZone(zoneProps, measure, []));
  /** Expanded chrome geometry for the pinned anatomy (v1 values by default). */
  const zoneGeometry = $derived(anatomyZoneGeometry(anatomy));
  const effectiveAlign = $derived(resolveDiagramAlign(anatomy, align));

  /**
   * Owner addendum 1: an explicitly threaded depth paints the resolved
   * depth surface via non-inherited `background` (never mutating the
   * inherited `--st-component-diagramZone-surface` custom property, so
   * nested child zones keep their own surface); without depth the frame
   * keeps its resting surface, byte-identical.
   */
  const resolvedTonePaint = $derived(tonePaint ?? resolveDirectDiagramTone(tone));
  const surfaceStyle = $derived(
    resolvedTonePaint !== undefined
      ? `;background:${resolvedTonePaint.zoneSurface ?? ""};border-color:${resolvedTonePaint.zoneBorder ?? resolvedTonePaint.border}`
      : zoneProps.depth === undefined && zoneProps.depthParityStart === undefined
        ? ""
        : `;background:var(--st-component-diagramZone-${layout.surface ?? "surface1"}, var(--st-semantic-surface-${(layout.surface ?? "surface1") === "surface1" ? "raised" : "subtle"}))`,
  );

  const cardProps = $derived(
    toggleLabel === undefined
      ? zoneCollapsedCardProps(zoneProps)
      : {
          ...zoneCollapsedCardProps(zoneProps),
          toggle: {
            collapsed: true,
            label: toggleLabel,
            onToggle: () => onToggle?.({ entityId, collapsed: true }),
          },
        },
  );

  const overflowSlot = $derived(
    layout.diagnostics.find(
      (diagnostic) => diagnostic.code === "zone-overflow" && diagnostic.reason !== "fallback-v1",
    )?.slot,
  );
  const unknownIcon = $derived(
    layout.diagnostics.some((diagnostic) => diagnostic.code === "zone-icon-unknown"),
  );
  // Overflow = refusal: the same predicate as the pure renderer
  // (`firstOverflowDiagnostic`), so both renderers refuse together.


  const header = $derived(layout.header);

  // Review pass 4 (blocking): the expanded frame positions its header,
  // rules, content and footer from the shared layout (`layout.header` /
  // `layout.box`) — never from an independent CSS stack of border +
  // padding + line boxes. Layout coordinates are frame-edge based, while
  // an absolutely positioned child resolves against the frame's PADDING
  // box, so the CSS border is subtracted exactly once, through the border
  // token, in every frame-edge offset below. The footer is pinned the
  // other way round: the model's `footerBottom = frame bottom − border −
  // inset` is already measured from the inner border edge, so from the
  // padding box the whole offset is the inset itself (9.25 px) — no
  // border subtraction in the value.
  const borderToken = "var(--st-component-diagramZone-borderWidth, 1.5px)";
  const frameTop = (frameY: number): string => `calc(${frameY - y}px - ${borderToken})`;
  const frameInset = (inset: number): string => `calc(${inset}px - ${borderToken})`;
  // Header band: frame top + headerInset. For v1 keep the frozen 0.41.5 right
  // inset (`containerPadding ?? contentInsetInline`); for v2 anchor right to
  // `headerInset` (12px) and scope the v2 header CSS custom properties strictly
  // to `.st-diagramZone-header` so they never leak into nested v1 cards/zones.
  const headerRightInset = $derived(
    anatomy === "v2" ? zoneGeometry.headerInset : (containerPadding ?? zoneGeometry.contentInsetInline),
  );
  const v2HeaderVars =
    ";--st-component-diagramCard-iconSize:var(--st-component-diagramCardCompact-iconSize, 52px);--st-component-diagramCard-iconTextGap:var(--st-component-diagramCardCompact-iconTextGap, 4px);--st-component-diagramZone-headerInset:var(--st-component-diagramCardCompact-headerInset, 12px)";
  // W1-12: on surface2 zones only (where 0.41.5's surface-subtle hover equals
  // the zone background and becomes invisible), switch the toggle's hover token
  // to secondaryHoverBackground — scoped strictly to `.st-diagramZone-header`
  // so nested children and v1/surface1 zones stay byte-identical to 0.41.5.
  const surface2ToggleHoverVars =
    ";--st-component-control-hoverBackground:var(--st-component-button-secondaryHoverBackground, var(--st-semantic-action-secondaryHover, var(--st-semantic-border-subtle)));--st-component-iconButton-hoverBackground:var(--st-component-button-secondaryHoverBackground, var(--st-semantic-action-secondaryHover, var(--st-semantic-border-subtle)))";
  const hasSurface2 = $derived(
    (zoneProps.depth !== undefined || zoneProps.depthParityStart !== undefined) &&
      layout.surface === "surface2",
  );
  const headerStyle = $derived(
    header === undefined
      ? undefined
      : `top:${frameTop(y + zoneGeometry.headerInset)};left:${frameInset(zoneGeometry.headerInset)};right:${frameInset(headerRightInset)};height:${header.ruleY - zoneGeometry.headerRuleGap - y - zoneGeometry.headerInset}px${anatomy === "v2" ? v2HeaderVars : ""}${hasSurface2 ? surface2ToggleHoverVars : ""}`,
  );
  const ruleStyle = $derived(
    header === undefined
      ? undefined
      : `top:${frameTop(header.ruleY)};left:${frameInset(zoneGeometry.ruleInsetStart)};right:${frameInset(zoneGeometry.ruleInsetEnd)}`,
  );
  const contentStyle = $derived(
    header === undefined
      ? undefined
      : `top:${frameTop(header.contentTop)};left:${frameInset(containerPadding ?? zoneGeometry.contentInsetInline)};right:${frameInset(containerPadding ?? zoneGeometry.contentInsetInline)};bottom:${frameInset(containerPadding ?? zoneGeometry.contentInsetBottom)}`,
  );
  const footerRuleStyle = $derived(
    header?.footerRuleY === undefined
      ? undefined
      : `top:${frameTop(header.footerRuleY)};left:${frameInset(zoneGeometry.ruleInsetStart)};right:${frameInset(zoneGeometry.ruleInsetEnd)}`,
  );
  const footerStyle = $derived(
    header === undefined
      ? undefined
      : `left:${frameInset(containerPadding ?? zoneGeometry.contentInsetInline)};right:${frameInset(containerPadding ?? zoneGeometry.contentInsetInline)};bottom:var(--st-component-diagramZone-footerBottomInset, var(--st-component-diagramCard-footerBottomInset, 9.25px))`,
  );

  $effect(() => {
    if (onDiagnostic === undefined || drawing !== undefined) return;
    for (const diagnostic of layout.diagnostics) onDiagnostic(diagnostic);
  });

</script>

{#if drawing !== undefined}
<DiagramDrawing {drawing} onSelect={() => onSelect?.({ entityId })}
  toggle={toggleLabel === undefined ? undefined : { collapsed, label: toggleLabel, onToggle: () => onToggle?.({ entityId, collapsed }) }} />
{:else}
<!-- One positioning wrapper in BOTH states (second review, blocking): the
     occurrence never moves on fold/unfold — only the inner rendering
     changes. Overflow = refusal: a refused zone renders no normal frame
     or card, the wrapper carries data-zone-refused for the host. -->
<div
  class="st-diagramZone-pos"
  style={`left:${x}px;top:${y}px`}
  data-entity={entityId}
  data-collapsed={collapsed ? "true" : "false"}
  data-zone-overflow={overflowSlot}
  data-zone-icon-unknown={unknownIcon ? "" : undefined}
>
  {#if collapsed}
    <DiagramCard
      {...cardProps}
      measure={measure}
      onSelect={onSelect === undefined ? undefined : (event) => onSelect(event)}
    />
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      class="st-diagramZone st-diagramZone--expanded{effectiveAlign === "center" ? " st-diagramZone--center" : ""}{proposed === true ? " st-diagramZone--proposed" : ""}{anatomy === "v2" ? " st-diagramZone--v2" : ""}"
      style={`width:${layout.box.width}px;height:${layout.box.height}px${surfaceStyle}`}
      data-tone={tone}
      data-proposed={proposed === true ? "true" : undefined}
      role="group"
      title={zoneFullText(zoneProps)}
      aria-label={title}
      aria-describedby={descriptionId}
      onclick={() => onSelect?.({ entityId })}
    >
      <span id={descriptionId} hidden>{zoneFullText(zoneProps)}</span>
      {#if header !== undefined}
        <!-- Every part below is absolutely positioned from the shared
             layout's inline offsets (review pass 4): the CSS border is
             accounted exactly once in those calc offsets. -->
        <div class="st-diagramZone-header" style={headerStyle}>
          <DiagramZoneHeader
            kicker={header.kicker}
            title={header.title}
            subtitle={header.subtitle}
            description={header.description}
            iconName={layout.icon.name}
            iconGlyph={layout.icon.glyph}
            iconSize={header.iconBox?.size}
            headerInset={zoneGeometry.headerInset}
            {headerRightInset}
            headerTextWidth={header.headerTextWidth}
            headerBlockHeight={header.headerBlockHeight}
            subtitleWidth={header.subtitleWidth}
            descriptionWidth={header.descriptionWidth}
            toggle={toggleLabel === undefined
              ? undefined
              : {
                  collapsed: false,
                  label: toggleLabel,
                  onToggle: () => onToggle?.({ entityId, collapsed: false }),
                }}
            toggleTopInset={zoneGeometry.toggleTopInset}
          />
        </div>
        <div class="st-diagramZone-rule" style={ruleStyle} aria-hidden="true"></div>
        <div class="st-diagramZone-content" style={contentStyle}>
          {#if children !== undefined}
            {@render children()}
          {/if}
        </div>
        {#if header.footer.length > 0}
          <!-- The footer is identical in both states (§6.1): folding never
               changes it. Pinned at the frame bottom like the card footer:
               from the padding box the whole bottom offset is the
               footerBottomInset (9.25 px), the border already accounted by
               the containing block. -->
          {#if header.footerRuleY !== undefined}
            <div class="st-diagramZone-footerRule" style={footerRuleStyle} aria-hidden="true"></div>
          {/if}
          <div class="st-diagramZone-footer" style={footerStyle}>
            {#each header.footer as line, footerIndex (footerIndex)}
              <span class="st-diagramZone-footerLine" style={`line-height:${lineBoxHeight(line.size)}px;height:${lineBoxHeight(line.size)}px`}>{line.text}</span>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>
{/if}

<style>
  /* The positioning wrapper, present in collapsed AND expanded states:
     folding never moves the occurrence (second review, blocking). */
  .st-diagramZone-pos {
    position: absolute;
  }
  .st-diagramZone {
    /* Expanded frame: the containing block of every part below. The parts
       are absolutely positioned from the shared layout's inline offsets
       (review pass 4), so the frame is a plain bordered box — no flex
       stack of border + padding + line boxes. */
    position: relative;
    box-sizing: border-box;
    border: var(--st-component-diagramZone-borderWidth, 1.5px) solid
      var(--st-component-diagramZone-border, var(--st-semantic-border-strong));
    border-radius: var(--st-component-diagramZone-radius, 0);
    background: var(--st-component-diagramZone-surface, var(--st-semantic-surface-raised));
    color: var(--st-component-diagramZone-text, var(--st-semantic-text-primary));
    text-align: left;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
  }
  .st-diagramZone--center {
    /* Owner variant: every text slot centred inside its allocation. */
    text-align: center;
  }
  /* Neutral status prop: a proposed zone is always drawn dashed,
     independently of the tint (owner criterion 5). */
  .st-diagramZone--proposed {
    border-style: dashed;
  }
  .st-diagramZone-header {
    /* top/left/right/height come from the shared layout inline; the CSS
       border is already accounted exactly once in those calc offsets
       (frame-edge layout coordinate − border token). */
    position: absolute;
    min-width: 0;
  }
  .st-diagramZone-rule {
    position: absolute;
    display: block;
    /* 1 screen px at every zoom with a constant LAYOUT footprint (review
       pass 2, item 5): the box keeps a fixed 1 px height and only the
       painted stroke is counter-scaled by scaleY(1/zoom), same contract
       as the card rule — the zone footer never moves at overview zoom.
       The rule's top/left/right come from the shared layout inline
       (ruleY and the rule insets). */
    height: var(--st-component-diagramCard-ruleHeight, 1px);
    transform: scaleY(calc(1 / var(--st-diagram-zoom, 1)));
    transform-origin: center;
    background: var(--st-component-diagramZone-rule, var(--st-semantic-border-subtle));
  }
  .st-diagramZone-content {
    /* top/left/right/bottom from the shared layout inline (contentTop and
       the content insets); still the positioning context for the
       host-rendered children. */
    position: absolute;
    min-height: 0;
  }
  .st-diagramZone-footerRule {
    position: absolute;
    display: block;
    /* Same constant-footprint rule contract as the card and the header
       rule (review pass 2, item 5): fixed 1 px layout box, paint-only
       counter-scale. Top/left/right come from the shared layout inline
       (footerRuleY and the rule insets). */
    height: var(--st-component-diagramCard-ruleHeight, 1px);
    transform: scaleY(calc(1 / var(--st-diagram-zoom, 1)));
    transform-origin: center;
    background: var(--st-component-diagramZone-rule, var(--st-semantic-border-subtle));
  }
  .st-diagramZone-footer {
    position: absolute;
    /* Pinned at the frame bottom like the card footer: the model pins
       footerBottom at (frame bottom − border − inset), and the padding
       box already sits inside the border, so the whole bottom offset is
       the footerBottomInset token (9.25 px) — no border subtraction in
       the value (review pass 4). Inline insets: the layout's footerX. */
    font-size: var(--st-component-diagramZone-footerFontSize, var(--st-component-diagramCard-footerFontSize, 24px));
    font-weight: var(--st-component-diagramZone-footerFontWeight, var(--st-component-diagramCard-footerFontWeight, 700));
    line-height: var(--st-component-diagramZone-footerLineHeight, var(--st-component-diagramCard-footerLineHeight, 1.3));
    color: var(--st-component-diagramZone-text, var(--st-semantic-text-primary));
  }
  .st-diagramZone-footerLine {
    display: block;
    min-width: 0;
    overflow-wrap: normal;
    word-break: normal;
  }
</style>
