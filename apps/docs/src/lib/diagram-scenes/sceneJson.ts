/**
 * Small builders shared by the family scenes of the diagram pages.
 *
 * Every family scene is authored here rather than imported from a package
 * fixture: the pages show what the design system renders, and a test fixture
 * is free to change shape between lots. Nothing here knows about a profile:
 * the ids, types and attributes stay the caller's words.
 */

/** A `text` attribute value. */
export const t = (value: string) => ({ kind: "text" as const, value });

/** An `enum` attribute value. */
export const e = (value: string) => ({ kind: "enum" as const, value });

/** A `quantity` attribute value, in the profile's own unit. */
export const q = (value: number, unit = "unit") => ({ kind: "quantity" as const, value, unit });

/** Aboolean attribute value. */
export const b = (value: boolean) => ({ kind: "boolean" as const, value });

/** A `reference` attribute value. */
export const r = (value: string) => ({ kind: "reference" as const, value });

/** The relation endpoints, in the profile's declared roles. */
export const ends = (...pairs: readonly (readonly [string, string])[]) =>
  pairs.map(([role, target]) => ({ role, target }));
