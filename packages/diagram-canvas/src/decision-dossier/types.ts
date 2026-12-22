/**
 * The decision dossier document: types only, with no import.
 *
 * This module is isolated on purpose. The owner decided (21/12) that dossier
 * semantics and formats will live in Engram: the whole file can move there and
 * be re-exported from here. Nothing in it may depend on a renderer, on a
 * framework or on another module of this package.
 */

/** Visual kinds the design system renders. A host can register other kinds. */
export type DossierBuiltInVisualKind = "diagram" | "chart" | "image" | "component";

export type DossierJsonObject = { readonly [key: string]: unknown };

interface DossierVisualBase {
  /** Unique in the document. Letters, digits, `.`, `_`, `:` and `-`. */
  readonly id: string;
  readonly title?: string;
  readonly caption?: string;
}

/** A live scene, laid out and painted by the design-system engine. */
export interface DossierDiagramVisual extends DossierVisualBase {
  readonly kind: "diagram";
  /** Names the figure for assistive technology. */
  readonly title: string;
  /** Diagram Core semantic document, for any registered diagram profile. */
  readonly scene: DossierJsonObject;
  /** Optional source view of the scene. */
  readonly view?: DossierJsonObject;
  /** Optional scene presentation. When absent it is derived from the scene. */
  readonly presentation?: DossierJsonObject;
  /** Optional layout hints of the scene engine. */
  readonly hints?: DossierJsonObject;
  /** Occurrences folded when the dossier opens. */
  readonly collapsed?: readonly string[];
}

/** A design-system chart, named by its renderer (`bar`, `line`, ...). */
export interface DossierChartVisual extends DossierVisualBase {
  readonly kind: "chart";
  readonly title: string;
  readonly chart: string;
  /** JSON props of the chart, its `data` first. */
  readonly props: DossierJsonObject;
}

export interface DossierImageVisual extends DossierVisualBase {
  readonly kind: "image";
  readonly src: string;
  /** Required: a dossier image always carries information. */
  readonly alt: string;
  readonly width?: number;
  readonly height?: number;
}

/** A live component the host registered under `name`. */
export interface DossierComponentVisual extends DossierVisualBase {
  readonly kind: "component";
  readonly name: string;
  readonly props?: DossierJsonObject;
}

export type DossierBuiltInVisual =
  | DossierDiagramVisual
  | DossierChartVisual
  | DossierImageVisual
  | DossierComponentVisual;

/** A visual of a kind the host added to the renderer registry. */
export interface DossierCustomVisual extends DossierVisualBase {
  readonly kind: string;
  readonly [key: string]: unknown;
}

export type DossierVisual = DossierBuiltInVisual | DossierCustomVisual;

/** Text plus visuals: the same block at every level of the dossier. */
export interface DossierBlock {
  /** Plain text with paragraphs, lists, `**strong**`, `` `code` `` and links. */
  readonly body?: string;
  readonly visuals?: readonly DossierVisual[];
}

export interface DossierOption extends DossierBlock {
  readonly id: string;
  readonly label: string;
  readonly consequence?: string;
}

export interface DossierQuestion extends DossierBlock {
  readonly id: string;
  readonly question: string;
  /** Short wording, used in the answer. */
  readonly shortTitle?: string;
  readonly options: readonly DossierOption[];
  readonly recommendedOptionId?: string;
  /** Why the recommended option is recommended. */
  readonly recommendation?: string;
}

export interface DossierAnnex extends DossierBlock {
  readonly id: string;
  readonly title: string;
}

export interface DossierDocument {
  /** Stable reference of the decision, copied to the answer. */
  readonly ref: string;
  /** Round of the dossier, copied to the answer. */
  readonly cursor?: string;
  readonly title: string;
  readonly subject?: string;
  readonly context?: DossierBlock;
  readonly questions: readonly DossierQuestion[];
  readonly annexes?: readonly DossierAnnex[];
}

export interface DossierQuestionAnswer {
  readonly questionId: string;
  /** `null` while the reader has made no choice. */
  readonly optionId: string | null;
  /** The option is the host's default: the reader neither chose nor confirmed it. */
  readonly preselected?: true;
  readonly comment: string;
}

export interface DossierAnswer {
  readonly ref: string;
  readonly cursor?: string;
  readonly questions: readonly DossierQuestionAnswer[];
  readonly generalComment: string;
}
