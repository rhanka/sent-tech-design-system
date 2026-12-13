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

/** Components whose own render needs the client runtime. */
export const INTERACTIVE_COMPONENTS: readonly string[] = ALL.filter((adapter) => adapter.interactive).map(
  (adapter) => adapter.component,
);

export function adapterFor(component: string): FocusAdapter | undefined {
  return ADAPTERS.get(component);
}
