import { readFileSync } from 'node:fs';
import type { EngramErdScene } from '@sentropic/diagram-core';

/**
 * Permanent ERD acceptance fixtures (ERD DESIGN-r2 §11.1).
 *
 * Both fixtures are anonymised: `erd-hub-12` reproduces the SHAPE of the
 * supplied hub model (12 entities, 86 fields, 20 relationships, one entity
 * carrying eleven incident endpoints, no field-level foreign key) with the
 * deterministic rename the owner authorised — entities `E01`..`E12`, generic
 * field vocabulary, and the placeholder datatype `unknown` instead of the
 * client type names. No client vocabulary is present, and the rename keeps the
 * word counts that drive wrapping, so the paint defects the fixtures reproduce
 * are the ones the client scene produced.
 *
 * `erd-core-4` is the permanent small scene: Party, Person, Organization and
 * Address, one primary key and one more field each, three labelled
 * relationships (`0..1`-`1` twice, `0..n`-`0..1` once).
 */
export type ErdFixtureName = 'erd-hub-12' | 'erd-core-4';

export const ERD_FIXTURE_NAMES: readonly ErdFixtureName[] = ['erd-hub-12', 'erd-core-4'];

/** Viewport widths the audit measures: the wide reading surface and the phone floor of the brief. */
export const ERD_AUDIT_WIDTHS = [992, 380] as const;

export interface ErdFixtureExpectation {
  readonly entities: number;
  readonly fields: number;
  readonly relations: number;
  /** The entity that carries the hub degree, and that degree. */
  readonly hub: string;
  readonly hubDegree: number;
  /** Relationships that repeat one identical pill text, and how many of them. */
  readonly repeatedLabel: string;
  readonly repeatedCount: number;
  /** Field-level foreign keys in the scene: none, which is what the hub model carries. */
  readonly fieldForeignKeys: number;
}

export const ERD_FIXTURE_EXPECTATIONS: Readonly<Record<ErdFixtureName, ErdFixtureExpectation>> = {
  'erd-hub-12': {
    entities: 12,
    fields: 86,
    relations: 20,
    hub: 'E01',
    hubDegree: 11,
    repeatedLabel: 'relates to',
    repeatedCount: 11,
    fieldForeignKeys: 0,
  },
  'erd-core-4': {
    entities: 4,
    fields: 8,
    relations: 3,
    hub: 'Party',
    hubDegree: 3,
    repeatedLabel: '',
    repeatedCount: 0,
    fieldForeignKeys: 0,
  },
};

export function loadErdFixture(name: ErdFixtureName): EngramErdScene {
  return JSON.parse(readFileSync(new URL(`../tests/fixtures/erd/${name}.json`, import.meta.url), 'utf8')) as EngramErdScene;
}

/** Endpoint degree of every entity, counting a self loop twice. */
export function erdDegrees(scene: EngramErdScene): Map<string, number> {
  const degrees = new Map<string, number>(scene.classes.map(entity => [entity.name, 0]));
  for (const relation of scene.relations)
    for (const end of [relation.from, relation.to])
      degrees.set(end.class, (degrees.get(end.class) ?? 0) + 1);
  return degrees;
}
