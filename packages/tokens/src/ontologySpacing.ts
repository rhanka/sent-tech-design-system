/**
 * World units of the Ontology Explorer geometry that layout and painting read.
 *
 * Every leaf mirrors a `component.*` token (design §5): the ERD entity-card
 * frame of `component.diagramErd.*`, the lineage card/lane metrics of
 * `component.lineage.*`, and the hover-card width cap of
 * `component.hoverCard.*`. The mirror exists because `diagram-canvas` is
 * headless — it holds no CSS and cannot read a custom property at layout time —
 * so the same numbers must reach it as plain data.
 *
 * `scripts/sync-diagram-spacing.mjs` copies this module verbatim into
 * `packages/diagram-canvas/src/presentation/ontologySpacing.generated.ts`, and
 * `npm run build -w @sentropic/diagram-canvas` refuses a stale copy. The
 * equality between these numbers and the token strings is asserted in
 * `src/ontologyTokens.test.ts`, so a token edit that forgets the mirror turns
 * the tokens suite red instead of silently drifting.
 */
export const ONTOLOGY_CARD_GEOMETRY = {
  /** `component.diagramErd.width` — the nominal frame of the measured-card API. */
  width: 448,
  /** `component.diagramErd.headerHeight` — the title band. */
  headerHeight: 36,
  /** `component.diagramErd.rowHeight` — the row pitch, one line per row. */
  rowHeight: 24,
  /** `component.diagramErd.padding` — the body inset. */
  padding: 12,
  /** `component.diagramErd.fontSize` — the body/row size. */
  fontSize: 18,
  /** `component.diagramErd.titleFontSize` — the card title size. */
  titleFontSize: 24,
  /** `component.diagramErd.badgeGap` — key badge to name gap. */
  badgeGap: 8,
  /** `component.diagramErd.accentWidth` — the thick LEFT edge. */
  accentWidth: 8,
  /** `component.diagramErd.strokeWidth` — the card border. */
  strokeWidth: 1.5,
  /** `component.diagramErd.radius` — square tables by owner rule. */
  radius: 0,
  /** `component.lineage.cardWidth` — the lineage card frame. */
  lineageCardWidth: 320,
  /** `component.lineage.cardMaxVisibleRows` — the default view window. */
  lineageMaxVisibleRows: 12,
  /** `component.lineage.laneGap` — the gutter between two lane columns. */
  laneGap: 24,
  /** `component.hoverCard.maxWidth` — the hover card width cap in px. */
  hoverCardMaxWidth: 352
} as const;
