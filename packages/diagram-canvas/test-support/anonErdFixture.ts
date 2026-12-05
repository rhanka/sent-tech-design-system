import type { EngramErdScene } from "@sentropic/diagram-core";

/**
 * Anonymised `erd@1` acceptance scene: the SHAPE of a real lot model (a hub
 * entity carrying a self reference and several foreign keys, reference tables
 * with a single key, tables that mix keyed and unkeyed rows, and one
 * many-to-many relation), written with generic table and field names.
 *
 * It exists so the ERD rendering defects the owner reported on a client
 * diagram stay reproducible without any client vocabulary in this repository:
 *
 * - `Record Main` carries the hub shape: twelve rows, only two of which are
 *   keyed in the middle of the table (a foreign key, then a `PK/FK/UK` row),
 *   and a self reference (`previous main reference` → its own identifier).
 * - `Record A` and `Record E` show keyed and unkeyed rows interleaved, so a key
 *   gutter that is always reserved paints empty room on most rows.
 * - `Record B/C/D` are two-row reference tables.
 * - `funded by` is the many-to-many relation, drawn through an association.
 */
export const ANON_ERD_SCENE: EngramErdScene = {
  id: 'anon:erd-quality@1',
  container: 'record',
  classes: [
    {
      name: 'Record A',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'source link', type: 'text', pk: false, fk: null, nullable: false },
        { name: 'body', type: 'text', pk: false, fk: null, nullable: false },
        { name: 'body length sufficient', type: 'boolean', pk: false, fk: null, nullable: false },
        { name: 'publisher', type: 'string', pk: false, fk: null, nullable: false },
        { name: 'published on', type: 'date', pk: false, fk: null, nullable: true },
        { name: 'language tag', type: 'string', pk: false, fk: null, nullable: true },
      ],
    },
    {
      name: 'Record B',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'display name', type: 'text', pk: false, fk: null, nullable: false },
      ],
    },
    {
      name: 'Record C',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'display name', type: 'text', pk: false, fk: null, nullable: false },
      ],
    },
    {
      name: 'Record D',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'display name', type: 'text', pk: false, fk: null, nullable: false },
      ],
    },
    {
      name: 'Record Main',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'record a reference', type: 'string', pk: false, fk: { class: 'Record A', field: 'record identifier' }, nullable: false },
        { name: 'record b reference', type: 'string', pk: false, fk: { class: 'Record B', field: 'record identifier' }, nullable: false },
        { name: 'category code', type: 'enum:category_code', pk: false, fk: null, nullable: false },
        { name: 'effective month', type: 'date', pk: false, fk: null, nullable: true },
        { name: 'amount value', type: 'decimal(18,2)', pk: false, fk: null, nullable: true },
        { name: 'round label', type: 'string', pk: false, fk: null, nullable: true },
        { name: 'valuation value', type: 'decimal(18,2)', pk: false, fk: null, nullable: true },
        { name: 'record c reference', type: 'string', pk: false, fk: { class: 'Record C', field: 'record identifier' }, nullable: true },
        { name: 'previous main reference', type: 'string', pk: false, fk: { class: 'Record Main', field: 'record identifier' }, nullable: true },
        { name: 'mention role', type: 'enum:mention_role', pk: false, fk: null, nullable: true },
        { name: 'entry origin', type: 'string', pk: false, fk: null, nullable: true },
      ],
    },
    {
      name: 'Record E',
      fields: [
        { name: 'record identifier', type: 'string', pk: true, fk: null, nullable: false },
        { name: 'record main reference', type: 'string', pk: false, fk: { class: 'Record Main', field: 'record identifier' }, nullable: false },
        { name: 'field name', type: 'enum:cited_field', pk: false, fk: null, nullable: false },
        { name: 'passage text', type: 'text', pk: false, fk: null, nullable: false },
        { name: 'start offset', type: 'int', pk: false, fk: null, nullable: false },
        { name: 'end offset', type: 'int', pk: false, fk: null, nullable: false },
      ],
    },
  ],
  relations: [
    { name: 'describedIn', roleLabel: 'described in', from: { class: 'Record Main', cardinality: '1' }, to: { class: 'Record A', cardinality: '0..n' } },
    { name: 'concerns', roleLabel: 'concerns', from: { class: 'Record Main', cardinality: '1' }, to: { class: 'Record B', cardinality: '0..n' } },
    { name: 'acquiredBy', roleLabel: 'acquired by', from: { class: 'Record Main', cardinality: '0..1' }, to: { class: 'Record C', cardinality: '0..n' } },
    { name: 'previousMain', roleLabel: 'previous main', from: { class: 'Record Main', cardinality: '1' }, to: { class: 'Record Main', cardinality: '0..1' } },
    { name: 'supports', roleLabel: 'supports', from: { class: 'Record E', cardinality: '1' }, to: { class: 'Record Main', cardinality: '0..n' } },
    { name: 'fundedBy', roleLabel: 'funded by', from: { class: 'Record Main', cardinality: '0..n' }, to: { class: 'Record D', cardinality: '0..n' } },
  ],
};
