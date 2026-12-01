import { describe, expect, it } from "vitest";

import {
  FRAME_PROTOCOL,
  GEOMETRY_MESSAGE_BURST,
  GEOMETRY_MESSAGES_PER_SECOND,
  HANDSHAKE_MAX_ATTEMPTS,
  HANDSHAKE_TIMEOUT_MS,
  MAX_ACTIVE_WATCH_HANDLES,
  MAX_GEOMETRY_ENTRIES_PER_MESSAGE,
  MAX_PORT_MESSAGE_BYTES,
  MAX_WATCH_ENTRIES_PER_MESSAGE,
  intersectRectWithViewport,
  isHttpsOrigin,
  isSafeSelector,
  isValidStableId,
  parseBoundedPortMessage,
  validateChildPortMessage,
  validateParentPortMessage,
  validateWindowMessage,
} from "../src/index.js";

describe("bridge message limits (DESIGN §49)", () => {
  it("pins the agreed budgets as constants", () => {
    expect(MAX_PORT_MESSAGE_BYTES).toBe(32 * 1024);
    expect(MAX_WATCH_ENTRIES_PER_MESSAGE).toBe(8);
    expect(MAX_GEOMETRY_ENTRIES_PER_MESSAGE).toBe(64);
    expect(MAX_ACTIVE_WATCH_HANDLES).toBe(128);
    expect(GEOMETRY_MESSAGES_PER_SECOND).toBe(30);
    expect(GEOMETRY_MESSAGE_BURST).toBe(4);
    expect(HANDSHAKE_TIMEOUT_MS).toBe(3000);
    expect(HANDSHAKE_MAX_ATTEMPTS).toBe(2);
  });

  it("rejects oversized, non-ASCII and non-string port payloads", () => {
    expect(parseBoundedPortMessage("x".repeat(MAX_PORT_MESSAGE_BYTES + 1)).ok).toBe(false);
    expect(parseBoundedPortMessage("héllo").ok).toBe(false);
    expect(parseBoundedPortMessage(42).ok).toBe(false);
    expect(parseBoundedPortMessage(null).ok).toBe(false);
    expect(parseBoundedPortMessage(["geometry"]).ok).toBe(false);
    expect(parseBoundedPortMessage("{oops").ok).toBe(false);
    expect(parseBoundedPortMessage(JSON.stringify({ type: "geometry" })).ok).toBe(true);
  });

  it("rejects unknown fields on every port verb", () => {
    const watch = {
      type: "watch",
      revision: 0,
      part: 0,
      final: true,
      entries: [],
      extra: 1,
    };
    expect(validateParentPortMessage(watch).ok).toBe(false);
    const geometry = { type: "geometry", revision: 0, seq: 0, entries: [], extra: 1 };
    expect(validateChildPortMessage(geometry).ok).toBe(false);
    const picked = {
      type: "picked",
      pickId: "p1",
      sectionKey: "a1:eA",
      rect: { x: 0, y: 0, width: 1, height: 1 },
      quote: "smuggled",
    };
    expect(validateChildPortMessage(picked).ok).toBe(false);
  });

  it("validates the child-side disarm verb (Escape/timeout)", () => {
    expect(validateChildPortMessage({ type: "disarmed", pickId: "p1", reason: "escape" }).ok).toBe(true);
    expect(validateChildPortMessage({ type: "disarmed", pickId: "p1", reason: "timeout" }).ok).toBe(true);
    expect(validateChildPortMessage({ type: "disarmed", pickId: "p1", reason: "other" }).ok).toBe(false);
    expect(validateChildPortMessage({ type: "disarmed", pickId: "", reason: "escape" }).ok).toBe(false);
    expect(validateChildPortMessage({ type: "disarmed", pickId: "p1", reason: "escape", extra: 1 }).ok).toBe(false);
  });

  it("rejects unknown window fields and wrong protocols", () => {
    const nonce = "abcdefghijklmnopqrstuv";
    expect(validateWindowMessage({ protocol: FRAME_PROTOCOL, kind: "hello", nonce, release: "r1", extra: 1 }).ok).toBe(false);
    expect(validateWindowMessage({ protocol: "other", kind: "hello", nonce, release: "r1" }).ok).toBe(false);
    expect(validateWindowMessage({ protocol: FRAME_PROTOCOL, kind: "hello", nonce: "short", release: "r1" }).ok).toBe(false);
    expect(validateWindowMessage({ protocol: FRAME_PROTOCOL, kind: "ready", nonce }).ok).toBe(true);
  });
});

describe("origin validation", () => {
  it("accepts exact HTTPS origins and refuses opaque or plain HTTP", () => {
    expect(isHttpsOrigin("https://abc123.pages.sent-tech.ca")).toBe(true);
    expect(isHttpsOrigin("https://pages.sent-tech.ca:8443")).toBe(true);
    expect(isHttpsOrigin("null")).toBe(false);
    expect(isHttpsOrigin("")).toBe(false);
    expect(isHttpsOrigin("http://localhost:3000")).toBe(false);
    expect(isHttpsOrigin("https://user@example.com")).toBe(false);
    expect(isHttpsOrigin("not a url")).toBe(false);
    expect(isHttpsOrigin(undefined)).toBe(false);
  });
});

describe("codec-aligned stable-id validation (REVIEW-wonder P1)", () => {
  it("accepts any non-empty id without charset restriction", () => {
    expect(isValidStableId("B")).toBe(true);
    expect(isValidStableId("cle-pages")).toBe(true);
    // The codec accepts every non-empty `aid`; exotic but valid DS pins pass.
    expect(isValidStableId("B n°1 — §2")).toBe(true);
    expect(isValidStableId("")).toBe(false);
    expect(isValidStableId(42)).toBe(false);
    expect(isValidStableId("x".repeat(513))).toBe(false);
  });
});

describe("picked selector validation (DESIGN §51)", () => {
  it("accepts scope, one safe id and bounded tag chains", () => {
    expect(isSafeSelector(":scope")).toBe(true);
    expect(isSafeSelector("#cle-pages")).toBe(true);
    expect(isSafeSelector("section:nth-of-type(1) > p:nth-of-type(2)")).toBe(true);
    expect(isSafeSelector("svg:nth-of-type(1) > g:nth-of-type(3) > rect:nth-of-type(12)")).toBe(true);
  });

  it("rejects arbitrary CSS, URLs and over-long paths", () => {
    expect(isSafeSelector("")).toBe(false);
    expect(isSafeSelector("script")).toBe(false);
    expect(isSafeSelector(".class")).toBe(false);
    expect(isSafeSelector("#id .child")).toBe(false);
    expect(isSafeSelector("https://evil.example/x")).toBe(false);
    expect(isSafeSelector("p:nth-of-type(0)")).toBe(false);
    expect(isSafeSelector("p:nth-of-type(1) > *[data-x]")).toBe(false);
    const long = Array.from({ length: 33 }, () => "p:nth-of-type(1)").join(" > ");
    expect(isSafeSelector(long)).toBe(false);
  });
});

describe("visible rect intersection", () => {
  it("clips to the frame and discards empty intersections", () => {
    expect(intersectRectWithViewport({ x: 10, y: 10, width: 20, height: 20 }, { width: 100, height: 100 })).toEqual({
      x: 10,
      y: 10,
      width: 20,
      height: 20,
    });
    expect(intersectRectWithViewport({ x: -10, y: -10, width: 20, height: 20 }, { width: 100, height: 100 })).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
    expect(intersectRectWithViewport({ x: 200, y: 0, width: 10, height: 10 }, { width: 100, height: 100 })).toBe(null);
    expect(intersectRectWithViewport({ x: 0, y: 0, width: 0, height: 10 }, { width: 100, height: 100 })).toBe(null);
    expect(intersectRectWithViewport({ x: NaN, y: 0, width: 10, height: 10 }, { width: 100, height: 100 })).toBe(null);
  });
});
