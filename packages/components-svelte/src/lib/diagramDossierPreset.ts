import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

/**
 * The « dossier » preset — the DS-recommended `DiagramSceneFigure` values for
 * a decision dossier, so a dossier mounts the figure with no custom layout or
 * label-alignment code:
 *
 * ```svelte
 * <DiagramSceneFigure
 *   {...dossierDiagramPreset}
 *   {document} {registry} {presentation} {hints}
 *   title="Architecture de décision" />
 * ```
 *
 * The preset is a partial prop bundle, deeply frozen: the scene inputs
 * (`document`, `view`, `registry`, `bindings`, `presentation`, `hints`,
 * `title`, `labels`, …) stay the consumer's, and any key can still be
 * overridden by spreading it after the preset.
 *
 * - `fitToWindow: true` — the figure frames itself to the window
 *   (`max-height: calc(100vh - 24px)`, centred), the dossier asks no host CSS.
 * - `legend: "right"` — the automatic link-style legend anchors at the right
 *   edge; `legend: "none"` on the call site when the scene authors its own.
 * - `depthParityStart: 0` — alternating zone depth surfaces start on the
 *   default parity.
 *
 * See `docs/diagram-dossier-preset.md` for the full option table this preset
 * bundles (aspect, folds, narrow behaviour, WebGL scope, theme).
 */
export interface DossierDiagramPreset
  extends Readonly<Pick<DiagramSceneFigureProps, "fitToWindow" | "legend" | "depthParityStart">> {}

export const dossierDiagramPreset: DossierDiagramPreset = Object.freeze({
  fitToWindow: true,
  legend: "right",
  depthParityStart: 0,
});

/**
 * The recommended `ds-layout-hints@2` composition words for the same dossier.
 * Merge them into the view's `stage-columns` declaration — never into the
 * engine hints, which the vocabulary owns:
 *
 * ```ts
 * const hintsV2 = {
 *   vocabulary: "ds-layout-hints@2",
 *   mode: "stage-columns",
 *   ...dossierLayoutComposition,
 *   grids: { root: { stage_columns: [...], transverse_bands: [...] } },
 * };
 * ```
 *
 * The `legend` word is deliberately absent: an undeclared legend lowers to
 * `"host"`, so the scene follows the figure's `legend` prop
 * (`dossierDiagramPreset.legend`, `"right"`). Declare `"none"` on the view
 * only to suppress it there.
 */
export interface DossierLayoutComposition {
  /** `free` keeps the drawing at its natural size; `16:9` grows it toward a 16:9 frame. */
  readonly aspect: "free" | "16:9";
  /** How inbound links group at a shared target: `comb` merges them, `separate` keeps one each. */
  readonly fanIn: "comb" | "separate";
  /** How outbound links group at a shared source: `comb` merges them, `separate` keeps one each. */
  readonly fanOut: "comb" | "separate";
}

export const dossierLayoutComposition: DossierLayoutComposition = Object.freeze({
  // TODO(aspect-reserve-gutters): switch to "16:9" once fix/aspect-reserve-gutters (PR #409)
  // moves the 16:9 reserve into the outer gutters — today the aspect slack is
  // added inside the stage-column widths, leaving voids in stretched zones.
  aspect: "free",
  fanIn: "separate",
  fanOut: "separate",
});
