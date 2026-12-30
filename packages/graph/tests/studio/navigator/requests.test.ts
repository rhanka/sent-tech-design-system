import assert from "node:assert/strict";
import { test } from "vitest";
import { cutGarden } from "../../../fixtures/studio-garden/cut.js";
import { createGarden } from "../../../fixtures/studio-garden/garden.js";
import {
  createLocalSource, StudioDataError, type NavigatorClock, type ObjectHead, type ObjectRecord, type Page,
} from "../../../src/studio/navigator/index.js";
import { createCache, createRequests } from "../../../src/studio/navigator/requests.js";
import { find, garden, hub, plot, settled, setup, widgets } from "./widget-fixture.js";

function defer<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

class FakeClock implements NavigatorClock {
  private now = 0;
  private jobs = new Map<() => void, number>();
  after(delay: number, callback: () => void) {
    this.jobs.set(callback, this.now + delay);
    return () => { this.jobs.delete(callback); };
  }
  advance(ms: number) {
    this.now += ms;
    for (const [callback, at] of this.jobs) {
      if (at > this.now) continue;
      this.jobs.delete(callback);
      callback();
    }
  }
}

test("server snapshots make no reads and entry precedes review totals", async () => {
  const { navigator, source } = setup();
  let opens = 0;
  let entry = false;
  const asked: string[] = [];
  navigator.update({ dataSource: {
    ...source,
    open: (signal) => { opens++; return source.open(signal); },
    search(query, page, signal) {
      assert.ok(entry);
      asked.push("search");
      return source.search(query, page, signal);
    },
    table(query, page, signal) {
      assert.ok(entry);
      asked.push("table");
      return source.table(query, page, signal);
    },
  } });
  const unsubscribe = navigator.subscribe(frame => {
    if (frame.widgets.some(item => item.kind === "heading" && item.text === "Types")) entry = true;
  });
  assert.equal(find(widgets(navigator), "status").text, "Loading");
  assert.equal(opens, 0);
  navigator.start();
  navigator.start();
  await settled();
  assert.equal(opens, 1);
  assert.deepEqual(asked, ["search", "search", "table"]);
  unsubscribe();
  navigator.destroy();
});

test("a slow search preserves the screen, delays Loading and discards crossed successes and failures", async () => {
  const clock = new FakeClock();
  const { navigator, source } = setup({ clock });
  const calls: { signal?: AbortSignal; result: ReturnType<typeof defer<Page<ObjectHead>>> }[] = [];
  navigator.update({ dataSource: { ...source, search(query, page, signal) {
    if (!query.text) return source.search(query, page, signal);
    const result = defer<Page<ObjectHead>>();
    calls.push({ signal, result });
    return result.promise;
  } } });
  navigator.start();
  await settled();
  navigator.dispatch({ type: "search", text: "older" });
  clock.advance(199);
  assert.ok(find(widgets(navigator), "heading", item => item.text === "Types"));
  assert.equal(widgets(navigator).some(item => item.kind === "status"), false);
  clock.advance(1);
  assert.equal(find(widgets(navigator), "status").text, "Loading");
  navigator.dispatch({ type: "search", text: "newer" });
  assert.equal(calls[0]?.signal?.aborted, true);
  calls[0]?.result.reject(new StudioDataError("unavailable"));
  calls[1]?.result.resolve(await source.search({ text: "V-12" }));
  await settled();
  assert.equal(find(widgets(navigator), "table").rows.length, 1);
  assert.equal(widgets(navigator).some(item => item.kind === "status"), false);
  navigator.dispatch({ type: "search", text: "late" });
  navigator.dispatch({ type: "search", text: "current" });
  calls[3]?.result.resolve(await source.search({ text: "no matches" }));
  calls[2]?.result.resolve(await source.search({ text: "V-12" }));
  await settled();
  assert.equal(find(widgets(navigator), "table").rows.length, 0);
  navigator.destroy();
});

test("switching sources and destroying cancels outstanding reads even when the source ignores cancellation", async () => {
  const { navigator, source } = setup();
  const next = defer<ObjectRecord>();
  let readingSignal: AbortSignal | undefined;
  navigator.update({ dataSource: { ...source, read(_id, signal) {
    readingSignal = signal;
    return next.promise;
  } } });
  navigator.start();
  await settled();
  navigator.dispatch({ type: "object", id: garden.hub });
  const read = readingSignal;
  const other = createLocalSource(cutGarden(createGarden(undefined, 1), "garden").data);
  navigator.update({ dataSource: other });
  assert.equal(read?.aborted, true);
  const previous = await source.read(garden.hub);
  next.resolve(previous);
  await settled();
  assert.equal(widgets(navigator).some(item => item.kind === "layout"), false);
  const pending = defer<ObjectRecord>();
  navigator.update({ dataSource: { ...other, read(_id, signal) {
    readingSignal = signal;
    return pending.promise;
  } } });
  navigator.dispatch({ type: "object", id: garden.hub });
  await settled();
  let renders = 0;
  navigator.subscribe(() => renders++);
  navigator.destroy();
  assert.equal(readingSignal?.aborted, true);
  pending.resolve(previous);
  await settled();
  assert.equal(renders, 0);
});

test("version change keeps the record until reload and empties the record cache", async () => {
  const { navigator, source } = setup();
  let underlying = source;
  let reads = 0;
  navigator.update({ dataSource: {
    ...source,
    open: signal => underlying.open(signal),
    read(id, signal) { reads++; return underlying.read(id, signal); },
    neighbours: (query, page, signal) => underlying.neighbours(query, page, signal),
    search: (query, page, signal) => underlying.search(query, page, signal),
    table: (query, page, signal) => underlying.table(query, page, signal),
  } });
  await hub(navigator);
  const alternate = plot.data.objects.find(object => object.head.id !== garden.hub)!;
  navigator.dispatch({ type: "object", id: alternate.head.id });
  await settled();
  navigator.dispatch({ type: "back" });
  assert.equal(reads, 2);
  underlying = createLocalSource(cutGarden(createGarden(undefined, 1), "garden").data);
  const pressure = find(widgets(navigator), "group", item => item.count === "1,100 links");
  navigator.dispatch(pressure.action);
  navigator.dispatch({ type: "state-filter", state: "written" });
  await settled();
  assert.equal(find(widgets(navigator), "heading", item => item.level === 1).text, "Vanne V-12");
  const reload = find(widgets(navigator), "status", item => item.text === "The data has changed").button;
  assert.ok(reload);
  navigator.dispatch(reload.action);
  const frames: boolean[] = [];
  navigator.subscribe(frame => frames.push(frame.widgets.some(widget => widget.kind === "layout")));
  await settled();
  assert.equal(widgets(navigator).some(item => item.kind === "status"), false);
  assert.equal(reads, 3);
  assert.equal(frames[0], false);
  assert.equal(frames.at(-1), true);
  navigator.destroy();
});

test("a group filter hides rows and totals from the previous query, including after an error", async () => {
  const { navigator, source } = setup();
  const pending = defer<never>();
  navigator.update({ dataSource: { ...source, neighbours: () => pending.promise } });
  await hub(navigator);
  const initial = find(widgets(navigator), "group", group => group.count === "1,100 links");
  navigator.dispatch(initial.action);
  const group = () => find(widgets(navigator), "group", item => item.label === initial.label);
  assert.equal(group().children.filter(item => item.kind === "line").length, 10);
  const search = find(group().children, "search");
  navigator.dispatch({ ...search.action, text: "new filter" });
  assert.equal(group().count, "Unknown");
  assert.equal(group().children.some(item => item.kind === "line"), false);
  pending.reject(new StudioDataError("unavailable"));
  await settled();
  assert.equal(group().children.some(item => item.kind === "line"), false);
  assert.equal(find(group().children, "status").text, "Data unavailable");
  navigator.destroy();
});

test("accepting a page still notifies when a cached continuation cancels the slot", async () => {
  let notifications = 0;
  const requests = createRequests(new FakeClock(), () => { notifications++; }, () => {});
  requests.run("group", async () => 1, () => requests.cancel("group"));
  await settled();
  assert.equal(notifications, 1);
  assert.equal(requests.busy("group"), false);
});

test("unavailable retries the question, cancellation stays silent, and terminal errors have no retry", async () => {
  const { navigator, source } = setup();
  let failure: Error | undefined = new StudioDataError("unavailable");
  navigator.update({ dataSource: { ...source, async read(...args) {
    if (failure) throw failure;
    return source.read(...args);
  } } });
  await hub(navigator);
  const retry = find(widgets(navigator), "status", item => item.text === "Data unavailable").button;
  assert.ok(retry);
  failure = undefined;
  navigator.dispatch(retry.action);
  await settled();
  assert.equal(find(widgets(navigator), "heading", item => item.level === 1).text, "Vanne V-12");
  const absent = { type: "object", id: "absent" } as const;
  failure = new DOMException("cancelled", "AbortError");
  navigator.dispatch(absent);
  await settled();
  assert.equal(widgets(navigator).some(item => item.kind === "status"), false);
  for (const [code, text] of [
    ["not-found", "Object not found"], ["invalid", "Unreadable response"], ["refused", "Access refused"],
  ] as const) {
    failure = new StudioDataError(code);
    navigator.dispatch({ type: "object", id: code });
    await settled();
    assert.equal(find(widgets(navigator), "status", item => item.text === text).button, undefined);
  }
  navigator.destroy();
});

test("bounded caches refresh hits and isolate versions", () => {
  const cache = createCache<number>(2);
  cache.useVersion("one");
  cache.set("a", 1);
  cache.set("b", 2);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3);
  assert.equal(cache.get("b"), undefined);
  cache.useVersion("one");
  assert.equal(cache.get("c"), 3);
  cache.useVersion("two");
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("c"), undefined);
});
