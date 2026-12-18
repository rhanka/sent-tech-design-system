import type { ExplorerConversion } from "@sentropic/diagram-core";
import { buildExplorerTree } from "./explorer.js";
import type { ExplorerSourceGroup } from "./ontologyTypes.js";

interface Group extends ExplorerSourceGroup {
  children: Group[];
  entities: string[];
}

/** Preserve the converter's ownership decisions, even for recovered rows.
 * The directory includes optional and folded members regardless of paint. */
export function buildLineageTree(source: ExplorerConversion, ungrouped = "Ungrouped") {
  const { lanes = [], bands = [] } = source.document?.lineage ?? {};
  const group = (id:string, label:string, kind:Group["kind"]): Group =>
    ({ id, label, kind, children:[], entities:[] });
  const roots = lanes.map(l => group("lane-"+l.id,l.label,"lane"));
  const byLane = new Map(lanes.map((l,i) => [l.id,roots[i]!]));
  const byBand = new Map(bands.map(b => [b.id,group("band-"+b.id,b.label,"band")]));
  for (const b of bands) {
    const owner = b.parentBandId ? byBand.get(b.parentBandId) : byLane.get(b.laneId);
    owner?.children.push(byBand.get(b.id)!);
  }
  // Explicit buckets keep authored order even for integer-shaped ids.
  const missing = group("missing",ungrouped,"lane");
  const loose = new Map<string,Group>();
  for (const {entity,laneId} of source.inspector) {
    const lane = laneId && byLane.get(laneId);
    let parent = missing;
    if (lane) {
      if (entity.bandId) parent = byBand.get(entity.bandId)!;
      else {
        if (!loose.has(lane.id)) {
          const bucket = group("loose-"+lane.id,ungrouped,"band");
          loose.set(lane.id,bucket);
          lane.children.push(bucket);
        }
        parent = loose.get(lane.id)!;
      }
    }
    parent.entities.push(entity.id);
  }
  if (missing.entities.length) roots.push(missing);
  const entities = Object.fromEntries(source.inspector.map(({entity}) => {
    const {id,label,searchTerms = []} = entity;
    return [id,{id,label,searchTerms}];
  }));
  return buildExplorerTree({entities,lineage:roots},"lineage",{ungroupedLabel:ungrouped});
}
