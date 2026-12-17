import { ONTOLOGY_CARD_GEOMETRY as geometry } from "./ontologySpacing.js";

/**
 * Optional component tokens for hosts that theme the explorer. Keep these
 * separate from createComponent so a shared theme never ships explorer CSS.
 * The Svelte cards also work with just the base theme.
 */
export function createOntologyComponent(semantic: {
  surface: { subtle: string; default: string };
  text: { secondary: string; inverse: string; inverseSecondary?: string };
  border: { subtle: string };
}) {
  // Property labels sit on the inverse tooltip surface, never the page.
  const secondary = semantic.text.inverseSecondary ?? semantic.text.inverse;
  return {
    hoverCard: {
      maxWidth: `${geometry.hoverCardMaxWidth / 16}rem`,
      secondaryText: secondary,
      provenanceText: secondary
    },
    lineage: {
      laneHeaderBackground: semantic.surface.subtle,
      laneHeaderText: semantic.text.secondary,
      bandBackground: semantic.surface.default,
      bandBorder: semantic.border.subtle,
      laneGap: `${geometry.laneGap}px`,
      cardWidth: `${geometry.lineageCardWidth}px`,
      cardMaxVisibleRows: String(geometry.lineageMaxVisibleRows),
      linkWidth: "1.5px",
      linkWidthEmphasis: "2.5px",
      dimOpacity: "0.15",
      fadeDuration: "300ms",
      importDuration: "850ms"
    }
  } as const;
}
