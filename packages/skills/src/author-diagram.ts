/**
 * `authorDiagram` — the design-system authoring skill leaf (M1.3).
 *
 * The skill produces the Engram graph and view options (owner Q11): it asks
 * Engram for source identities and frozen evidence, chooses views to answer
 * the question, and proposes a document (or patch), binding, placement
 * options and diagnostics. DS functions render each diagram type from that
 * Engram graph.
 *
 * M1 injects a fixture port that returns the EG0 data or its refusal; a
 * live host implements the same interface over Engram MCP (`get_node`,
 * `query_graph`, `get_neighbors`) and `checkArchi`/`buildArchiSourceView`.
 * A missing required binding waits for Engram: the result stays a draft.
 *
 * Layering deviation (gate `scripts/verify-layering.test.mjs` + workflow
 * `skills-publish.yml`, REVIEW-carbon P1): this leaf stays dependency-free
 * and browser-safe — it imports nothing, not even `@sentropic/diagram-core`
 * — so the Skills browser subpath never pulls `node:fs`/`jsdom`. Raw-byte
 * hash verification lives in the diagram-core M1.1 loader, which the host
 * runs before bytes reach this port.
 *
 * Port contract: the leaf trusts its bytes, so an unverified host would let
 * an altered `valid.json` through. Every host must run the loader-equivalent
 * hash-before-parse gate first — the `design diagram` CLI does it with
 * `node:crypto` (`checkArchimateM1FixtureBytes`, byte-identical SHA-256),
 * the Docs route by loading through `loadArchimateM1Fixture` itself.
 * The application-layer hues below must stay identical to
 * `ARCHIMATE_LAYER_HUES.application` in
 * `diagram-canvas/src/presentation/archimate-symbols.ts`: the leaf cannot
 * import that module, so the pinned M1 specimen (`ARCHIMATE_M1_SPECIMEN`)
 * and its tests own the shared values.
 */

export const AUTHOR_DIAGRAM_SUBPATH = "./author-diagram" as const;

export type AuthorDiagramFamily = "archimate";

export interface AuthorDiagramViewOptions {
  readonly viewId?: string;
  readonly layoutMode?: "auto" | "manual";
  /** Occurrence refs the caller pins; rendering keeps them, autolayout moves the rest. */
  readonly pins?: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
}

/** Fixture port (M1): the EG0 bytes, or a refusal carrying its diagnostic. */
export interface AuthorDiagramFixturePort {
  readonly manifestBytes: string;
  readonly validBytes: string;
  readonly refusedBytes?: string;
}

export interface AuthorDiagramInput {
  readonly question: string;
  readonly family: string;
  readonly viewOptions?: AuthorDiagramViewOptions;
}

export interface AuthorDiagramAccepted {
  readonly status: "accepted";
  readonly documentId: string;
  readonly revision: number;
  readonly viewId: string;
  readonly draw: {
    readonly entities: readonly string[];
    readonly grouping: { readonly group: string; readonly member: string };
    readonly association: { readonly relation: string; readonly source: string; readonly target: string };
  };
  readonly placement: {
    readonly layoutMode: "auto" | "manual";
    readonly locks: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
  };
  readonly colours: { readonly applicationLayer: { readonly light: string; readonly dark: string } };
  readonly eg0: "synthetic-standin";
}

export interface AuthorDiagramRefused {
  readonly status: "refused" | "draft";
  readonly diagnostics: readonly { readonly code: string; readonly ref?: string; readonly message: string }[];
}

export type AuthorDiagramResult = AuthorDiagramAccepted | AuthorDiagramRefused;

interface FixtureEnvelope {
  readonly document: {
    readonly documentId: string;
    readonly revision: number;
    readonly profileRefs: readonly string[];
    readonly entities: Readonly<Record<string, { readonly id: string }>>;
    readonly relations: Readonly<
      Record<string, { readonly id: string; readonly type: string; readonly endpoints: readonly { readonly role: string; readonly target: string }[] }>
    >;
  };
}

function parseEnvelope(label: string, bytes: string): FixtureEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes);
  } catch {
    throw diagnostic(`invalid-json:${label}`, undefined, `${label} is not JSON`);
  }
  const envelope = parsed as Partial<FixtureEnvelope>;
  if (typeof envelope.document !== "object" || envelope.document === null) {
    throw diagnostic("missing-document", undefined, `${label} carries no document`);
  }
  return envelope as FixtureEnvelope;
}

function diagnostic(code: string, ref: string | undefined, message: string): { readonly code: string; readonly ref?: string; readonly message: string } {
  return ref === undefined ? { code, message } : { code, ref, message };
}

/**
 * Answer one scheduling question from the injected fixture port. Unknown
 * entity or occurrence refs refuse with an unresolved-ref diagnostic; a
 * family other than ArchiMate stays a draft for its own author.
 */
export function authorDiagram(input: AuthorDiagramInput, port: AuthorDiagramFixturePort): AuthorDiagramResult {
  if (input.question.trim().length === 0) {
    return { status: "refused", diagnostics: [diagnostic("empty-question", undefined, "a question is required")] };
  }
  if (input.family !== "archimate") {
    return {
      status: "draft",
      diagnostics: [diagnostic("family-not-covered", input.family, `${input.family} waits for its own family author`)],
    };
  }
  let manifest: { fixture?: unknown; profile?: { id?: unknown; version?: unknown } };
  try {
    manifest = JSON.parse(port.manifestBytes);
  } catch {
    return { status: "refused", diagnostics: [diagnostic("invalid-manifest", undefined, "the fixture manifest is not JSON")] };
  }
  if (manifest.fixture !== "archimate-m1" || manifest.profile?.id !== "archimate@2" || manifest.profile?.version !== 2) {
    return { status: "refused", diagnostics: [diagnostic("manifest-mismatch", undefined, "the fixture manifest names another profile")] };
  }
  let envelope: FixtureEnvelope;
  try {
    envelope = parseEnvelope("valid.json", port.validBytes);
  } catch (error) {
    const item = error as { code?: string; message?: string };
    return { status: "refused", diagnostics: [diagnostic(item.code ?? "invalid-fixture", undefined, item.message ?? "unreadable fixture")] };
  }
  const document = envelope.document;
  if (document.profileRefs.includes("archimate@2") === false) {
    return { status: "refused", diagnostics: [diagnostic("profile-mismatch", undefined, "the fixture answers another profile")] };
  }
  const grouping = Object.values(document.relations).find((relation) => relation.type === "groupingContainment");
  const association = Object.values(document.relations).find((relation) => relation.type === "association");
  if (grouping === undefined || association === undefined) {
    return { status: "refused", diagnostics: [diagnostic("missing-construct", undefined, "the fixture misses its grouping or association")] };
  }
  const locks: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const [occurrence, point] of Object.entries(input.viewOptions?.pins ?? {})) {
    const entity = occurrence.replace(/^occurrence:/, "entity:");
    if (document.entities[entity] === undefined && document.entities[occurrence] === undefined) {
      return { status: "refused", diagnostics: [diagnostic("unresolved-ref", occurrence, `unknown occurrence ${occurrence}`)] };
    }
    locks[occurrence] = point;
  }
  const child = grouping.endpoints.find((end) => end.role === "child")?.target ?? "";
  const parent = grouping.endpoints.find((end) => end.role === "parent")?.target ?? "";
  const source = association.endpoints.find((end) => end.role === "source")?.target ?? "";
  const target = association.endpoints.find((end) => end.role === "target")?.target ?? "";
  return {
    status: "accepted",
    documentId: document.documentId,
    revision: document.revision,
    viewId: input.viewOptions?.viewId ?? "view:scheduling-exposure",
    draw: {
      entities: Object.keys(document.entities),
      grouping: { group: parent, member: child },
      association: { relation: association.id, source, target },
    },
    placement: { layoutMode: input.viewOptions?.layoutMode ?? "auto", locks },
    colours: { applicationLayer: { light: "#4d7dd1", dark: "#7ba3e0" } },
    eg0: "synthetic-standin",
  };
}
