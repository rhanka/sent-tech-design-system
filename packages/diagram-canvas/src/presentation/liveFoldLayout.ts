import { isWorkerDefault } from "@sentropic/diagram-core";
import { isNarrowLayoutWidth, type LayoutResult } from "../layout/types.js";
import { layoutPlanSnapshot, type LayoutPlanSnapshot } from "../layout/cache.js";
import type { LineMeasurer, MeasureRequest } from "../layout/measure.js";
import {
  DEFAULT_SCENE_TARGET_WIDTH, ROLE_ICONS, type SceneLayoutInput, type SceneOccurrenceRef, type SceneOrientations,
} from "./diagramSceneModel.js";
import { measureRequestKey, type FoldInput, type MeasuredLine, type WorkerReply, type WorkerRequest, type WorkerScene } from "./sceneLayoutWorker.js";

declare const __ST_FOCUS_SYNC_LAYOUT_ONLY__: boolean;
const supportsWorker = typeof __ST_FOCUS_SYNC_LAYOUT_ONLY__ === "undefined" || !__ST_FOCUS_SYNC_LAYOUT_ONLY__;

interface LayoutPort {
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: (() => void) | null;
  postMessage(message: WorkerRequest): void;
  terminate(): void;
}

const foldKey = (folds: readonly SceneOccurrenceRef[]) => JSON.stringify([...new Set(folds)].sort());
const seedKey = (seed: SceneOrientations | undefined) => JSON.stringify(Object.entries(seed ?? {}).sort());
const MAX_RESULTS = 48;
const MEASURE_BATCH = 16;

function workerScene(input: SceneLayoutInput): WorkerScene {
  const { registry, bindings, resolveGlyph, measureLines, cache, collapsed, previousOrientation, ...scene } = input;
  const names = new Set([...Object.values(ROLE_ICONS),
    ...Object.values(input.iconBindings ?? {}).flatMap(({ icon }) => icon === undefined ? [] : [icon]),
    ...Object.values(input.presentation.entities).flatMap(entry => "icon" in entry && entry.icon !== undefined ? [entry.icon] : []),
  ]);
  return {
    ...scene,
    plans: layoutPlanSnapshot(cache),
    ...(isWorkerDefault(registry) ? {} : {
      profiles: [...new Set([...registry.list(), ...input.document.profileRefs])].flatMap(id => {
        const profile = registry.get(id);
        return profile === undefined ? [] : [profile];
      }),
    }),
    ...(bindings === undefined ? {} : { bindings: isWorkerDefault(bindings) ? "shipped" : bindings }),
    ...(resolveGlyph === undefined ? {} : { glyphs: [...names].filter(name => resolveGlyph(name) !== undefined) }),
    ...(measureLines.version === undefined ? {} : { measureVersion: measureLines.version }),
  };
}

interface Lane {
  port: LayoutPort;
  revision: number;
  measured: number;
  id?: number;
  cancelMeasure?: () => void;
}

/** A figure's foreground and idle workers feed the same bounded result cache. */
export function createLiveFoldLayout(
  layoutSync: (input: SceneLayoutInput) => LayoutResult,
  factory: () => LayoutPort,
  // Continuations yield to the host between batches on either lane.
  scheduleIdle: (run: () => void, continuation?: boolean) => () => void,
  changed: () => void,
  unwrap: <T>(data: T) => T = data => data,
) {
  let enabled = false;
  let running = true;
  let revision = 0;
  let inputs: readonly unknown[] | undefined;
  let documentId: string | undefined;
  let locale: SceneLayoutInput["locale"];
  let hostLocale: SceneLayoutInput["hostLocale"];
  let narrowLayout = false;
  let orientations: SceneOrientations | undefined;
  let current: LayoutResult | undefined;
  let currentKey: string | undefined;
  let foreground: Lane | undefined;
  let background: Lane | undefined;
  let cancelWarm: (() => void) | undefined;
  let nextId = 0;
  let wanted = "";
  let wantedSeed: SceneOrientations | undefined;
  let packed: WorkerScene | undefined;
  let plans: LayoutPlanSnapshot = [];
  const results = new Map<string, LayoutResult>();
  const seeds = new Map<string, SceneOrientations | undefined>();
  const measurements = new Map<string, MeasuredLine[1]>();
  const measured: MeasuredLine[] = [];
  let measurer: LineMeasurer | undefined;
  let measureVersion: string | undefined;

  function stopWarm() {
    cancelWarm?.();
    cancelWarm = undefined;
  }

  function remember(key: string, result: LayoutResult) {
    results.delete(key);
    results.set(key, result);
    if (results.size > MAX_RESULTS) results.delete(results.keys().next().value!);
  }

  function close(lane: Lane | undefined) {
    if (lane !== undefined) {
      lane.cancelMeasure?.();
      delete lane.cancelMeasure;
      delete lane.id;
      lane.port.onmessage = null;
      lane.port.onerror = null;
      lane.port.terminate();
    }
  }

  function exactMeasure(input: SceneLayoutInput, request: MeasureRequest): MeasuredLine[1] {
    const key = measureRequestKey(request);
    const cached = measurements.get(key);
    if (cached !== undefined) return cached;
    const result = input.measureLines(request);
    if (measurements.size < 24_000) {
      measurements.set(key, result);
      if (supportsWorker) measured.push([key, result]);
    }
    return result;
  }

  function prepare(lane: Lane | undefined, input: SceneLayoutInput): Lane {
    lane ??= { port: factory(), revision: -1, measured: 0 };
    if (lane.revision !== revision) {
      try {
        packed ??= unwrap(workerScene(input));
        lane.port.postMessage({ kind: "scene", scene: { ...packed, plans: plans.length === 0 ? packed.plans : plans } });
      } catch (error) {
        close(lane);
        throw error;
      }
      lane.revision = revision;
      lane.measured = 0;
    }
    return lane;
  }

  function send(
    lane: Lane | undefined, input: SceneLayoutInput, fold: FoldInput,
    done: (result: LayoutResult) => void, fail: () => void,
  ): Lane | undefined {
    const requestedRevision = revision;
    try {
      lane = prepare(lane, input);
      const active = lane;
      const id = ++nextId;
      const abort = () => {
        close(active);
        if (running) fail();
      };
      active.id = id;
      active.port.onerror = abort;
      active.port.onmessage = ({ data }) => {
        if (!running || data.id !== id || active.id !== id) return;
        if (data.kind === "measure") {
          const layouts: MeasuredLine[1][] = [];
          const measureBatch = () => {
            delete active.cancelMeasure;
            if (!running || active.id !== id) return;
            try {
              const end = Math.min(layouts.length + MEASURE_BATCH, data.requests.length);
              for (let i = layouts.length; i < end; i += 1) layouts.push(exactMeasure(input, data.requests[i]!));
              if (layouts.length < data.requests.length) {
                active.cancelMeasure = scheduleIdle(measureBatch, true);
              } else {
                active.port.postMessage({ kind: "measure", id, layouts });
              }
            } catch {
              abort();
            }
          };
          measureBatch();
        } else if (data.kind === "result") {
          delete active.id;
          if (data.plans.length > 0) plans = data.plans;
          done(data.result);
        } else {
          abort();
        }
      };
      active.port.postMessage({ kind: "layout", id, fold: unwrap(fold), measured: measured.slice(active.measured) });
      active.measured = measured.length;
      return active;
    } catch {
      close(lane);
      // The host keeps its synchronous contract if workers or cloning are unavailable.
      void Promise.resolve().then(() => { if (running && requestedRevision === revision) fail(); });
      return undefined;
    }
  }

  function read(input: SceneLayoutInput, keys: readonly unknown[], reuseSeed: boolean): { result: LayoutResult; pending: boolean } {
    // The standalone reader always restores the first seed and has no prewarm lane.
    const reuseFoldSeed = !supportsWorker || reuseSeed;
    if (input.measureLines !== measurer || input.measureLines.version !== measureVersion) {
      measurer = input.measureLines;
      measureVersion = measurer.version;
      measurements.clear();
      if (supportsWorker) measured.length = 0;
    }
    const narrow = isNarrowLayoutWidth(input.targetWidth ?? DEFAULT_SCENE_TARGET_WIDTH);
    if (documentId !== input.document.documentId || narrowLayout !== narrow || locale !== input.locale || hostLocale !== input.hostLocale) {
      documentId = input.document.documentId;
      locale = input.locale;
      hostLocale = input.hostLocale;
      narrowLayout = narrow;
      current = undefined;
      orientations = undefined;
      inputs = undefined;
    }
    if (inputs === undefined || keys.length !== inputs.length || keys.some((key, i) => !Object.is(key, inputs![i]))) {
      inputs = keys;
      if (supportsWorker) {
        revision += 1;
        packed = undefined;
        plans = [];
        stopWarm();
        close(foreground);
        close(background);
        foreground = background = undefined;
      }
      wanted = "";
      currentKey = undefined;
      seeds.clear();
      results.clear();
    }
    const key = foldKey(input.collapsed);
    if (wanted !== key) {
      wanted = key;
      // Keep the seed of this transition through worker completion and rerenders.
      wantedSeed = orientations;
      if (supportsWorker) {
        stopWarm();
        if (foreground?.id !== undefined) {
          close(foreground);
          foreground = undefined;
        }
      }
    }
    const previousOrientation = reuseFoldSeed && seeds.has(key) ? seeds.get(key) : wantedSeed;
    const fold = { collapsed: input.collapsed, ...(previousOrientation === undefined ? {} : { previousOrientation }) };
    const warmKey = supportsWorker ? key + seedKey(previousOrientation) : key;
    // When restoring a previously visited fold, keep the seed used on its first visit.
    const cacheKey = reuseFoldSeed ? key : warmKey;
    let result = (currentKey === cacheKey ? current : undefined) ?? results.get(cacheKey);
    if (supportsWorker && reuseFoldSeed) result ??= results.get(warmKey);
    if (result === undefined) {
      if (!supportsWorker || !enabled || current === undefined) {
        const measureLines = Object.assign((request: MeasureRequest) => exactMeasure(input, request),
          input.measureLines.version === undefined ? {} : { version: input.measureLines.version });
        result = layoutSync({ ...input, ...fold, measureLines });
      } else {
        if (foreground?.id === undefined) {
          // Yield the CPU to a click while keeping every completed idle result.
          if (background?.id !== undefined) {
            close(background);
            background = undefined;
          }
          foreground = send(foreground, input, fold, next => {
            if (reuseFoldSeed && !seeds.has(key)) seeds.set(key, previousOrientation);
            remember(cacheKey, next);
            changed();
          }, () => {
            foreground = undefined;
            enabled = false;
            stopWarm();
            close(background);
            background = undefined;
            changed();
          });
        }
        return { result: current, pending: true };
      }
    }
    // Keep the first visit's orientation seed after its result is evicted.
    if (reuseFoldSeed && !seeds.has(key)) seeds.set(key, previousOrientation);
    if (supportsWorker && reuseFoldSeed) results.delete(warmKey);
    if (result.status === "laid-out" || results.has(cacheKey)) {
      remember(cacheKey, result);
      currentKey = cacheKey;
    } else {
      currentKey = undefined;
    }
    current = result;
    if (result.status === "laid-out" && result.orientations !== undefined) orientations = result.orientations;
    return { result, pending: false };
  }

  function prewarm(input: SceneLayoutInput, presets: readonly (readonly SceneOccurrenceRef[])[], reuseFoldSeed: boolean) {
    if (!supportsWorker || !enabled || current?.status !== "laid-out" || foreground?.id !== undefined || cancelWarm !== undefined) return;
    const { entityOccurrences, groups } = current.view;
    const collapsed = new Set(input.collapsed);
    const candidates = [
      ...presets,
      ...Object.values(groups).flatMap(({ occurrence }) =>
        occurrence === undefined || entityOccurrences[occurrence] === undefined ? [] : [
          collapsed.has(occurrence) ? input.collapsed.filter(id => id !== occurrence) : [...input.collapsed, occurrence],
        ]),
    ];
    const queue = new Map<string, FoldInput>();
    for (const state of candidates) {
      const key = foldKey(state);
      if (key === wanted || (reuseFoldSeed && results.has(key))) continue;
      const previousOrientation = reuseFoldSeed && seeds.has(key) ? seeds.get(key) : orientations;
      const cacheKey = key + seedKey(previousOrientation);
      if (!results.has(cacheKey)) queue.set(cacheKey, {
        collapsed: state, ...(previousOrientation === undefined ? {} : { previousOrientation }),
      });
    }
    if (queue.size === 0) return;
    try {
      foreground = prepare(foreground, input);
      foreground.port.onerror = () => {
        close(foreground);
        foreground = undefined;
      };
    } catch {
      close(foreground);
      foreground = undefined;
      return;
    }
    const startRevision = revision;
    const startWanted = wanted;
    const schedule = () => {
      const next = queue.entries().next().value;
      if (next === undefined || !running || !enabled || startRevision !== revision || startWanted !== wanted) return;
      const [key, fold] = next;
      queue.delete(key);
      cancelWarm = scheduleIdle(() => {
        cancelWarm = undefined;
        background = send(background, input, fold, result => {
          if (result.status === "laid-out") remember(key, result);
          schedule();
        }, () => { background = undefined; });
      });
    };
    // The previous idle job may still be running when a foreground result arrives.
    if (background?.id !== undefined) {
      close(background);
      background = undefined;
    }
    schedule();
  }

  return {
    read,
    prewarm,
    start() { if (supportsWorker) { enabled = true; changed(); } },
    dispose() {
      if (!supportsWorker) return;
      running = false;
      stopWarm();
      close(foreground);
      close(background);
    },
  };
}
