import { describe, expect, it } from "vitest";
import {
  encodeAnchor,
  type InboundHostPort,
} from "@sentropic/design-system-review-core";
import { createReviewFrameSource } from "./comment-frame-source.js";

const ORIGIN = "https://child.example";
const RELEASE = "test-release-1";

function fakePort(): InboundHostPort & { posted: string[] } {
  const port = {
    posted: [] as string[],
    onmessage: null as ((event: { data: unknown; ports?: readonly unknown[] }) => void) | null,
    postMessage(data: string): void {
      port.posted.push(data);
    },
    close(): void {},
  };
  return port;
}

function elementKey(aid: string): string {
  return encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid, v: RELEASE });
}

function bindSource() {
  const frameWindow = {};
  const { source, host } = createReviewFrameSource({
    targetOrigin: ORIGIN,
    release: RELEASE,
    frameWindow,
  });
  const hello = host.beginHandshake();
  const outcome = host.handleWindowEvent({
    source: frameWindow,
    origin: ORIGIN,
    data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce },
    portCount: 0,
  });
  expect(outcome.outcome).toBe("send-bind");
  const port = fakePort();
  host.attachPort(port, 1);
  host.handlePortText(JSON.stringify({ type: "ack", nonce: hello.nonce }));
  expect(host.getPhase()).toBe("bound");
  host.setViewport({ width: 800, height: 600 });
  const childMessage = (message: unknown) => {
    port.onmessage?.({ data: JSON.stringify(message), ports: [] });
  };
  return { source, host, port, childMessage };
}

describe("comment-frame-source (virtual frame adapter)", () => {
  it("sends one watch revision in bounded chunks and forwards child geometry", () => {
    const { source, port, childMessage } = bindSource();
    const seen: Array<Array<{ handle: number; state: string }>> = [];
    const unsub = source.subscribeGeometry((entries) =>
      seen.push(entries.map((entry) => ({ handle: entry.handle, state: entry.state }))),
    );
    expect(seen).toHaveLength(1);

    const entries = Array.from({ length: 10 }, (_, i) => ({
      handle: i,
      sectionKey: elementKey(`block-${i}`),
    }));
    const admission = source.setWatch(entries);
    expect(admission.dropped).toHaveLength(0);
    expect(admission.accepted).toHaveLength(10);
    const watches = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "watch");
    expect(watches).toHaveLength(2);
    expect(watches[0].entries).toHaveLength(8);
    expect(watches[1].entries).toHaveLength(2);
    expect(watches[0].revision).toBe(watches[1].revision);

    childMessage({
      type: "geometry",
      revision: watches[0].revision,
      seq: 0,
      entries: [
        { handle: 0, state: "visible", rect: { x: 205, y: 205, width: 100, height: 40 } },
        { handle: 1, state: "hidden" },
        { handle: 2, state: "missing" },
      ],
    });
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual([
      { handle: 0, state: "visible" },
      { handle: 1, state: "hidden" },
      { handle: 2, state: "missing" },
    ]);
    unsub();
  });

  it("keeps the blocks that did not move, and never lends a position to another block", () => {
    const { source, childMessage } = bindSource();
    const rect = (y: number) => ({ x: 10, y, width: 100, height: 20 });
    let last: Array<{ handle: number; y?: number }> = [];
    source.subscribeGeometry((entries) => {
      last = entries.map((entry) => ({ handle: entry.handle, y: entry.rect?.y }));
    });
    source.setWatch([
      { handle: 0, sectionKey: elementKey("a") },
      { handle: 1, sectionKey: elementKey("b") },
    ]);
    childMessage({ type: "geometry", revision: 1, seq: 0, entries: [
      { handle: 0, state: "visible", rect: rect(40) },
      { handle: 1, state: "visible", rect: rect(80) },
    ] });
    childMessage({ type: "geometry", revision: 1, seq: 1, entries: [
      { handle: 1, state: "visible", rect: rect(90) },
    ] });
    expect(last).toEqual([{ handle: 0, y: 40 }, { handle: 1, y: 90 }]);

    source.setWatch([
      { handle: 0, sectionKey: elementKey("new") },
      { handle: 1, sectionKey: elementKey("a") },
    ]);
    source.subscribeGeometry((entries) => {
      last = entries.map((entry) => ({ handle: entry.handle, y: entry.rect?.y }));
    });
    expect(last).toEqual([{ handle: 1, y: 40 }]);
  });

  it("ends the capture when the child disarms it, but not on a stale pick id", async () => {
    const { source, port, childMessage } = bindSource();
    const capture = source.capture(RELEASE);
    const { pickId } = JSON.parse(port.posted.at(-1)!);
    let settled = false;
    void capture.then(() => (settled = true));
    childMessage({ type: "disarmed", pickId: "pick-other", reason: "escape" });
    await Promise.resolve();
    expect(settled).toBe(false);
    childMessage({ type: "disarmed", pickId, reason: "escape" });
    await expect(capture).resolves.toBeNull();
  });

  it("drops non-element and cross-edition sel-only keys instead of sending them", () => {
    const { source, port } = bindSource();
    const textKey = encodeAnchor({ t: "text", q: { exact: "hello" }, v: RELEASE });
    const staleSelKey = encodeAnchor({ t: "element", sel: "p:nth-of-type(9)", v: "older-edition" });
    const admission = source.setWatch([
      { handle: 0, sectionKey: textKey },
      { handle: 1, sectionKey: staleSelKey },
      { handle: 2, sectionKey: elementKey("kept") },
    ]);
    expect(admission.accepted.map((entry) => entry.handle)).toEqual([2]);
    expect(admission.dropped.map((entry) => entry.handle).sort()).toEqual([0, 1]);
    const watches = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "watch");
    expect(watches).toHaveLength(1);
    expect(watches[0].entries.map((entry: { handle: number }) => entry.handle)).toEqual([2]);
  });

  it("caps the watch at 128 handles and reports the remainder as over-budget", () => {
    const { source } = bindSource();
    const entries = Array.from({ length: 130 }, (_, i) => ({
      handle: i,
      sectionKey: elementKey(`block-${i}`),
    }));
    const admission = source.setWatch(entries);
    expect(admission.accepted).toHaveLength(128);
    expect(admission.dropped).toHaveLength(2);
    expect(admission.dropped.every((entry) => entry.reason === "over-budget")).toBe(true);
  });

  it("arms one capture, resolves the picked block, and reveals it", async () => {
    const { source, port, childMessage } = bindSource();
    source.setWatch([{ handle: 0, sectionKey: elementKey("picked-block") }]);
    const pending = source.capture(RELEASE);
    const arms = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "arm");
    expect(arms).toHaveLength(1);

    const key = elementKey("picked-block");
    childMessage({
      type: "picked",
      pickId: arms[0].pickId,
      sectionKey: key,
      rect: { x: 205, y: 205, width: 120, height: 40 },
    });
    const pick = await pending;
    expect(pick?.sectionKey).toBe(key);
    expect(pick?.rect).toMatchObject({ x: 205, y: 205 });

    source.reveal(0);
    const reveals = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "reveal");
    expect(reveals).toEqual([{ type: "reveal", handle: 0 }]);
  });

  it("resolves null on cancel and refuses a second concurrent capture", async () => {
    const { source, port } = bindSource();
    const first = source.capture(RELEASE);
    const second = source.capture(RELEASE);
    await expect(second).resolves.toBeNull();
    source.cancelCapture();
    await expect(first).resolves.toBeNull();
    const cancels = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "cancel");
    expect(cancels).toHaveLength(1);
  });

  it("resolves null when the port is not bound and flushes a queued watch on bind", () => {
    const frameWindow = {};
    const { source, host } = createReviewFrameSource({
      targetOrigin: ORIGIN,
      release: RELEASE,
      frameWindow,
    });
    const admission = source.setWatch([{ handle: 0, sectionKey: elementKey("early") }]);
    expect(admission.accepted).toHaveLength(1);

    const hello = host.beginHandshake();
    expect(
      host.handleWindowEvent({
        source: frameWindow,
        origin: ORIGIN,
        data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce },
        portCount: 0,
      }).outcome,
    ).toBe("send-bind");
    const port = fakePort();
    host.attachPort(port, 1);
    host.handlePortText(JSON.stringify({ type: "ack", nonce: hello.nonce }));
    expect(host.getPhase()).toBe("bound");
    source.flush();
    const watches = port.posted.map((raw) => JSON.parse(raw)).filter((m) => m.type === "watch");
    expect(watches).toHaveLength(1);
    expect(watches[0].entries.map((entry: { handle: number }) => entry.handle)).toEqual([0]);
    source.dispose();
  });
});
