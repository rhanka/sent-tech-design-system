import type { StudioDataset } from "../types.js";
import type { Evidence, StudioDataSource, StudioDate } from "./contract.js";
import { createLocalSource, type LocalGroup, type LocalObject } from "./local.js";

/** The legacy dataset has no snapshot date. */
export const unknownCopyDate = "1970-01-01T00:00:00.000Z";

export function fromDataset(dataset: StudioDataset, made: StudioDate = unknownCopyDate): StudioDataSource {
  const graph = dataset.graph ?? dataset.scene;
  const byId = new Map<string, LocalObject>();
  const evidence: Evidence[] = [];
  let sequence = 0;
  const newId = () => `dataset-${++sequence}`;
  for (const node of graph?.nodes ?? []) {
    if (byId.has(node.id)) continue;
    const passages = (node.references ?? []).map(reference => {
      const id = newId();
      const place = [reference.file, reference.page, reference.section].filter(value => value != null).join(" · ");
      evidence.push({
        id, ...(place && { place }), precision: reference.page === undefined ? "document" : "page",
        excerpt: "included",
        citation: {
          citationId: newId(), locatorKey: newId(), sourceId: null,
          locator: { source_file: reference.file, page: reference.page, section: reference.section },
          citedAnchor: reference.page !== undefined
            ? { kind: "pdf", page: reference.page, ...(reference.quote && { quote: { exact: reference.quote } }) }
            : reference.quote ? { kind: "text", quote: { exact: reference.quote } } : null,
          evidence: { grounding: "unverified" },
        },
      });
      return id;
    });
    byId.set(node.id, {
      head: { id: node.id, name: node.label ?? "Unknown", types: [node.type ?? "unknown"], state: "unknown" },
      fields: node.description === undefined ? {} : {
        description: { assertion: { value: node.description, state: "unknown", evidence: [] } },
      },
      evidence: passages, groups: [],
    });
  }

  const pending = new Map<LocalObject, Map<string, LocalGroup>>();
  function add(owner: LocalObject, other: LocalObject, direction: LocalGroup["direction"], kind: string, id: string) {
    const groups = pending.get(owner) ?? new Map<string, LocalGroup>();
    pending.set(owner, groups);
    const key = JSON.stringify([kind, direction]);
    const group = groups.get(key) ?? { id: newId(), kind, direction, links: [] };
    groups.set(key, group);
    group.links.push({ id, value: other.head.id, state: "unknown", evidence: [] });
  }
  for (const edge of graph?.edges ?? graph?.links ?? []) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) continue;
    const id = newId();
    add(from, to, "out", edge.relation ?? "unknown", id);
    add(to, from, "in", edge.relation ?? "unknown", id);
  }
  for (const [object, groups] of pending) {
    for (const group of groups.values()) {
      if (group.links.length <= 50) {
        object.groups.push(group);
        continue;
      }
      const split = new Map<string, LocalGroup>();
      for (const link of group.links) {
        const otherType = byId.get(link.value!)!.head.types[0]!;
        const part = split.get(otherType) ?? { ...group, id: newId(), otherType, links: [] };
        part.links.push(link);
        split.set(otherType, part);
      }
      object.groups.push(...split.values());
    }
  }
  return createLocalSource({
    schema: "studio-data/0", version: dataset.revision, made, audience: dataset.label,
    objects: [...byId.values()], filters: ["description"], evidence,
    leftOut: graph?.stats?.windowed || (dataset.corpusNodeCount ?? 0) > byId.size
      ? [{ fr: "Copie partielle", en: "Partial copy" }] : [],
  });
}
