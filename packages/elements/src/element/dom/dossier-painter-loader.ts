import {
  createProfilePainterBridge,
  hasProfilePainter,
  registerProfilePainter,
  type ProfilePainterBridge,
  type ProfilePainterKey,
  type ProfilePainterMap,
} from "@sentropic/diagram-canvas/profile-painters";
import { collectDossierProfilePainters } from "../../focus-diagrams/profile-painters.js";

type PainterFactory<K extends ProfilePainterKey> = (bridge: ProfilePainterBridge) => ProfilePainterMap[K];

type PainterFactoryMap = {
  [K in ProfilePainterKey]?: PainterFactory<K>;
};

const globalFactories = (): PainterFactoryMap | undefined =>
  (globalThis as { __stFocusPainterFactories?: PainterFactoryMap }).__stFocusPainterFactories;

let cachedBridge: ProfilePainterBridge | undefined;
function getBridge(): ProfilePainterBridge {
  cachedBridge ??= createProfilePainterBridge();
  return cachedBridge;
}

const inflight = new Map<ProfilePainterKey, Promise<void>>();

/**
 * Load a single profile painter chunk.
 *
 * - Standalone offline HTML embeds the needed painter `<script type="module">`
 *   tags before the base bundle, registering factories on
 *   `globalThis.__stFocusPainterFactories` with zero network access.
 * - Served HTTP Focus kits fetch the relative `./painters/<key>.js` chunk on
 *   demand under `script-src 'self'`.
 */
async function loadPainterChunk<K extends ProfilePainterKey>(key: K): Promise<void> {
  if (hasProfilePainter(key)) return;
  const embedded = globalFactories()?.[key];
  if (embedded !== undefined) {
    registerProfilePainter(key, embedded(getBridge()));
    return;
  }
  const existing = inflight.get(key);
  if (existing !== undefined) return existing;
  const pending = (async () => {
    const specifier = `./painters/${key}.js`;
    const mod = (await import(/* @vite-ignore */ specifier)) as { default: PainterFactory<K> };
    const factory = mod.default ?? globalFactories()?.[key];
    if (typeof factory !== "function") {
      throw new Error(`Focus kit painter chunk "${key}" did not export a factory`);
    }
    registerProfilePainter(key, factory(getBridge()));
  })().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, pending);
  return pending;
}

/** Ensure every profile painter required by a dossier document and optional views is loaded before synchronous render. */
export async function ensureDossierProfilePainters(document: unknown, views?: unknown): Promise<void> {
  const keys = collectDossierProfilePainters(document, views);
  if (keys.length === 0) return;
  await Promise.all(keys.map((key) => loadPainterChunk(key)));
}
