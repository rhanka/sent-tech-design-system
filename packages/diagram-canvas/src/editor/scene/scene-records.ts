/**
 * Stable scene records over the measured `SceneModel` (Stage 1 / G03).
 *
 * Gives every painted element — node bodies, container toggles, connector
 * cutouts, edge shafts, edge heads (including shared heads), labels (even
 * multiple labels on the same occurrence), and badges — a deterministic,
 * collision-free `id`, world `bounds`, explicit `paintOrder`, and optional
 * shared-terminal metadata so recorders and hit-testers can distinguish every
 * part unambiguously without mutating `SceneModel`.
 */

import { occurrenceRef, type OccurrenceRef, type ViewRef } from "@sentropic/diagram-core";
import type { SceneModel } from "../../presentation/diagramSceneModel.js";
import type { Rect, Vec2 } from "../../transform.js";
import {
  EDITOR_SCENE_SCHEMA,
  type EditorSceneProjection,
  type EditorSceneSubpart,
  type EditorSceneSubpartKind,
} from "../core/contracts.js";

export { EDITOR_SCENE_SCHEMA };

export interface EditorSceneRecord {
  readonly id: string;
  readonly occurrence: OccurrenceRef;
  readonly kind: EditorSceneSubpartKind;
  readonly paintOrder: number;
  readonly bounds: Rect;
  readonly accessibleName?: string;
  readonly points?: readonly Vec2[];
  readonly lines?: readonly string[];
  readonly sharedCarrier?: string;
  readonly sharedHeadKey?: string;
  readonly path?: string;
}

export interface EditorDetailedSceneProjection extends EditorSceneProjection {
  readonly records: readonly EditorSceneRecord[];
}

function uniqueIdAllocator() {
  const seen = new Map<string, number>();
  return (base: string): string => {
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}#${count}`;
  };
}

function boundsOfPoints(points: readonly Vec2[]): Rect {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function headTerminalKey(tip: Vec2, box: Rect): string {
  const fmt = (n: number) => String(Number(n.toPrecision(10)));
  return `head@${fmt(tip.x)},${fmt(tip.y)}:${fmt(box.x)},${fmt(box.y)},${fmt(box.width)},${fmt(box.height)}`;
}

/**
 * Project an immutable `SceneModel` into a deterministic
 * `EditorDetailedSceneProjection` with unique IDs and explicit paint order
 * across nodes, toggles, cutouts, shafts, heads, labels, and badges.
 */
export function buildSceneProjection(input: {
  readonly viewId: ViewRef;
  readonly scene: SceneModel;
}): EditorDetailedSceneProjection {
  const { viewId, scene } = input;
  const allocate = uniqueIdAllocator();
  const records: EditorSceneRecord[] = [];
  const subparts: EditorSceneSubpart[] = [];
  let paintOrder = 0;

  const push = (record: Omit<EditorSceneRecord, "paintOrder">): void => {
    const full: EditorSceneRecord = { ...record, paintOrder };
    paintOrder += 1;
    records.push(full);
    subparts.push({
      id: full.id,
      occurrence: full.occurrence,
      kind: full.kind,
      bounds: full.bounds,
      ...(full.accessibleName === undefined ? {} : { accessibleName: full.accessibleName }),
    });
  };

  // Pre-count labels per occurrence so repeated labels are always indexed deterministically (#0, #1, ...).
  const labelTotals = new Map<string, number>();
  for (const label of scene.labels) {
    labelTotals.set(label.occurrence, (labelTotals.get(label.occurrence) ?? 0) + 1);
  }
  const labelSeen = new Map<string, number>();

  // 1. Nodes (and toggle handles for expandable containers).
  for (const node of scene.nodes) {
    const title = node.presentation?.text?.title ?? node.text;
    const accessibleName = title || node.occurrence;
    push({
      id: allocate(`body:${node.occurrence}`),
      occurrence: node.occurrence,
      kind: "body",
      bounds: { ...node.rect },
      accessibleName,
    });
    if (node.kind === "zone") {
      const toggleSize = 24;
      push({
        id: allocate(`toggle:${node.occurrence}`),
        occurrence: node.occurrence,
        kind: "toggle",
        bounds: {
          x: node.rect.x + node.rect.width - toggleSize - 4,
          y: node.rect.y + 4,
          width: toggleSize,
          height: toggleSize,
        },
        accessibleName: `${node.collapsed ? "Expand" : "Collapse"} ${accessibleName}`,
      });
    }
  }

  // 2. Connector cutouts (always distinct stable IDs by paint-order index).
  for (let i = 0; i < scene.connectorCutouts.length; i += 1) {
    const rect = scene.connectorCutouts[i]!;
    push({
      id: allocate(`cutout:${i}`),
      occurrence: occurrenceRef(`cutout-${i}`),
      kind: "cutout",
      bounds: { ...rect },
    });
  }

  // 3. Edge shafts.
  for (const edge of scene.edges) {
    const points = edge.points.map((p) => ({ x: p.x, y: p.y }));
    push({
      id: allocate(`shaft:${edge.occurrence}`),
      occurrence: edge.occurrence,
      kind: "shaft",
      bounds: boundsOfPoints(points),
      points,
      ...(edge.combCarrier === undefined ? {} : { sharedCarrier: edge.combCarrier }),
    });
  }

  // 4. Edge heads (distinct ID per edge occurrence; sharedHeadKey links coinciding terminals).
  for (const edge of scene.edges) {
    if (edge.head === undefined) continue;
    push({
      id: allocate(`head:${edge.occurrence}`),
      occurrence: edge.occurrence,
      kind: "head",
      bounds: { ...edge.head.box },
      path: edge.head.path,
      sharedHeadKey: headTerminalKey(edge.head.tip, edge.head.box),
      ...(edge.combCarrier === undefined ? {} : { sharedCarrier: edge.combCarrier }),
    });
  }

  // 5. Labels (explicitly disambiguated when multiple labels share an occurrence).
  for (const label of scene.labels) {
    const total = labelTotals.get(label.occurrence) ?? 1;
    const index = labelSeen.get(label.occurrence) ?? 0;
    labelSeen.set(label.occurrence, index + 1);
    const baseId = total > 1 ? `label:${label.occurrence}#${index}` : `label:${label.occurrence}`;
    const lines = [...label.lines];
    const accessibleName = label.title ?? lines.join(" ");
    push({
      id: allocate(baseId),
      occurrence: label.occurrence,
      kind: "label",
      bounds: { ...label.box },
      lines,
      ...(accessibleName ? { accessibleName } : {}),
    });
  }

  // 6. Badges.
  for (const badge of scene.badges) {
    push({
      id: allocate(`badge:${badge.id}`),
      occurrence: badge.occurrence,
      kind: "handle",
      bounds: { ...badge.box },
      accessibleName: badge.text,
    });
  }

  return {
    schema: EDITOR_SCENE_SCHEMA,
    viewId,
    scene,
    subparts,
    records,
  };
}
