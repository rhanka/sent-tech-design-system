/**
 * A consumer proving the published declarations answer through the
 * per-component deep import, generic types included.
 *
 * Compiled by `tests/packaging/dist-consumable.test.mjs` with `tsc -p` (plain
 * `moduleResolution: bundler`, no schema pragma, no `paths` mapping), so the
 * only way these imports resolve is the package's own `exports` map.
 *
 * Every assertion here is type-level and negative where it can be: a
 * declaration that degraded to `any` would leave the `@ts-expect-error`
 * directives unused, which `tsc` reports as an error of its own.
 */
import Button from "@sentropic/design-system-svelte/Button.svelte";
import type { DataTableColumn } from "@sentropic/design-system-svelte/DataTable.svelte";
import type { ComponentProps } from "svelte";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
type Expect<T extends true> = T;

// The default export is typed, and its props come from the deep import rather
// than from the package barrel.
type ButtonVariant = ComponentProps<typeof Button>["variant"];
export type VariantIsTheDeclaredUnion = Expect<
  Equal<ButtonVariant, "primary" | "secondary" | "ghost" | "danger" | undefined>
>;
// @ts-expect-error `variant` is a closed union, not a string
export const wrongVariant: ComponentProps<typeof Button>["variant"] = "tertiary";

// A generic declaration carried by a component's `.svelte.d.ts`: the type
// parameter survives the deep import and still constrains its members.
export const column: DataTableColumn<{ id: string; count: number }> = {
  key: "count",
  label: "Count"
};
// @ts-expect-error `key` is a string
export const wrongKey: DataTableColumn = { key: 1, label: "Count" };

// The instantiated generic reaches the per-cell snippet: `cell` is
// `Snippet<[R, DataTableColumn<R>]>` for the row type given above.
export const cell: typeof column.cell = undefined;
