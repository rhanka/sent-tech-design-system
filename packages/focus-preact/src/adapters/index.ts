/**
 * The adapter registry.
 *
 * The set is closed on purpose: a contract in the snapshot with no adapter here
 * is refused by the generator, so the document and the runtime can never
 * disagree about which components this build can render.
 */

import { cardAdapter } from "./card.js";
import { dataTableAdapter } from "./data-table.js";
import { tabsAdapter } from "./tabs.js";
import { tagAdapter } from "./tag.js";
import { tileAdapter } from "./tile.js";
import type { FocusAdapter } from "./types.js";

const ALL: readonly FocusAdapter[] = [cardAdapter, tagAdapter, tileAdapter, dataTableAdapter, tabsAdapter];

export const ADAPTERS: ReadonlyMap<string, FocusAdapter> = new Map(ALL.map((adapter) => [adapter.component, adapter] as const));

export const ADAPTER_NAMES: readonly string[] = ALL.map((adapter) => adapter.component);

/**
 * Adapter module per component. The standalone builder generates a client entry
 * that imports exactly these, which is what makes selective bundling real
 * rather than a comment: unused adapters are not in the artifact at all.
 */
export const ADAPTER_MODULES: { readonly [component: string]: string } = {
  Card: "src/adapters/card.ts",
  DataTable: "src/adapters/data-table.ts",
  Tabs: "src/adapters/tabs.ts",
  Tag: "src/adapters/tag.ts",
  Tile: "src/adapters/tile.ts",
};

/**
 * DS module per component: the implementation an adapter digest must cover
 * (spec §2.2, "the trusted adapter and its implementation dependencies").
 *
 * WHY THE TABLE IS HERE
 * An adapter receives its DS component through the render context; it does not
 * import it, so the pairing cannot be read off the import graph. Keeping it
 * next to `ADAPTER_MODULES` means the generator, the exporter and the closure
 * verifier all answer `component -> implementation` from one place, and a
 * missing entry is a build error rather than a silently narrower digest.
 */
export const ADAPTER_DS_MODULES: { readonly [component: string]: string } = {
  Card: "Card.tsx",
  DataTable: "DataTable.tsx",
  Tabs: "Tabs.tsx",
  Tag: "Tag.tsx",
  Tile: "Tile.tsx",
};

export function dsModuleOf(component: string): string {
  const module = ADAPTER_DS_MODULES[component];
  if (module === undefined) throw new Error(`no DS module is declared for ${component}`);
  return module;
}

/** Components whose own render needs the client runtime. */
export const INTERACTIVE_COMPONENTS: readonly string[] = ALL.filter((adapter) => adapter.interactive).map(
  (adapter) => adapter.component,
);

export function adapterFor(component: string): FocusAdapter | undefined {
  return ADAPTERS.get(component);
}
