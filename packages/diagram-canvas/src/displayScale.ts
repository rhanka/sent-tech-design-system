import { CARD_GEOMETRY as atlas } from "./presentation/diagramCardModel.js";

/** diagramScene.maxDisplayScale. The reference card paints at 285.2 × 124 CSS px. */
export const DEFAULT_MAX_DISPLAY_SCALE = 0.62;

/** A theme can reduce the reference footprint, but cannot enlarge it. */
export function themedDisplayScale(ceiling: number, token = DEFAULT_MAX_DISPLAY_SCALE): number {
  return token > 0 && token < DEFAULT_MAX_DISPLAY_SCALE ? ceiling * (token / DEFAULT_MAX_DISPLAY_SCALE) : ceiling;
}

/**
 * One CSS-pixel budget for every world coordinate system. Use the ordinary
 * leaf height, before adding lines, never an enclosing zone's dimensions.
 * Drawings already authored in CSS pixels don't need magnification.
 */
export function cardDisplayScale(width: number, height: number, titleSize: number): number {
  return Math.min(1, DEFAULT_MAX_DISPLAY_SCALE * Math.min(
    atlas.width / width, atlas.height / height, atlas.title.size / titleSize,
  ));
}

/** World font size of an edge label, px (token `diagramScene.edgeLabelSize` / `edgeLabelFontSize`). */
export const DEFAULT_EDGE_LABEL_SIZE = 18;
/** Alias of `DEFAULT_EDGE_LABEL_SIZE` (token `diagramScene.edgeLabelFontSize`). */
export const DEFAULT_EDGE_LABEL_FONT_SIZE = DEFAULT_EDGE_LABEL_SIZE;
/** World line box of an edge label, px (token `diagramScene.edgeLabelLineHeight`). */
export const DEFAULT_EDGE_LABEL_LINE_HEIGHT = 22;
