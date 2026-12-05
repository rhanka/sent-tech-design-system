/**
 * The anonymised `erd@1` scene the ERD page mounts: four tables of a made-up
 * order system, their primary and foreign keys, and three relationships with
 * their cardinalities and role labels.
 *
 * The scene is authored here, not imported from the package fixtures: those
 * carry the owner's own schemas, and a family page shows the family, not a
 * client model. Every table is a square card with the left accent and the
 * PK/FK/UK chips the ERD card renderer paints, and each table folds.
 */
import type { OccurrenceRef } from "@sentropic/diagram-core";
import { CURRENT_SCHEMA_VERSION, occurrenceRef } from "@sentropic/diagram-core";
import type { SceneDocument } from "@sentropic/design-system-svelte";
import { b, e, ends, q, r, t } from "./sceneJson";

const PROFILE = "erd@1";

/** One table: its name, and its columns in display order. */
interface Table {
  readonly id: string;
  readonly title: string;
  readonly columns: readonly Column[];
}

/** One column; `fk` points at the `table.column` it references. */
interface Column {
  readonly name: string;
  readonly type: string;
  readonly pk?: boolean;
  readonly nullable?: boolean;
  readonly fk?: string;
}

const TABLES: readonly Table[] = [
  {
    id: "customer",
    title: "customer",
    columns: [
      { name: "id", type: "uuid", pk: true },
      { name: "email", type: "citext" },
      { name: "display_name", type: "text", nullable: true },
      { name: "created_at", type: "timestamptz" }
    ]
  },
  {
    id: "order",
    title: "order",
    columns: [
      { name: "id", type: "uuid", pk: true },
      { name: "customer_id", type: "uuid", fk: "customer.id" },
      { name: "status", type: "order_status" },
      { name: "placed_at", type: "timestamptz" },
      { name: "total_cents", type: "integer" }
    ]
  },
  {
    id: "order-line",
    title: "order_line",
    columns: [
      { name: "id", type: "uuid", pk: true },
      { name: "order_id", type: "uuid", fk: "order.id" },
      { name: "product_id", type: "uuid", fk: "product.id" },
      { name: "quantity", type: "integer" },
      { name: "unit_price_cents", type: "integer" }
    ]
  },
  {
    id: "product",
    title: "product",
    columns: [
      { name: "id", type: "uuid", pk: true },
      { name: "sku", type: "text" },
      { name: "label", type: "text" },
      { name: "archived", type: "boolean" }
    ]
  }
];

/** One relationship of the model, ends included. */
interface Relationship {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly fromCardinality: "1" | "0..1" | "1..n" | "0..n";
  readonly toCardinality: "1" | "0..1" | "1..n" | "0..n";
  readonly fromRole: string;
  readonly toRole: string;
}

const RELATIONSHIPS: readonly Relationship[] = [
  {
    id: "customer-orders",
    name: "places",
    label: "passe",
    from: "customer.id",
    to: "order.customer_id",
    fromCardinality: "1",
    toCardinality: "0..n",
    fromRole: "client",
    toRole: "commandes"
  },
  {
    id: "order-lines",
    name: "contains",
    label: "contient",
    from: "order.id",
    to: "order-line.order_id",
    fromCardinality: "1",
    toCardinality: "1..n",
    fromRole: "commande",
    toRole: "lignes"
  },
  {
    id: "product-lines",
    name: "appears-in",
    label: "figure dans",
    from: "product.id",
    to: "order-line.product_id",
    fromCardinality: "1",
    toCardinality: "0..n",
    fromRole: "produit",
    toRole: "lignes"
  }
];

const fieldId = (path: string): string => `port:erd-${path.replace(".", "-")}`;

export const erdDocument = {
  documentId: "document:diagram-erd",
  schemaVersion: CURRENT_SCHEMA_VERSION,
  revision: 1,
  profileRefs: [PROFILE],
  typeDefinitions: {},
  entities: Object.fromEntries(
    TABLES.map((table) => [
      `entity:erd-${table.id}`,
      {
        id: `entity:erd-${table.id}`,
        profile: PROFILE,
        type: "entity",
        attributes: { name: t(table.title) }
      }
    ])
  ),
  ports: Object.fromEntries(
    TABLES.flatMap((table) =>
      table.columns.map((column, ordinal) => [
        fieldId(`${table.id}.${column.name}`),
        {
          id: fieldId(`${table.id}.${column.name}`),
          profile: PROFILE,
          type: "field",
          owner: `entity:erd-${table.id}`,
          name: column.name,
          direction: "inout",
          attributes: {
            dataType: t(column.type),
            pk: b(column.pk === true),
            nullable: b(column.nullable === true),
            ordinal: q(ordinal, "index"),
            ...(column.fk === undefined ? {} : { fk: r(fieldId(column.fk)) })
          }
        }
      ])
    )
  ),
  relations: Object.fromEntries(
    RELATIONSHIPS.map((relation) => [
      `relation:erd-${relation.id}`,
      {
        id: `relation:erd-${relation.id}`,
        profile: PROFILE,
        type: "relationship",
        endpoints: ends(["from", fieldId(relation.from)], ["to", fieldId(relation.to)]),
        attributes: {
          name: t(relation.name),
          label: t(relation.label),
          fromCardinality: e(relation.fromCardinality),
          toCardinality: e(relation.toCardinality),
          fromRole: t(relation.fromRole),
          toRole: t(relation.toRole)
        }
      }
    ])
  ),
  resources: {},
  extensions: []
} as unknown as SceneDocument;

/** Every table of the scene, as the occurrence ids a fold puts away. */
export const erdTables: readonly OccurrenceRef[] = TABLES.map((table) => occurrenceRef(`e.erd-${table.id}`));

/** How the page names each relationship in its captions and its log lines. */
export const erdRelationshipLabels: Readonly<Record<string, string>> = Object.fromEntries(
  RELATIONSHIPS.map((relation) => [`relation:erd-${relation.id}`, `${relation.fromRole} → ${relation.toRole}`])
);
