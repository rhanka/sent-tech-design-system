/**
 * The presentation the notation-driven family pages mount.
 *
 * `process@1`, `dataflow@1` and `erd@1` paint their own boxes from the
 * document and the profile's notation — process boxes in their swimlanes,
 * typed data-flow nodes on their stage bands, square ERD tables with their key
 * chips. The figure still requires a presentation, and a non-empty one would
 * replace those boxes with generic cards; this is the empty view the family
 * tests mount for the same reason.
 */
import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN } from "@sentropic/diagram-core";
import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";

export const emptyScenePresentation: DiagramSceneFigureProps["presentation"] = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: []
} as unknown as DiagramSceneFigureProps["presentation"];
