/**
 * Project view manifest (M1.2).
 *
 * The DS view head is a compare-and-swap manifest: it pairs the immutable
 * binding digest (the bootstrap identity digest in M1), the retained-view
 * digest and the placement-value digest, plus its head sequence. A drag
 * advances this head with new geometry and locks while reusing the accepted
 * binding digest. No DOM, no dependency.
 */

import type { DocumentRef } from "./refs.js";
import { sha256Hex } from "./sha256.js";
import type { DiagramPlacement } from "./diagram-placement.js";
import type { ViewDocument } from "./view.js";

export interface BootstrapIdentity {
  readonly documentId: DocumentRef;
  readonly viewId: string;
  readonly family: "archimate";
  readonly viewSchema: "ds:diagram-view-schema/3";
  readonly presentationSchema: "diagram-presentation/1" | "ds:diagram-presentation/2";
}

export function createBootstrapIdentity(input: {
  readonly documentId: DocumentRef;
  readonly viewId: string;
}): BootstrapIdentity {
  return {
    documentId: input.documentId,
    viewId: input.viewId,
    family: "archimate",
    viewSchema: "ds:diagram-view-schema/3",
    presentationSchema: "diagram-presentation/1",
  };
}

/** Canonical digest of the bootstrap identity (the M1 binding stand-in). */
export function bootstrapDigestOf(identity: BootstrapIdentity): string {
  return sha256Hex(JSON.stringify(identity));
}

export interface ProjectViewHead {
  readonly bootstrapDigest: string;
  readonly retainedViewDigest: string;
  readonly placementDigest: string;
  readonly sequence: number;
}

function digestOf(value: unknown): string {
  return sha256Hex(JSON.stringify(value));
}

/** First head for a retained view and its placement. */
export function createViewHead(input: {
  readonly bootstrap: BootstrapIdentity;
  readonly view: ViewDocument;
  readonly placement: DiagramPlacement;
}): ProjectViewHead {
  return {
    bootstrapDigest: bootstrapDigestOf(input.bootstrap),
    retainedViewDigest: digestOf(input.view),
    placementDigest: digestOf(input.placement),
    sequence: 0,
  };
}

/**
 * Advance the head after a DS-only edit (move, pin, reflow): the binding
 * digest is reused, the new geometry replaces the old. A stale base refuses
 * so a reflow never silently overwrites a racing pin.
 */
export function advanceViewHead(input: {
  readonly current: ProjectViewHead;
  readonly expectedDigest: string;
  readonly view: ViewDocument;
  readonly placement: DiagramPlacement;
}): { readonly head: ProjectViewHead; readonly digest: string } {
  const seen = digestOf(input.current);
  if (seen !== input.expectedDigest) {
    throw new Error("project-view-manifest: stale base");
  }
  const head: ProjectViewHead = {
    bootstrapDigest: input.current.bootstrapDigest,
    retainedViewDigest: digestOf(input.view),
    placementDigest: digestOf(input.placement),
    sequence: input.current.sequence + 1,
  };
  return { head, digest: digestOf(head) };
}
