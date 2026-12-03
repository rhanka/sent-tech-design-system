import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, m3ProfileRegistry, occurrenceRef } from "@sentropic/diagram-core";
import { describe, expect, it, vi } from "vitest";

import type { MeasureRequest } from "../../src/layout/measure.js";
import type { LayoutResult } from "../../src/layout/types.js";
import type { SceneLayoutInput, SceneOccurrenceRef } from "../../src/presentation/diagramSceneModel.js";
import { createLiveFoldLayout } from "../../src/presentation/liveFoldLayout.js";
import type { WorkerReply, WorkerRequest } from "../../src/presentation/sceneLayoutWorker.js";
import { OCC_C, sampleDocument, sampleView } from "../fixtures.js";

class TestWorker {
  onmessage: ((event: { data: WorkerReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly messages: WorkerRequest[] = [];
  readonly terminate = vi.fn();

  postMessage(message: WorkerRequest) { this.messages.push(message); }

  get job() {
    const job = this.messages.filter(message => message.kind === "layout").at(-1);
    if (job === undefined) throw new Error("Expected a layout request");
    return job;
  }

  finish(result: LayoutResult) {
    this.onmessage?.({ data: { kind: "result", id: this.job.id, result, plans: [] } });
  }

  requestMeasurements(requests: readonly MeasureRequest[]) {
    this.onmessage?.({ data: { kind: "measure", id: this.job.id, requests } });
  }
}

function laidOut(width = 200): Extract<LayoutResult, { status: "laid-out" }> {
  return {
    status: "laid-out", view: sampleView(), warnings: [],
    fit: { direction: "left-to-right", width, height: 100, zoom: 1, pans: false, phone: false },
  };
}

function setup(layoutSync: (input: SceneLayoutInput) => LayoutResult = () => laidOut(), r7 = false) {
  const workers: TestWorker[] = [];
  const tasks = new Set<() => void>();
  const measureLines = vi.fn(({ text }: MeasureRequest) => ({ lines: [text], width: text.length, height: 10, overflow: false }));
  const input = {
    document: sampleDocument(), registry: m3ProfileRegistry, measureLines,
    presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
  };
  const live = createLiveFoldLayout(layoutSync, () => {
    const worker = new TestWorker();
    workers.push(worker);
    return worker;
  }, run => {
    tasks.add(run);
    return () => { tasks.delete(run); };
  }, () => {});
  return {
    live, workers, measureLines, tasks,
    runTask() {
      const run = tasks.values().next().value;
      if (run === undefined) throw new Error("Expected a scheduled measurement or warmup task");
      tasks.delete(run);
      run();
    },
    read: (collapsed: readonly SceneOccurrenceRef[]) => live.read({ ...input, collapsed }, [], r7),
    prewarm: (collapsed: readonly SceneOccurrenceRef[], presets: readonly (readonly SceneOccurrenceRef[])[]) =>
      live.prewarm({ ...input, collapsed }, presets, r7),
  };
}

describe("live fold layout", () => {
  it.each([false, true])("uses the right orientation on a fold revisit (r7=%s)", r7 => {
    // One fold forces columns. The other is within the hysteresis band.
    const layout = vi.fn(({ collapsed, previousOrientation }: SceneLayoutInput) => {
      const root = collapsed.includes(OCC_C) ? "columns" : previousOrientation?.root ?? "rows";
      return { ...laidOut(root === "columns" ? 100 : 200), orientations: { root } };
    });
    const { read, live } = setup(layout, r7);
    const first = read([]).result;
    const folded = read([OCC_C]).result;
    expect(first).toMatchObject({ orientations: { root: "rows" } });
    expect(folded).toMatchObject({ orientations: { root: "columns" } });

    const revisited = read([]);
    if (r7) expect(revisited.result).toBe(first);
    expect(revisited.result).toMatchObject({
      orientations: { root: r7 ? "rows" : "columns" },
      fit: { width: r7 ? 200 : 100 },
    });
    expect(layout).toHaveBeenCalledTimes(r7 ? 2 : 3);
    live.start();
    expect(read([])).toEqual(revisited);
    live.dispose();
  });

  it("keeps a newly prewarmed layout when all 48 cache slots were visited", () => {
    const { live, workers, read, prewarm, runTask } = setup();
    const visited = Array.from({ length: 48 }, (_, index) => [occurrenceRef(`visited-${index}`)]);
    for (const folds of visited) read(folds);
    const preset = [occurrenceRef("preset")];
    live.start();
    prewarm(visited[47]!, [preset]);
    runTask();
    const background = workers[1]!;
    expect(background.job.fold.collapsed).toEqual(preset);
    const warmed = laidOut(123);
    background.finish(warmed);

    expect(read(preset)).toEqual({ result: warmed, pending: false });
    expect(workers[0]?.messages.some(message => message.kind === "layout")).toBe(false);
    expect(read(visited[47]!).pending).toBe(false);
    expect(read(visited[0]!).pending).toBe(true);
    live.dispose();
  });

  it("yields between background measurement batches and lets a click cancel the replay", () => {
    const { live, workers, measureLines, tasks, read, prewarm, runTask } = setup();
    const requests = Array.from({ length: 100 }, (_, index): MeasureRequest => ({
      text: `label ${index}`, role: "title", availableWidth: 200, allocatedLines: 1, folded: false,
    }));
    const preset = [occurrenceRef("preset")];
    read([]);
    live.start();
    prewarm([], [preset]);
    runTask();
    const background = workers[1]!;
    background.requestMeasurements(requests);
    expect(measureLines.mock.calls.length).toBeGreaterThan(0);
    expect(measureLines.mock.calls.length).toBeLessThan(requests.length);
    expect(background.messages.some(message => message.kind === "measure")).toBe(false);
    while (tasks.size > 0) runTask();
    expect(background.messages.at(-1)).toEqual({
      kind: "measure", id: background.job.id, layouts: measureLines.mock.results.map(result => result.value),
    });
    expect(measureLines.mock.calls.map(([request]) => request)).toEqual(requests);

    const nextRequests = requests.map(request => ({ ...request, text: `new ${request.text}` }));
    background.requestMeasurements(nextRequests);
    const beforeClick = measureLines.mock.calls.length;
    expect(tasks.size).toBe(1);
    const clicked = [OCC_C];
    expect(read(clicked).pending).toBe(true);
    expect(workers[0]?.job.fold.collapsed).toEqual(clicked);
    expect(background.terminate).toHaveBeenCalledOnce();
    expect(tasks.size).toBe(0);
    expect(measureLines).toHaveBeenCalledTimes(beforeClick);
    expect(background.messages.filter(message => message.kind === "measure")).toHaveLength(1);
    live.dispose();
  });

  it("yields during active fold measurements and lets the next click replace the job", () => {
    const { live, workers, measureLines, tasks, read, runTask } = setup();
    const requests = Array.from({ length: 128 }, (_, index): MeasureRequest => ({
      text: `label ${index}`, role: "title", availableWidth: 200, allocatedLines: 1, folded: false,
    }));
    const initial = read([]).result;
    live.start();
    expect(read([OCC_C])).toEqual({ result: initial, pending: true });
    const first = workers[0]!;
    first.requestMeasurements(requests);
    const measured = measureLines.mock.calls.length;
    expect(measured).toBeGreaterThan(0);
    expect(measured).toBeLessThan(requests.length);
    expect(tasks.size).toBe(1);
    expect(first.messages.some(message => message.kind === "measure")).toBe(false);

    const nextFold = [occurrenceRef("next")];
    expect(read(nextFold)).toEqual({ result: initial, pending: true });
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(tasks.size).toBe(0);
    expect(measureLines).toHaveBeenCalledTimes(measured);
    const next = workers[1]!;
    expect(next.job.fold.collapsed).toEqual(nextFold);
    next.requestMeasurements(requests);
    while (tasks.size > 0) runTask();
    expect(next.messages.at(-1)).toEqual({
      kind: "measure", id: next.job.id, layouts: measureLines.mock.results.map(result => result.value),
    });
    const result = laidOut(300);
    next.finish(result);
    expect(read(nextFold)).toEqual({ result, pending: false });
    live.dispose();
  });
});
