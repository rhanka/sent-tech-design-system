import type { Id, Snapshot } from "./index.js";
import { drawingOf } from "./heads.js";
import type { Project, PlanOptions, Json } from "./index.js";
import { limits, sorted } from "./batch.js";

export type Capability = { allowed: true } | { allowed: false; code: string; recovery: string };

export type Intent = { op: string; targets: readonly Id[]; field?: string };

export interface FamilyCapabilities {
  check(snapshot: Snapshot, intent: Intent, selection: readonly Id[]): Capability;
}

export function snapshot(p: Project, options: PlanOptions, withRoutes = false): Snapshot {
  const id = p.viewId,
    doc = p.model.document;
  const entries = {
    ...doc.entities,
    ...doc.relations,
    ...p.retained[id]?.entityOccurrences,
    ...p.retained[id]?.relationOccurrences,
  };
  const targets = sorted(Object.keys(entries));
  const routes = withRoutes && options.routes && !p.scene ? options.routes(drawingOf(p)) : undefined;
  const facts = targets.map(
    (key) =>
      ({
        ref: key,
        fact: entries[key],
        lock: p.placement[id]?.locks[key] ?? null,
        glue: p.constraints[id]?.glue[key] ?? null,
        route: routes?.[key] ?? null,
        member: p.constraints[id]?.members.some((ref) => ref === key) ?? false,
      }) as unknown as Json,
  );
  const result: Snapshot = {
    documentId: p.documentId,
    viewId: id,
    base: p.base,
    profile: doc.profileRefs[0]!,
    sourceRevision: p.manifest.sourceRevision,
    extensions: options.extension ? [options.extension.id] : [],
    facts,
    targets,
    limits,
    busy: false,
    truncated: false,
    nextCursor: null,
    capabilities: {},
  };
  const tags = p.scene
    ? ["test", "addEntity", "connect", "setAttribute", ...(options.extension?.tags ?? [])]
    : ["test", "connect", "layout", "move", "unpin", "group", "ungroup"];
  result.capabilities = Object.fromEntries(
    tags.map((op) => [op, options.capabilities.check(result, { op, targets: [] }, [])]),
  );
  return result;
}
