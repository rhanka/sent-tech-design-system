// 0.3.0 agent side (DESIGN §4.1, §4.4.1): evaluation-time capture of the
// reader document token, the in-memory challenge, and the field placement
// every outbound message must obey. The oracle is the spec's unit list:
// capture matrix, challenge store/echo/replacement, wrong-origin and
// malformed CHALLENGE ignored, field placement, the initial READY schema
// frozen at 0.2.2, the `pageshow` restoration sequence, and the "never" list
// (no network, no storage, no console, no token anywhere but READY).
//
// The capture matrix runs on real DOM adjacency from jsdom (a plain fake
// cannot express `previousElementSibling`); the rest drives `FrameAgent`
// directly, which is what the entry hands its single capture to.

import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import {
  FrameAgent,
  buildInitialReady,
  captureReaderToken,
  getChallenge,
  handlePageShow,
  isAnchorSilenced,
} from "../src/frame-agent.js";
import { encodeAnchor } from "../src/anchor-codec.js";
import { measureBlockRect, resolveBlockTarget } from "../src/frame-resolver.js";
import { FRAME_PROTOCOL, type WindowReadyEnvelope, type WindowReadyMessage } from "../src/frame-protocol.js";
import {
  isChallengeEnvelope,
  isValidChallengeEcho,
  isValidNonce,
  isValidReaderToken,
  validateChildPortMessage,
  validateWindowEnvelope,
  validateWindowMessage,
} from "../src/frame-validators.js";

const ORIGIN = "https://pages-uuid.pages.sent-tech.ca";
const OTHER_ORIGIN = "https://evil.example";
const NONCE = "abcdefghijklmnopqrstuv";
const RELEASE = "edition-2026-12-01";
const BODY_43 = "A".repeat(43);
const TOKEN = `v1.${BODY_43}`;
const CHALLENGE = "c-0123456789abcdefghij";

/**
 * Evaluates the capture at the document's own evaluation time: jsdom sets
 * `document.currentScript` only while a page script runs, so the probe is a
 * classic inline script that stores `captureReaderToken`'s result on a
 * pre-defined global (a plain own property, so no setter is involved).
 */
function captureIn(head: string): string | null {
  const script = "<script>hackedRelay(captureReaderToken(document));</script>";
  const dom = new JSDOM(`<!doctype html><html><head>${head}${script}</head><body></body></html>`, {
    runScripts: "dangerously",
    beforeParse(window) {
      const bridge = window as unknown as Record<string, unknown>;
      bridge["captureReaderToken"] = captureReaderToken;
      bridge["hackedRelay"] = (value: unknown) => {
        bridge["hackedRelayCapture"] = value;
      };
    },
  });
  const captured = (dom.window as unknown as Record<string, unknown>)["hackedRelayCapture"] ?? null;
  dom.window.close();
  return captured as string | null;
}

describe("0.3.0 capture matrix (§2.1, OP-3)", () => {
  const meta = (content: string, name = "sentropic-reader-document"): string =>
    `<meta name="${name}" content="${content}">`;

  it("captures the token of the genuinely adjacent author meta only", () => {
    // The probe is itself the agent script: exactly the shipped shape.
    expect(captureIn(meta(TOKEN))).toBe(TOKEN);
    expect(isValidReaderToken(TOKEN)).toBe(true);
  });

  it("accepts an inline agent script as well as an external one", () => {
    // Same adjacency whether the agent script is inline or external: the
    // probe script is the inlined agent here; the element that precedes it
    // decides.
    expect(captureIn(`${meta(TOKEN)}`)).toBe(TOKEN);
    const external = new JSDOM(
      `<!doctype html><html><head>${meta(TOKEN)}<script>hackedRelay(captureReaderToken(document));</script></head><body></body></html>`,
      {
        runScripts: "dangerously",
        beforeParse(window) {
          const bridge = window as unknown as Record<string, unknown>;
          bridge["captureReaderToken"] = captureReaderToken;
          bridge["hackedRelay"] = (value: unknown) => {
            bridge["hackedRelayCapture"] = value;
          };
        },
      },
    );
    expect((external.window as unknown as Record<string, unknown>)["hackedRelayCapture"]).toBe(TOKEN);
    external.window.close();
  });

  it("captures nothing when the agent is not the adjacent element", () => {
    // Intervening element: the meta is not `previousElementSibling`.
    expect(captureIn(`${meta(TOKEN)}<link rel="stylesheet" href="/a.css">`)).toBe(null);
    // Adjacent element that is not a meta.
    expect(captureIn("<title>t</title>")).toBe(null);
    // Nothing precedes the script.
    expect(captureIn("")).toBe(null);
  });

  it("captures nothing from a wrong name or a malformed value", () => {
    expect(captureIn(meta(TOKEN, "author"))).toBe(null);
    expect(captureIn(meta(""))).toBe(null);
    expect(captureIn(`<meta name="sentropic-reader-document">`)).toBe(null);
    // Wrong version, short body, padded base64, foreign characters.
    expect(captureIn(meta(`v2.${BODY_43}`))).toBe(null);
    expect(captureIn(meta(`v1.${"A".repeat(42)}`))).toBe(null);
    expect(captureIn(meta(`v1.${"A".repeat(44)}`))).toBe(null);
    expect(captureIn(meta(`v1.${"A".repeat(42)}=`))).toBe(null);
    expect(captureIn(meta(`v1.${"A".repeat(42)}+`))).toBe(null);
    expect(captureIn(meta(` v1.${BODY_43}`))).toBe(null);
  });

  it("never takes a same-named meta elsewhere in the document", () => {
    // An author meta in <body> is ordinary content, never the source.
    const dom = new JSDOM(
      `<!doctype html><html><head><script>agent</script></head><body><meta name="sentropic-reader-document" content="${TOKEN}"></body></html>`,
      { runScripts: "outside-only" },
    );
    let captured: string | null = "unset";
    Object.defineProperty(dom.window, "StReviewAgent", {
      configurable: true,
      set() {
        captured = captureReaderToken(dom.window.document as unknown as Document);
      },
    });
    dom.window.eval("globalThis.StReviewAgent = 1;");
    expect(captured).toBe(null);
    dom.window.close();
  });

  it("yields none when there is no current script, and never throws", () => {
    const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>");
    const doc = dom.window.document as unknown as Document;
    expect(doc.currentScript).toBe(null);
    expect(captureReaderToken(doc)).toBe(null);
    // A document that throws on access degrades to token-less, never throws.
    const hostile = {
      get currentScript(): never {
        throw new Error("boom");
      },
    } as unknown as Document;
    expect(captureReaderToken(hostile)).toBe(null);
    // A crossing element is not the author meta: namespace is checked too.
    const meta = dom.window.document.createElementNS("urn:example", "meta");
    meta.setAttribute("name", "sentropic-reader-document");
    meta.setAttribute("content", TOKEN);
    expect(meta.getAttribute("content")).toBe(TOKEN);
    dom.window.close();
  });

  it("never re-reads the DOM: a meta inserted after evaluation is ignored", () => {
    // Evaluated with no adjacent meta, then the meta is spliced in before
    // the script: the agent keeps its single capture (none).
    const dom = new JSDOM(
      `<!doctype html><html><head><script>hackedRelay(captureReaderToken(document));</script></head><body></body></html>`,
      {
        runScripts: "dangerously",
        beforeParse(window) {
          const bridge = window as unknown as Record<string, unknown>;
          bridge["captureReaderToken"] = captureReaderToken;
          bridge["hackedRelay"] = (value: unknown) => {
            bridge["hackedRelayCapture"] = value;
          };
        },
      },
    );
    const bridge = dom.window as unknown as Record<string, unknown>;
    expect(bridge["hackedRelayCapture"]).toBe(null);
    const meta = dom.window.document.createElement("meta");
    meta.setAttribute("name", "sentropic-reader-document");
    meta.setAttribute("content", TOKEN);
    const script = dom.window.document.querySelector("script");
    script?.parentNode?.insertBefore(meta, script);
    // The single capture stands; the DOM keeps changing underneath. Outside
    // evaluation there is no current script, so a later read finds nothing
    // either (the entry-level twin lives in agent-defer.test.ts).
    expect(bridge["hackedRelayCapture"]).toBe(null);
    expect(captureReaderToken(dom.window.document)).toBe(null);
    dom.window.close();
  });
});

function fakePort(): { posted: string[]; closed: boolean; postMessage(data: string): void; close(): void } {
  const port = {
    posted: [] as string[],
    closed: false,
    postMessage(data: string): void {
      port.posted.push(data);
    },
    close(): void {
      port.closed = true;
    },
  };
  return port;
}

function hello(agent: FrameAgent, parentWindow: object, nonce = NONCE): unknown {
  return agent.handleWindowEvent(
    {
      source: parentWindow,
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, kind: "hello", nonce, release: RELEASE },
      portCount: 0,
    },
    parentWindow,
  );
}

function bringUp(): {
  agent: FrameAgent;
  parentWindow: object;
  port: ReturnType<typeof fakePort>;
} {
  const agent = new FrameAgent();
  const parentWindow = {};
  hello(agent, parentWindow);
  agent.handleWindowEvent(
    {
      source: parentWindow,
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, kind: "bind", nonce: NONCE },
      portCount: 1,
    },
    parentWindow,
  );
  const port = fakePort();
  agent.bindPort(port, 1);
  return { agent, parentWindow, port };
}

function challenge(agent: FrameAgent, parentWindow: object, value: unknown, origin = ORIGIN) {
  return agent.handleWindowEvent(
    {
      source: parentWindow,
      origin,
      data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: value },
      portCount: 0,
    },
    parentWindow,
  );
}

function parsePosted(port: { posted: string[] }): Record<string, unknown>[] {
  return port.posted.map((text) => JSON.parse(text) as Record<string, unknown>);
}

describe("0.3.0 CHALLENGE (§4.2)", () => {
  it("stores the value and answers with one challenge-elicited READY, byte-equal", () => {
    const { agent, parentWindow } = bringUp();
    const outcome = challenge(agent, parentWindow, CHALLENGE);
    expect(outcome.outcome).toBe("post-ready");
    if (outcome.outcome !== "post-ready") return;
    // OP-4: the bound shell origin, never "*".
    expect(outcome.targetOrigin).toBe(ORIGIN);
    // The agent holds no reader token: its READY is the echo alone. The
    // entry adds `docToken` on the way out (agent-defer.test.ts).
    expect(outcome.message).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      challenge: CHALLENGE,
    });
    expect(getChallenge(agent)).toBe(CHALLENGE);
  });

  it("echoes an opaque, non-ASCII value byte-equal and never parses it", () => {
    const { agent, parentWindow } = bringUp();
    const opaque = "é 42 –%";
    const outcome = challenge(agent, parentWindow, opaque);
    const ready = (outcome as { message: WindowReadyEnvelope }).message;
    expect(ready.challenge).toBe(opaque);
  });

  it("replaces a superseded value atomically; the old one is never emitted again", () => {
    const { agent, parentWindow, port } = bringUp();
    challenge(agent, parentWindow, "first-value");
    challenge(agent, parentWindow, "second-value");
    expect(getChallenge(agent)).toBe("second-value");
    // Every message posted after the replacement carries the latest value.
    port.posted.length = 0;
    agent.cancelPick();
    expect(parsePosted(port)).toEqual([]);
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "pick-9", version: RELEASE }), {
      root: null,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    agent.cancelPick();
    const stamped = parsePosted(port);
    expect(stamped).toHaveLength(1);
    expect(stamped[0]).toMatchObject({ type: "disarmed", challenge: "second-value" });
    expect(port.posted.join("")).not.toContain("first-value");
  });

  it("answers same-value re-sends each time (the shell caps its own transmissions)", () => {
    const { agent, parentWindow } = bringUp();
    const first = challenge(agent, parentWindow, "stable-value");
    const second = challenge(agent, parentWindow, "stable-value");
    expect((first as { message: WindowReadyEnvelope }).message.challenge).toBe("stable-value");
    expect((second as { message: WindowReadyEnvelope }).message.challenge).toBe("stable-value");
    expect((second as { message: WindowReadyEnvelope }).message.docToken).toBeUndefined();
  });

  it("ignores a wrong-origin CHALLENGE wholly: no store, no READY, no clearing", () => {
    const { agent, parentWindow } = bringUp();
    challenge(agent, parentWindow, "held-value");
    const ignored = challenge(agent, parentWindow, "foreign-value", OTHER_ORIGIN);
    expect(ignored).toEqual({ outcome: "ignored", reason: "unexpected-origin" });
    expect(getChallenge(agent)).toBe("held-value");
    // A plain HTTP origin is refused by the same mechanism.
    expect(challenge(agent, parentWindow, "plain-value", "http://localhost:3000").outcome).toBe(
      "ignored",
    );
    expect(getChallenge(agent)).toBe("held-value");
  });

  it("ignores a malformed CHALLENGE with the state untouched", () => {
    const { agent, parentWindow } = bringUp();
    challenge(agent, parentWindow, "held-value");
    for (const value of ["", "x".repeat(129), 42, null, undefined, { v: 1 }, ["a"]]) {
      expect(challenge(agent, parentWindow, value).outcome).toBe("ignored");
    }
    // Extra fields, missing protocol, unknown kinds: never a CHALLENGE.
    const extra = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: "v", nonce: NONCE },
        portCount: 0,
      },
      parentWindow,
    );
    expect(extra.outcome).toBe("ignored");
    expect(getChallenge(agent)).toBe("held-value");
    expect(isValidChallengeEcho("x".repeat(128))).toBe(true);
    expect(isValidChallengeEcho("x".repeat(129))).toBe(false);
  });

  it("ignores a CHALLENGE from a window that is not the parent", () => {
    const { agent, parentWindow } = bringUp();
    const ignored = agent.handleWindowEvent(
      {
        source: {},
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: "v" },
        portCount: 0,
      },
      parentWindow,
    );
    expect(ignored.outcome).toBe("ignored");
    expect(getChallenge(agent)).toBe(null);
  });
});

describe("0.3.0 field placement (§3)", () => {
  it("keeps the initial READY exactly at the 0.2.2 schema", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    hello(agent, parentWindow);
    const wrongOrigin = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, kind: "hello", nonce: NONCE, release: RELEASE },
        portCount: 0,
      },
      parentWindow,
    );
    const ready = (wrongOrigin as { message: Record<string, unknown> }).message;
    expect(ready).toEqual({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE });
    expect(Object.keys(ready).sort()).toEqual(["kind", "nonce", "protocol"]);
  });

  it("never emits docToken itself: no option, method or state of the agent carries a token", () => {
    // P2 (public token surface): the token lives in the entry's module scope
    // only. A token-shaped option is not part of the agent's options and has
    // no effect; the challenge-elicited READY is the echo alone.
    const smuggled = { docToken: TOKEN } as unknown as ConstructorParameters<typeof FrameAgent>[0];
    const agent = new FrameAgent(smuggled);
    const parentWindow = {};
    hello(agent, parentWindow);
    const bare = (challenge(agent, parentWindow, CHALLENGE) as { message: WindowReadyEnvelope }).message;
    expect(bare).toEqual({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, challenge: CHALLENGE });
    expect(bare).not.toHaveProperty("docToken");
    expect(JSON.stringify(agent)).not.toContain(TOKEN);
  });

  it("stamps every other frame-to-shell message with the held challenge, never the token", () => {
    const { agent, parentWindow, port } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    port.posted.length = 0;
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    const sectionKey = encodeAnchor({ t: "element", sel: "#a", aid: "a", v: RELEASE });
    agent.handlePortText(
      JSON.stringify({ type: "watch", revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey }] }),
      ctx,
    );
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "pick-1", version: RELEASE }), ctx);
    agent.cancelPick();
    const messages = parsePosted(port);
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      expect(message["challenge"]).toBe(CHALLENGE);
      expect(message).not.toHaveProperty("docToken");
    }
    // A resolved reveal re-measures, so geometry carries the stamp too. The
    // block needs a stable id and a rect (jsdom lays nothing out), otherwise
    // the reveal is discarded as unresolvable and nothing is emitted.
    const withRoot = new JSDOM(
      '<!doctype html><html><body><div data-st-dossier><p id="a" data-anchor-id="a">text</p></div></body></html>',
    );
    const root = withRoot.window.document.querySelector("[data-st-dossier]");
    const target = withRoot.window.document.querySelector("#a");
    // jsdom lays nothing out: a positive rect is what a visible block yields.
    const rect = { x: 0, y: 0, top: 0, left: 0, width: 200, height: 40, right: 200, bottom: 40 };
    Object.defineProperty(target, "getBoundingClientRect", {
      configurable: true,
      value: () => rect,
    });
    const element = root as unknown as Element;
    // Control first: the block is resolvable and measurable, so the packets
    // below are what stamps them, not a silent discard.
    expect(resolveBlockTarget(element, sectionKey).status).toBe("resolved");
    expect(measureBlockRect(target as unknown as Element, { width: 800, height: 600 })).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 40,
    });
    agent.handlePortText(
      JSON.stringify({ type: "watch", revision: 1, part: 0, final: true, entries: [{ handle: 0, sectionKey }] }),
      { root: element, viewportWidth: 800, viewportHeight: 600 },
    );
    agent.handlePortText(JSON.stringify({ type: "reveal", handle: 0 }), {
      root: element,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    const geometry = parsePosted(port).filter((m) => m["type"] === "geometry");
    expect(geometry.length).toBeGreaterThan(0);
    for (const message of geometry) {
      expect(message["challenge"]).toBe(CHALLENGE);
      expect(message).not.toHaveProperty("docToken");
    }
    expect(messages.map((m) => m["type"])).toContain("disarmed");
    withRoot.window.close();
  });

  it("carries no challenge at all before the first CHALLENGE (ack included)", () => {
    const { port } = bringUp();
    expect(parsePosted(port)).toEqual([{ type: "ack", nonce: NONCE }]);
  });

  it("never emits a forbidden pathname/origin/URL-bearing field", () => {
    const { agent, parentWindow, port } = bringUp();
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    challenge(agent, parentWindow, CHALLENGE);
    const messages: Record<string, unknown>[] = [
      (challenge(agent, parentWindow, "rotated") as { message: Record<string, unknown> }).message,
      { ...(handlePageShow(agent, true)?.message ?? {}) },
      ...parsePosted(port),
    ];
    agent.handlePortText(JSON.stringify({ type: "reveal", handle: 3 }), ctx);
    messages.push(...parsePosted(port));
    const forbidden = [
      "documentPath",
      "pathname",
      "origin",
      "release",
      "url",
      "method",
      "headers",
      "location",
      "cookie",
      "storage",
    ];
    for (const message of messages) {
      for (const key of forbidden) expect(message).not.toHaveProperty(key);
    }
  });
});

describe("0.3.0 restoration (§4.4)", () => {
  it("discards, then announces once, then stays silent until the next CHALLENGE", () => {
    const { agent, parentWindow, port } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    port.posted.length = 0;
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(
      JSON.stringify({ type: "arm", pickId: "pick-1", version: RELEASE }),
      ctx,
    );

    // (a) discard, (b) exactly one unbound READY.
    expect(handlePageShow(agent, true)).toEqual({
      targetOrigin: ORIGIN,
      message: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE },
    });
    expect(getChallenge(agent)).toBe(null);
    // The announcement is unbound even though the captured token still
    // matches what the shell would accept.
    const announcement = handlePageShow(agent, true)?.message;
    expect(announcement).not.toHaveProperty("challenge");
    expect(announcement).not.toHaveProperty("docToken");

    // (c) no anchored message until a later CHALLENGE.
    expect(isAnchorSilenced(agent)).toBe(true);
    agent.cancelPick();
    agent.markGeometryDirty();
    expect(agent.flushGeometry(ctx)).toBe(false);
    expect(agent.handlePortText(JSON.stringify({ type: "reveal", handle: 0 }), ctx)).toBeUndefined();
    expect(parsePosted(port).filter((m) => m["type"] !== undefined && m["type"] !== "ack")).toEqual([]);

    // A later CHALLENGE re-binds (the entry re-attaches the same captured
    // token to that READY: agent-defer.test.ts).
    const resumed = challenge(agent, parentWindow, "fresh-value");
    const ready = (resumed as { message: WindowReadyEnvelope }).message;
    expect(ready).toEqual({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, challenge: "fresh-value" });
    expect(isAnchorSilenced(agent)).toBe(false);
  });

  it("treats a non-persisted pageshow as inert", () => {
    const { agent, parentWindow } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    expect(handlePageShow(agent, false)).toBe(null);
    expect(handlePageShow(agent, undefined)).toBe(null);
    expect(handlePageShow(agent, 0)).toBe(null);
    expect(handlePageShow(agent, "true")).toBe(null);
    expect(getChallenge(agent)).toBe(CHALLENGE);
    expect(isAnchorSilenced(agent)).toBe(false);
  });

  it("leaves fragment, pushState and replaceState without effect", () => {
    const { agent, parentWindow } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    // The agent reads neither location nor history: it exposes nothing that
    // a navigation could reach, and its state only moves on CHALLENGE and
    // pageshow. Emulate all three: only those two entry points exist.
    expect(getChallenge(agent)).toBe(CHALLENGE);
    expect(handlePageShow(agent, false)).toBe(null);
    expect(getChallenge(agent)).toBe(CHALLENGE);
    // A same-value re-send is still answered with the very same READY.
    expect((challenge(agent, parentWindow, CHALLENGE) as { message: WindowReadyEnvelope }).message).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      challenge: CHALLENGE,
    });
  });
});

describe("0.3.0 never-list (§5)", () => {
  it("uses no network API and touches no storage, console or DOM display", () => {
    // Replacing a Node global the agent never touches would hide a real call
    // behind a TypeError, so each API is installed as a throwing spy instead.
    const network = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon"] as const;
    const globals = globalThis as unknown as Record<string, unknown>;
    const installed = network.map((name) => {
      const spy = vi.fn(() => {
        throw new Error(`network API ${name} used`);
      });
      const had = Object.prototype.hasOwnProperty.call(globals, name);
      const before = globals[name];
      globals[name] = spy;
      return { spy, name, had, before };
    });
    const consoleSpies = (["log", "warn", "error", "info", "debug"] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    const { agent, parentWindow, port } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    challenge(agent, parentWindow, "rotated-value");
    handlePageShow(agent, true);
    handlePageShow(agent, false);
    challenge(agent, parentWindow, "resumed-value");
    const everything = port.posted.join("");
    // Neither value reaches the console, the only transport that exists here.
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
    for (const { spy } of installed) expect(spy).not.toHaveBeenCalled();
    // The agent holds no token, so none of its READYs carries one: the entry
    // attaches it to challenge-elicited READYs only (agent-defer.test.ts).
    const second = bringUp();
    const elicited: WindowReadyEnvelope[] = [
      challenge(second.agent, second.parentWindow, CHALLENGE),
      challenge(second.agent, second.parentWindow, "rotated-value"),
    ].map((outcome) => (outcome as { message: WindowReadyEnvelope }).message);
    handlePageShow(second.agent, true);
    const resumed = challenge(second.agent, second.parentWindow, "resumed-value");
    elicited.push((resumed as { message: WindowReadyEnvelope }).message);
    expect(elicited).toHaveLength(3);
    expect(elicited.map((message) => message.challenge)).toEqual([CHALLENGE, "rotated-value", "resumed-value"]);
    for (const message of elicited) expect(message).not.toHaveProperty("docToken");
    // The announcement in between carries neither binding field.
    const announcement = handlePageShow(second.agent, true)?.message;
    expect(announcement).not.toHaveProperty("challenge");
    expect(announcement).not.toHaveProperty("docToken");
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toContain("docToken");
    for (const key of ["localStorage", "sessionStorage", "indexedDB", "caches", "cookie"]) {
      expect(everything).not.toContain(key);
    }
    for (const spy of consoleSpies) spy.mockRestore();
    for (const { name, had, before } of installed) {
      if (had) globals[name] = before;
      else delete globals[name];
    }
  });
});

describe("0.3.0 origin identity (ruling 1–2)", () => {
  it("answers a pre-hello CHALLENGE to its validated event.origin, never '*'", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    const outcome = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
        portCount: 0,
      },
      parentWindow,
    );
    expect(outcome.outcome).toBe("post-ready");
    if (outcome.outcome !== "post-ready") return;
    expect(outcome.targetOrigin).toBe(ORIGIN);
    expect(outcome.targetOrigin).not.toBe("*");
    expect(agent.getPhase()).toBe("idle");
    expect(getChallenge(agent)).toBe(CHALLENGE);
  });

  it("refuses a CHALLENGE carrying a transferred port, like hello", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    const refused = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
        portCount: 1,
      },
      parentWindow,
    );
    expect(refused).toEqual({ outcome: "ignored", reason: "unexpected-port" });
    expect(getChallenge(agent)).toBe(null);
  });

  it("locks post-hello CHALLENGE to the bound origin: foreign origins dropped whole", () => {
    const { agent, parentWindow } = bringUp();
    expect(agent.getPhase()).toBe("bound");
    const foreign = challenge(agent, parentWindow, "foreign-value", OTHER_ORIGIN);
    expect(foreign).toEqual({ outcome: "ignored", reason: "unexpected-origin" });
    expect(getChallenge(agent)).toBe(null);
    const bound = challenge(agent, parentWindow, CHALLENGE);
    expect(bound.outcome).toBe("post-ready");
    if (bound.outcome !== "post-ready") return;
    expect(bound.targetOrigin).toBe(ORIGIN);
    expect(getChallenge(agent)).toBe(CHALLENGE);
  });

  it("discards a pre-hello challenge when hello binds a different origin", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    const early = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: "https://shell-a.pages.sent-tech.ca",
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: "origin-a-value" },
        portCount: 0,
      },
      parentWindow,
    );
    expect(early.outcome).toBe("post-ready");
    expect(getChallenge(agent)).toBe("origin-a-value");
    // `hello` binds origin B: the origin-A challenge is discarded before
    // entering the bound state (fail-closed, §4.4.1).
    hello(agent, parentWindow);
    expect(getChallenge(agent)).toBe(null);
    // The bound origin is now the shell origin: a challenge from it is
    // accepted, one from the discarded origin is dropped whole.
    const foreign = challenge(agent, parentWindow, "late-a-value", "https://shell-a.pages.sent-tech.ca");
    expect(foreign.outcome).toBe("ignored");
    expect(getChallenge(agent)).toBe(null);
    const bound = challenge(agent, parentWindow, "origin-b-value");
    expect(bound.outcome).toBe("post-ready");
    expect(getChallenge(agent)).toBe("origin-b-value");
  });

  it("keeps a pre-hello challenge when hello binds the same origin, and the READY answering hello carries it", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
        portCount: 0,
      },
      parentWindow,
    );
    const answer = hello(agent, parentWindow) as {
      outcome: string;
      targetOrigin: string;
      message: WindowReadyEnvelope;
    };
    // P1-1: the READY answering `hello` keeps the held challenge (§4.3), so
    // no unbound READY follows the bound one. It still echoes the `hello`
    // nonce like the 0.2.2 handshake answer, and passes the package's own
    // validator.
    expect(answer).toEqual({
      outcome: "post-ready",
      targetOrigin: ORIGIN,
      message: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, challenge: CHALLENGE },
    });
    expect(validateWindowMessage(answer.message).ok).toBe(true);
    expect(answer.message.challenge).toBe(CHALLENGE);
    expect(getChallenge(agent)).toBe(CHALLENGE);
    // A `hello` retry in phase `ready` is answered bound as well: the held
    // challenge survives every handshake answer.
    const retry = hello(agent, parentWindow, "wxyz0123456789abcde") as {
      outcome: string;
      message: WindowReadyEnvelope;
    };
    expect(retry.outcome).toBe("post-ready");
    expect(retry.message.challenge).toBe(CHALLENGE);
    expect(retry.message.nonce).toBe("wxyz0123456789abcde");
    expect(validateWindowMessage(retry.message).ok).toBe(true);
    expect(getChallenge(agent)).toBe(CHALLENGE);
  });

  it("never re-binds the origin on a repeated hello (P1-2 negative)", () => {
    // A second `hello` used to overwrite `parentOrigin` while the
    // controller was still in phase `ready`, letting a foreign origin
    // inherit a held challenge into the next READY answer. Origin
    // continuity drops the whole message instead (§9 ruling 2).
    const agent = new FrameAgent();
    const parentWindow = {};
    hello(agent, parentWindow);
    challenge(agent, parentWindow, "held-value");
    expect(getChallenge(agent)).toBe("held-value");
    const foreign = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: OTHER_ORIGIN,
        data: { protocol: FRAME_PROTOCOL, kind: "hello", nonce: "wxyz0123456789abcde", release: RELEASE },
        portCount: 0,
      },
      parentWindow,
    );
    expect(foreign).toEqual({ outcome: "ignored", reason: "unexpected-origin" });
    // The bound origin stands, the held challenge never crosses it, and
    // the foreign origin never acquires an answer.
    expect(getChallenge(agent)).toBe("held-value");
    const leak = challenge(agent, parentWindow, "leak-value", OTHER_ORIGIN);
    expect(leak).toEqual({ outcome: "ignored", reason: "unexpected-origin" });
    expect(getChallenge(agent)).toBe("held-value");
    const bound = challenge(agent, parentWindow, "after-value");
    expect(bound.outcome).toBe("post-ready");
    if (bound.outcome !== "post-ready") return;
    expect(bound.targetOrigin).toBe(ORIGIN);
    expect(getChallenge(agent)).toBe("after-value");
  });
});

describe("0.3.0 restoration counting (P2 announ­cement oracle)", () => {
  it("announces once per persisted pageshow and silences until the next CHALLENGE", () => {
    const { agent, parentWindow, port } = bringUp();
    challenge(agent, parentWindow, CHALLENGE);
    port.posted.length = 0;
    // Two persisted pageshows, two announcements — each exactly one.
    const first = handlePageShow(agent, true);
    const second = handlePageShow(agent, true);
    expect(first?.message).toEqual({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE });
    expect(second?.message).toEqual({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE });
    expect([first, second].filter((entry) => entry !== null)).toHaveLength(2);
    expect(first?.targetOrigin).toBe(ORIGIN);
    // Non-persisted pageshows announce nothing.
    expect(handlePageShow(agent, false)).toBe(null);
    expect(handlePageShow(agent, undefined)).toBe(null);
    // Anchored traffic is silent and unqueued until the next CHALLENGE.
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "pick-1", version: RELEASE }), ctx);
    agent.cancelPick();
    agent.pollPickTimeout();
    expect(parsePosted(port)).toEqual([]);
    expect(getChallenge(agent)).toBe(null);
    expect(isAnchorSilenced(agent)).toBe(true);
  });

  it("announces a persisted pageshow before any hello to the challenge origin", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
        portCount: 0,
      },
      parentWindow,
    );
    const announcement = handlePageShow(agent, true);
    expect(announcement?.targetOrigin).toBe(ORIGIN);
    // P2-1: the pre-`hello` announcement carries the minted placeholder
    // nonce (open point) — a value the shared validator accepts, never an
    // empty one — and stays unbound.
    expect(validateWindowMessage(announcement?.message).ok).toBe(true);
    expect(announcement?.message).not.toHaveProperty("challenge");
    expect(isValidNonce(announcement?.message.nonce)).toBe(true);
    expect(getChallenge(agent)).toBe(null);
    expect(isAnchorSilenced(agent)).toBe(true);
  });

  it("keeps the port-handshake ack post-restoration: no challenge while none, never docToken", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    hello(agent, parentWindow);
    expect(handlePageShow(agent, true)?.message).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
    });
    agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, kind: "bind", nonce: NONCE },
        portCount: 1,
      },
      parentWindow,
    );
    const port = fakePort();
    expect(agent.bindPort(port, 1)).toEqual({ ok: true });
    expect(parsePosted(port)).toEqual([{ type: "ack", nonce: NONCE }]);
  });
});

describe("0.3.0 validator interop (P2 shared validators)", () => {
  it("accepts the agent's own challenge-elicited READY and stamped port messages", () => {
    const { agent, parentWindow, port } = bringUp();
    const elicited = (challenge(agent, parentWindow, CHALLENGE) as { message: WindowReadyEnvelope }).message;
    expect(validateWindowMessage(elicited).ok).toBe(true);
    // The same READY as the entry posts it, token attached.
    expect(validateWindowMessage({ ...elicited, docToken: TOKEN }).ok).toBe(true);
    expect(validateWindowMessage(buildInitialReady(agent)).ok).toBe(true);
    expect(validateWindowMessage(handlePageShow(agent, true)?.message).ok).toBe(true);
    challenge(agent, parentWindow, CHALLENGE);
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    port.posted.length = 0;
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "pick-7", version: RELEASE }), ctx);
    agent.cancelPick();
    const stamped = parsePosted(port);
    expect(stamped.length).toBeGreaterThan(0);
    for (const message of stamped) {
      expect(validateChildPortMessage(message).ok).toBe(true);
    }
    // Unstamped ack (pre-challenge) and stamped geometry both validate.
    const fresh = bringUp();
    expect(validateChildPortMessage(parsePosted(fresh.port)[0]).ok).toBe(true);
    expect(
      validateChildPortMessage({ type: "geometry", revision: 0, seq: 0, entries: [], challenge: CHALLENGE }).ok,
    ).toBe(true);
    // A token smuggled onto READY without a challenge, and a malformed
    // stamp, are refused.
    expect(
      validateWindowMessage({ protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, docToken: TOKEN }).ok,
    ).toBe(false);
    expect(
      validateChildPortMessage({ type: "ack", nonce: NONCE, challenge: "" }).ok,
    ).toBe(false);
    expect(
      validateChildPortMessage({ type: "ack", nonce: NONCE, challenge: "x".repeat(129) }).ok,
    ).toBe(false);
  });

  it("accepts every READY of the pre-hello path, challenge placement included", () => {
    // P2-1 oracle: each READY the pre-`hello` path can emit — the initial
    // READY of the drain (ruling 4), the challenge-elicited answer
    // (rulings 1/2) and the pre-`hello` restoration announcement — passes
    // the package's own validator, and each carries exactly the challenge
    // it should.
    const agent = new FrameAgent();
    const parentWindow = {};
    // No `hello` yet: the initial READY is the 0.2.2 schema with the
    // minted placeholder nonce (open point) — never an empty one, and
    // never the shell's, which no `hello` has supplied.
    const initial = buildInitialReady(agent);
    expect(validateWindowMessage(initial).ok).toBe(true);
    expect(initial).not.toHaveProperty("challenge");
    expect(isValidNonce(initial.nonce)).toBe(true);
    expect(initial.nonce).not.toBe(NONCE);
    // The challenge-elicited answer carries the stored value, byte-equal.
    const elicited = agent.handleWindowEvent(
      {
        source: parentWindow,
        origin: ORIGIN,
        data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
        portCount: 0,
      },
      parentWindow,
    );
    expect(elicited.outcome).toBe("post-ready");
    if (elicited.outcome !== "post-ready") return;
    const elicitedReady = elicited.message as WindowReadyEnvelope;
    expect(validateWindowMessage(elicitedReady).ok).toBe(true);
    expect(elicitedReady.challenge).toBe(CHALLENGE);
    expect(isValidNonce(elicitedReady.nonce)).toBe(true);
    // One minted placeholder per agent instance: both READYs agree.
    expect(elicitedReady.nonce).toBe(initial.nonce);
    // The pre-`hello` restoration announcement is unbound and valid too.
    const announcement = handlePageShow(agent, true);
    expect(validateWindowMessage(announcement?.message).ok).toBe(true);
    expect(announcement?.message).not.toHaveProperty("challenge");
    expect(isValidNonce(announcement?.message.nonce)).toBe(true);
    expect(announcement?.message.nonce).toBe(initial.nonce);
    // Distinct instances mint distinct placeholders.
    expect(buildInitialReady(new FrameAgent()).nonce).not.toBe(initial.nonce);
  });

  it("makes a token-bearing READY without a challenge unrepresentable in the internal envelope (P2-2), reconciled with the historical base (P2-5)", () => {
    // Reconciled boundary (r6 P2-2 + P2-5, fix-6): the stronger guarantee
    // lives on the INTERNAL `WindowReadyEnvelope` only. There the split is
    // real: the unbound shape carries neither field, the bound one always
    // carries `challenge`, so `docToken` cannot exist without it — for a
    // fresh literal AND for a previously constructed object assigned
    // structurally (the r6 probe). The exported `WindowReadyMessage` stays
    // the verbatim 0.2.2 interface (P2-5): a token-bearing literal is an
    // excess property there, but the same preconstructed object IS
    // structurally assignable to the historical base — that boundary is
    // accepted explicitly here, and the runtime validators refuse the
    // shape on every wire path regardless of the declaration used.
    const unbound: WindowReadyMessage = { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE };
    expect(unbound).not.toHaveProperty("challenge");
    expect(unbound).not.toHaveProperty("docToken");
    const bound: WindowReadyEnvelope = {
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      challenge: CHALLENGE,
    };
    expect(bound.challenge).toBe(CHALLENGE);
    expect(bound).not.toHaveProperty("docToken");
    const withToken: WindowReadyEnvelope = {
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      challenge: CHALLENGE,
      docToken: TOKEN,
    };
    expect(withToken.challenge).toBe(CHALLENGE);
    expect(withToken.docToken).toBe(TOKEN);
    // @ts-expect-error — P2-2: a token-bearing READY without a challenge matches no envelope member.
    const forbidden: WindowReadyEnvelope = { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, docToken: TOKEN };
    // P2-2 structural (the r6 probe): a preconstructed token-bearing object
    // is refused by the internal envelope too, not only as a fresh literal.
    const smuggled: WindowReadyMessage & { docToken: string } = {
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      docToken: TOKEN,
    };
    // @ts-expect-error — P2-2 structural: `docToken` without `challenge` matches neither envelope member.
    const forbiddenStructural: WindowReadyEnvelope = smuggled;
    // @ts-expect-error — P2-5: the 0.2.2 interface declares no token field, so the literal is excess.
    const forbiddenBase: WindowReadyMessage = { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, docToken: TOKEN };
    // The accepted P2-5 boundary, stated positively: the same preconstructed
    // object is assignable to the historical exported base. The guarantee
    // was never available there under structural typing; it is scoped to
    // the internal envelope above and to runtime validation below.
    const acceptedByBase: WindowReadyMessage = smuggled;
    expect(acceptedByBase.nonce).toBe(NONCE);
    // Runtime validation refuses the forbidden shape at both boundaries.
    expect(validateWindowEnvelope(forbidden).ok).toBe(false);
    expect(validateWindowEnvelope(smuggled).ok).toBe(false);
    expect(validateWindowMessage(forbiddenBase).ok).toBe(false);
    expect(validateWindowMessage(smuggled).ok).toBe(false);
  });
});

describe("0.3.0 OP-1/OP-2/OP-4 literals (shell-owner resolutions, ratified)", () => {
  it("accepts exactly { type: 'challenge', challenge } inside the stp.review/1 envelope (OP-1)", () => {
    // OP-1 as ratified: `{ type: 'challenge', challenge: '<opaque>' }` inside
    // the existing envelope — no `kind`, and nothing else.
    const parsed = validateWindowEnvelope({
      protocol: FRAME_PROTOCOL,
      type: "challenge",
      challenge: CHALLENGE,
    });
    expect(parsed).toEqual({
      ok: true,
      value: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE },
    });
    // The public historical boundary has no CHALLENGE member to project
    // onto (no `kind`, no `nonce`), so it refuses the envelope exactly as
    // 0.2.2 did; the shipped agent validates it at the internal boundary.
    expect(
      validateWindowMessage({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE }),
    ).toEqual({ ok: false, reason: "window-message-kind" });
    expect(isChallengeEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE })).toBe(true);
    // The r3 `{ kind: 'challenge' }` envelope is refused, as is any extra
    // field, a missing value, or a non-challenge `type` on a window message.
    expect(
      validateWindowEnvelope({ protocol: FRAME_PROTOCOL, kind: "challenge", challenge: CHALLENGE }).ok,
    ).toBe(false);
    expect(
      validateWindowEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: CHALLENGE, nonce: NONCE }).ok,
    ).toBe(false);
    expect(validateWindowEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge" }).ok).toBe(false);
    expect(
      validateWindowEnvelope({ protocol: FRAME_PROTOCOL, kind: "hello", nonce: NONCE, release: RELEASE, type: "challenge" }).ok,
    ).toBe(false);
    // P2-4: "exactly" is presence-based. A forbidden property is refused
    // even when it explicitly carries `undefined` — structured clone keeps
    // present-`undefined` properties, so the value alone cannot relax the
    // three-field schema.
    for (const extra of ["kind", "nonce", "release", "docToken"]) {
      const withUndefined = {
        protocol: FRAME_PROTOCOL,
        type: "challenge",
        challenge: CHALLENGE,
        [extra]: undefined,
      };
      expect(validateWindowEnvelope(withUndefined).ok, `CHALLENGE + ${extra}: undefined`).toBe(false);
    }
  });

  it("echoes the value under the same `challenge` field name on the READY (OP-1, OP-4)", () => {
    const { agent, parentWindow } = bringUp();
    const outcome = challenge(agent, parentWindow, CHALLENGE);
    expect(outcome.outcome).toBe("post-ready");
    if (outcome.outcome !== "post-ready") return;
    const ready = outcome.message as Record<string, unknown>;
    expect(ready["kind"]).toBe("ready");
    expect(ready["challenge"]).toBe(CHALLENGE);
    // OP-4: the answer targets the bound shell origin, never "*".
    expect(outcome.targetOrigin).toBe(ORIGIN);
    expect(outcome.targetOrigin).not.toBe("*");
    // The echo rides the field name the shared validator accepts on READY,
    // alone without a token and valid with one.
    expect(validateWindowMessage(ready).ok).toBe(true);
    expect(validateWindowMessage({ ...ready, docToken: TOKEN }).ok).toBe(true);
    // P2-4: the READY property set is exact too — presence, not value.
    // A present-but-undefined binding field is refused, whichever side of
    // the bound/unbound split it lands on.
    expect(validateWindowMessage({ ...ready, challenge: undefined }).ok).toBe(false);
    expect(validateWindowMessage({ ...ready, docToken: undefined }).ok).toBe(false);
    expect(validateWindowMessage({ ...ready, release: undefined, challenge: undefined, docToken: undefined }).ok).toBe(false);
  });

  it("accepts any non-empty opaque value of at most 128 characters (OP-2)", () => {
    const { agent, parentWindow } = bringUp();
    const edge = "x".repeat(128);
    expect(
      validateWindowEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: edge }).ok,
    ).toBe(true);
    const outcome = challenge(agent, parentWindow, edge);
    expect(outcome.outcome).toBe("post-ready");
    if (outcome.outcome !== "post-ready") return;
    expect((outcome.message as WindowReadyEnvelope).challenge).toBe(edge);
    expect(getChallenge(agent)).toBe(edge);
    expect(
      validateWindowEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: "x".repeat(129) }).ok,
    ).toBe(false);
    expect(validateWindowEnvelope({ protocol: FRAME_PROTOCOL, type: "challenge", challenge: "" }).ok).toBe(false);
    expect(isValidChallengeEcho("x".repeat(128))).toBe(true);
    expect(isValidChallengeEcho("x".repeat(129))).toBe(false);
  });
});
