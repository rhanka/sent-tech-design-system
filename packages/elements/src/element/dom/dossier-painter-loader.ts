import {
  createProfilePainterBridge,
  hasProfilePainter,
  profilePainterExportProblems,
  registerProfilePainter,
  type ProfilePainterBridge,
  type ProfilePainterKey,
  type ProfilePainterMap,
} from "@sentropic/diagram-canvas/profile-painters";
import { collectDossierProfilePainters } from "../../focus-diagrams/profile-painters.js";

export type PainterFactory<K extends ProfilePainterKey> = (bridge: ProfilePainterBridge) => ProfilePainterMap[K];

export type PainterFactoryMap = {
  [K in ProfilePainterKey]?: PainterFactory<K>;
};

export type PainterLoadMode = "offline" | "http";

export interface PainterLoadResult {
  readonly loaded: readonly ProfilePainterKey[];
  readonly failed: ReadonlyMap<ProfilePainterKey, Error>;
}

export interface PainterLoaderHooks {
  readonly hasPainter?: (key: ProfilePainterKey) => boolean;
  readonly registerPainter?: <K extends ProfilePainterKey>(key: K, painter: ProfilePainterMap[K]) => void;
  readonly getEmbeddedFactories?: () => PainterFactoryMap | undefined;
  readonly importChunk?: (specifier: string) => Promise<unknown>;
}

const defaultFactories = (): PainterFactoryMap | undefined =>
  (globalThis as { __stFocusPainterFactories?: PainterFactoryMap }).__stFocusPainterFactories;

const defaultImport = (specifier: string): Promise<unknown> => import(/* @vite-ignore */ specifier);

let cachedBridge: ProfilePainterBridge | undefined;
const getBridge = (): ProfilePainterBridge => (cachedBridge ??= createProfilePainterBridge());
const inflight = new Map<ProfilePainterKey, Promise<void>>();
const toError = (reason: unknown): Error => (reason instanceof Error ? reason : new Error(String(reason)));

function registerFactory<K extends ProfilePainterKey>(
  key: K,
  factory: unknown,
  register: <P extends ProfilePainterKey>(painterKey: P, painter: ProfilePainterMap[P]) => void,
): void {
  if (typeof factory !== "function") throw new Error(`Invalid painter factory "${key}"`);
  const painter: unknown = (factory as PainterFactory<K>)(getBridge());
  // A chunk that loads with the wrong shape (stale cache, half-deployed kit)
  // fails here so the mount degrades that one diagram instead of throwing a
  // TypeError from the first missing method and losing the whole dossier.
  const problems = profilePainterExportProblems(key, painter);
  if (problems.length > 0) throw new Error(`Invalid painter "${key}": ${problems.join(", ")}`);
  register(key, painter as ProfilePainterMap[K]);
}

/** Offline loader: reads embedded factories only; never triggers dynamic import. */
export function ensureOfflineProfilePainters(
  document: unknown,
  views?: unknown,
  hooks?: Omit<PainterLoaderHooks, "importChunk">,
): PainterLoadResult {
  const keys = collectDossierProfilePainters(document, views);
  const loaded: ProfilePainterKey[] = [];
  const failed = new Map<ProfilePainterKey, Error>();
  const has = hooks?.hasPainter ?? hasProfilePainter;
  const register = hooks?.registerPainter ?? registerProfilePainter;
  const getFactories = hooks?.getEmbeddedFactories ?? defaultFactories;

  for (const key of keys) {
    if (has(key)) {
      loaded.push(key);
      continue;
    }
    try {
      const embedded = getFactories()?.[key];
      if (embedded === undefined) throw new Error(`Embedded painter "${key}" is missing`);
      registerFactory(key, embedded, register);
      loaded.push(key);
    } catch (error) {
      failed.set(key, toError(error));
    }
  }
  return { loaded, failed };
}

/** HTTP loader: imports `./painters/<key>.js` in parallel and isolates per-chunk failures. */
export async function ensureHttpProfilePainters(
  document: unknown,
  views?: unknown,
  hooks?: PainterLoaderHooks,
): Promise<PainterLoadResult> {
  const keys = collectDossierProfilePainters(document, views);
  const loaded: ProfilePainterKey[] = [];
  const failed = new Map<ProfilePainterKey, Error>();
  if (keys.length === 0) return { loaded, failed };

  const has = hooks?.hasPainter ?? hasProfilePainter;
  const register = hooks?.registerPainter ?? registerProfilePainter;
  const getFactories = hooks?.getEmbeddedFactories ?? defaultFactories;
  const importChunk = hooks?.importChunk ?? defaultImport;
  const dedupe = hooks === undefined;

  const outcomes = await Promise.allSettled(
    keys.map((key) => {
      if (has(key)) return Promise.resolve();
      if (dedupe) {
        const existing = inflight.get(key);
        if (existing !== undefined) return existing;
      }
      const pending = (async () => {
        const mod = (await importChunk(`./painters/${key}.js`)) as { readonly default?: unknown } | null | undefined;
        registerFactory(key, mod?.default ?? getFactories()?.[key], register);
      })().finally(() => {
        if (dedupe && inflight.get(key) === pending) inflight.delete(key);
      });
      if (dedupe) inflight.set(key, pending);
      return pending;
    }),
  );
  outcomes.forEach((outcome, index) => {
    const key = keys[index]!;
    if (outcome.status === "fulfilled") loaded.push(key);
    else failed.set(key, toError(outcome.reason));
  });
  return { loaded, failed };
}

/** Dispatch explicitly to the offline or HTTP profile painter loader. */
export async function ensureDossierProfilePainters(
  document: unknown,
  views: unknown,
  options: { readonly mode: PainterLoadMode } & PainterLoaderHooks,
): Promise<PainterLoadResult> {
  return options.mode === "offline"
    ? ensureOfflineProfilePainters(document, views, options)
    : ensureHttpProfilePainters(document, views, options);
}
