import type { contract as citation } from "@sentropic/design-system-citation-core";

/** Opaque identifiers are compared by equality. */
export type ObjectId = string;
export type LinkId = string;
export type GroupId = string;
export type EvidenceId = string;
export type Cursor = string;
export type TypeId = string;
export type FieldId = string;
export type LinkKind = string;
export type ViewId = string;
export type SignId = string;
export type DataVersion = string;
/** ISO 8601 text. */
export type StudioDate = string;
export type Text = string | { fr: string; en: string };
export type State = "written" | "deduced" | "unknown" | "contested" | "replaced";
export type FieldValue = string | number | boolean | { value: number; unit: string } | { object: ObjectHead };
export interface Sort { by: FieldId | LinkKind | "name" | "state"; down?: boolean }
/** The built-in name filter matches text in names, aliases and codes. Other values match exactly. */
export interface Filter { by: FieldId | LinkKind | "state" | "name"; in: (string | number | boolean | null)[] }
export interface Decision {
  action: "confirmed" | "rejected" | "corrected";
  by?: string;
  at: StudioDate;
  reason?: string;
  version: DataVersion;
}

export interface StudioConfig {
  schema: "studio-config/1";
  entry: "types" | "table" | "map" | "simple" | "view";
  entryRef?: string;
  types: Record<TypeId, {
    label: Text;
    plural: Text;
    sign: SignId;
    record: FieldId[];
    folded?: FieldId[];
    columns: (FieldId | LinkKind)[];
    offByDefault?: boolean;
  }>;
  fields: Record<FieldId, { label: Text; filterOptions?: { label: Text; value: Filter["in"][number] }[] }>;
  /** An omitted sentence falls back to the link kind. */
  links: Record<LinkKind, { out?: Text; in?: Text; group?: Text }>;
  families?: { label: Text; types: TypeId[] }[];
  toReview?: { label: Text; type?: TypeId; states?: State[]; filters?: Filter[] }[];
  words?: Partial<Record<State, Text>>;
  reality?: { label: Text; values: { id: string; label: Text }[] };
  views: ViewRef[];
}

export interface ViewRef { id: ViewId; label: Text; edit?: boolean }
export interface Gap {
  reason: "not-found" | "not-searched" | "not-supplied";
  question?: string;
  to?: string;
}
export interface Assertion<T> {
  value: T | null;
  state: State;
  evidence: EvidenceId[];
  rawState?: string;
  reality?: string;
  why?: Text;
  others?: Assertion<T>[];
  computed?: { formula: string; inputs: ObjectId[] };
  decision?: Decision;
  outOfDate?: Text;
  gap?: Gap;
}
export interface ObjectHead {
  id: ObjectId;
  types: TypeId[];
  name: string;
  state: State;
  rawState?: string;
  hint?: Text;
}
export type Field =
  | { value: FieldValue | null; inherited: true; assertion?: never }
  | { assertion: Assertion<FieldValue>; value?: never; inherited?: never };
export interface Link extends Assertion<ObjectHead> { id: LinkId }
export interface LinkGroup {
  id: GroupId;
  kind: LinkKind;
  direction: "out" | "in";
  otherType?: TypeId;
  count: number;
  objects?: number;
  byState: Partial<Record<State, number>>;
  hidden: number;
  first: Link[];
  next?: Cursor;
}
export interface ObjectRecord {
  head: ObjectHead;
  version: DataVersion;
  evidence?: EvidenceId[];
  fields: Record<FieldId, Field>;
  groups: LinkGroup[];
}
export interface Row { head: ObjectHead; cells: Record<FieldId | LinkKind, Field> }

export type Anchor = citation.CitationAnchor
  | { kind: "workbook-cell"; sheet: string; range: string }
  | { kind: "slide-shape"; slide: number; shape?: string; box?: [number, number, number, number] };
export type Precision = "zone" | "cell" | "shape" | "paragraph" | "page" | "document";
export type Evidence = {
  id: EvidenceId;
  place?: Text;
  precision: Precision;
} & (
  | { excerpt: "included"; citation?: citation.ResolvedCitation }
  | { excerpt: "from-host" | "withheld"; citation?: never }
);
export interface Passage {
  citation: citation.ResolvedCitation;
  source: citation.SourcePayload | citation.SourceUnavailable;
}

export interface SearchQuery {
  text: string;
  types?: TypeId[];
  states?: State[];
  /** Use the same field predicates as a table for review searches spanning types. */
  filters?: Filter[];
}
export interface TableQuery {
  type: TypeId;
  columns: (FieldId | LinkKind)[];
  sort?: Sort;
  filters?: Filter[];
}
export interface NeighboursQuery {
  id: ObjectId;
  group: GroupId;
  state?: State;
  text?: string;
  hidden?: true;
}
export interface StudioDataSource {
  open(signal?: AbortSignal): Promise<Start>;
  search(query: SearchQuery, page?: PageRequest, signal?: AbortSignal): Promise<Page<ObjectHead>>;
  table(query: TableQuery, page?: PageRequest, signal?: AbortSignal): Promise<Page<Row>>;
  read(id: ObjectId, signal?: AbortSignal): Promise<ObjectRecord>;
  neighbours(query: NeighboursQuery, page?: PageRequest, signal?: AbortSignal): Promise<Page<Link>>;
  evidence(ids: EvidenceId[], signal?: AbortSignal): Promise<Evidence[]>;
  passage(id: EvidenceId, signal?: AbortSignal): Promise<Passage>;
  view?(id: ViewId, focus: ObjectId, signal?: AbortSignal): Promise<ViewData>;
  close?(): void;
}
export interface Start {
  schema: string;
  version: DataVersion;
  made: StudioDate;
  kind: "service" | "local";
  audience: Text;
  types: Record<TypeId, Count>;
  links: Record<LinkKind, Count>;
  can: { fullText: boolean; filters: FieldId[]; passages: boolean };
  leftOut: Text[];
}
export interface PageRequest {
  size?: number;
  after?: Cursor;
  /** Pin the first or subsequent page to the version the host already read. */
  version?: DataVersion;
}
export interface Page<T> { version: DataVersion; items: T[]; total: Count; next?: Cursor }
export interface Count { value: number; exact: boolean }

/** A future view supplies its own data shape. */
export interface ViewData<Data = unknown> { version: DataVersion; data: Data }
export interface EditTarget { view: ViewId; object?: ObjectId; version: DataVersion }
export interface StudioEditor<Capability> {
  offer(target: EditTarget, signal?: AbortSignal): Promise<Capability | null>;
}
export type StudioAction = "open-source" | "comment" | "decide" | "correct" | "edit" | "export";
export type StudioRight = "allowed" | "hidden" | { refused: Text };
export type StudioCan = (action: StudioAction, object: ObjectId) => StudioRight;

type IntentTarget = { version: DataVersion } & ({ object: ObjectId; link?: LinkId } | { link: LinkId });
type EditEventTarget = EditTarget & { object: ObjectId };
export type NavigatorIntent<Change = unknown> =
  | (IntentTarget & { type: "open-object" | "project" | "comment" | "correct" | "export" })
  | (IntentTarget & { type: "open-group"; group: GroupId })
  | (IntentTarget & { type: "open-source"; evidence: EvidenceId })
  | (IntentTarget & { type: "change-view"; view: ViewId })
  | (IntentTarget & { type: "decide"; readVersion: DataVersion; reason: string; evidence: EvidenceId[] })
  | (EditEventTarget & { type: "edit-start" })
  | (EditEventTarget & { type: "edit-change"; change: Change; scope: "drawing" | "model" })
  | (EditEventTarget & { type: "edit-end"; reason: string; unsaved: boolean })
  | (EditEventTarget & { type: "edit-error"; code: string; message: Text });
