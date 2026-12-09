// Public surface pin (0.3.0, P2 "public surface of the token").
//
// DS-REVIEW-CORE-0.3.0-SPEC adds no export, option or file: the package
// surface is exactly the 0.2.2 one. This suite pins it name by name — the
// library entry (`.`), the browser agent entry (`./agent`), the handle the
// agent returns and the options both entries accept — on the sources and on
// the built declarations that ship. Adding or removing a public name must
// edit one of the lists below, in the open.
//
// The 0.3.0 wire deltas (`challenge`, `docToken` on the message types) are
// fields of already-exported types and are covered by agent-challenge and
// agent-defer; nothing here carries a token.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function readText(relative: string): string {
  return readFileSync(join(packageDir, relative), "utf8");
}

/** Runtime (value) exports of the library entry — the 0.2.2 list. */
const INDEX_VALUE_EXPORTS = [
  "ANCHOR_KEY_PREFIX",
  "AnchorTooLongError",
  "AnchorValidationError",
  "COMMENT_STATE_UI_LABELS",
  "DEFAULT_PIN_GAP",
  "FALLBACK_ACTOR_COLOR",
  "FRAME_PROTOCOL",
  "FrameAgent",
  "GENERIC_AGENT_LABEL",
  "GEOMETRY_MESSAGES_PER_SECOND",
  "GEOMETRY_MESSAGE_BURST",
  "HANDSHAKE_MAX_ATTEMPTS",
  "HANDSHAKE_TIMEOUT_MS",
  "MAX_ACTIVE_WATCH_HANDLES",
  "MAX_GEOMETRY_ENTRIES_PER_MESSAGE",
  "MAX_NONCE_LENGTH",
  "MAX_PICK_ID_LENGTH",
  "MAX_PORT_MESSAGE_BYTES",
  "MAX_QUOTE_CONTEXT_LENGTH",
  "MAX_SECTION_KEY_LENGTH",
  "MAX_SELECTOR_LENGTH",
  "MAX_SELECTOR_STEPS",
  "MAX_STABLE_ID_LENGTH",
  "MAX_VERSION_LENGTH",
  "MAX_WATCH_ENTRIES_PER_MESSAGE",
  "MIN_NONCE_LENGTH",
  "ReviewAdapterError",
  "ReviewFrameHost",
  "admitWatchEntries",
  "assertValidAgentWriteProvenance",
  "canEditOrDeleteComment",
  "captureBlockAnchor",
  "countThreadsByFilter",
  "countUnreadComments",
  "countUnreadThreads",
  "createAnchor",
  "createAnchorFromElement",
  "createAnchorFromRegion",
  "createAnchorFromSelection",
  "createFixtureCommentsAdapter",
  "createTokenBucket",
  "decodeAnchor",
  "encodeAnchor",
  "filterThreads",
  "formatSyntheticToolCallId",
  "getCommentStateLabel",
  "groupCommentsIntoThreads",
  "intersectRectWithViewport",
  "isAgentProvenance",
  "isAsciiOnly",
  "isCommentUnread",
  "isFiniteRectNumbers",
  "isHttpsOrigin",
  "isHumanComment",
  "isNonEmptyToolCallId",
  "isSafeSelector",
  "isUnread",
  "isValidCounter",
  "isValidGeometryEntry",
  "isValidHandle",
  "isValidNonce",
  "isValidPickId",
  "isValidStableId",
  "isValidVersion",
  "isValidWatchEntry",
  "layoutPins",
  "measureBlockRect",
  "normalizeCommentTarget",
  "parseBoundedPortMessage",
  "resolveAnchor",
  "resolveAuthorshipFromFallback",
  "resolveBlockTarget",
  "tryEncodeAnchor",
  "validateChildPortMessage",
  "validateParentPortMessage",
  "validateWindowMessage",
  "viewportOf",
];

/** Type-only exports of the library entry — the 0.2.2 list. */
const INDEX_TYPE_EXPORTS = [
  "AckMessage",
  "AgentDomContext",
  "AgentPort",
  "AgentWindowEvent",
  "AgentWindowOutcome",
  "AnchorDecoder",
  "AnchorPayload",
  "AnchorResolutionStrategy",
  "ArmMessage",
  "AuthorshipResolver",
  "BlockResolveStatus",
  "BlockTargetResult",
  "CanEditOrDeleteOptions",
  "CancelMessage",
  "CapturedBlockAnchor",
  "ChildPortKind",
  "ChildPortMessage",
  "CollaborationActor",
  "CollaborationActorKind",
  "Comment",
  "CommentAuthor",
  "CommentAuthorship",
  "CommentProvenance",
  "CommentState",
  "CommentTarget",
  "CommentTargetKind",
  "CommentThreadSummary",
  "CommentsAdapter",
  "CreateCommentInput",
  "DecodeAnchorOptions",
  "DisarmedMessage",
  "ElementAnchorPayload",
  "EncodeAnchorOptions",
  "FixtureCallerContext",
  "FixtureCommentsAdapterHandle",
  "FixtureCommentsAdapterOptions",
  "FixtureInitialComment",
  "FrameAgentOptions",
  "FrameAgentPhase",
  "FrameAgentStats",
  "FrameHostCloseReason",
  "FrameHostPhase",
  "FrameHostStats",
  "GeometryEntry",
  "GeometryMessage",
  "GeometryState",
  "GroupThreadsOptions",
  "HostPort",
  "HostWindowEvent",
  "HostWindowOutcome",
  "InboundHostPort",
  "InvalidReason",
  "OrphanedAnchor",
  "ParentPortKind",
  "ParentPortMessage",
  "PickedMessage",
  "PinInput",
  "PinLayoutOptions",
  "PositionedPin",
  "RegionAnchorPayload",
  "RegionRect",
  "ReplyCommentInput",
  "ResolveAnchorOptions",
  "ResolveAnchorResult",
  "ResolvedAgentSession",
  "ResolvedBlockTarget",
  "ResolvedElementAnchor",
  "ResolvedRegionAnchor",
  "ResolvedTextAnchor",
  "RevealMessage",
  "ReviewAdapterErrorCode",
  "ReviewComment",
  "ReviewFrameHostOptions",
  "ReviewThread",
  "TenantContext",
  "TextAnchorPayload",
  "TextPositionSelector",
  "TextQuoteSelector",
  "ThreadFilter",
  "ThreadFilterCounts",
  "ThreadReadState",
  "TokenBucket",
  "TokenBucketOptions",
  "TryEncodeAnchorResult",
  "UnresolvedBlockTarget",
  "Valid",
  "ViewportRect",
  "WatchAdmission",
  "WatchAdmissionDrop",
  "WatchEntry",
  "WatchMessage",
  "WindowBindMessage",
  "WindowBridgeKind",
  "WindowBridgeMessage",
  "WindowHelloMessage",
  "WindowReadyMessage",
];

/** The `./agent` entry: two functions and the handle type, as in 0.2.2. */
const AGENT_VALUE_EXPORTS = ["findReviewRoot", "startReviewAgent"];
const AGENT_TYPE_EXPORTS = ["ReviewAgentHandle"];
const AGENT_HANDLE_KEYS = ["dispose"];
const AGENT_START_OPTION_KEYS = ["pickTimeoutMs"];
const FRAME_AGENT_OPTION_KEYS = ["now", "pickTimeoutMs"];

/** Public members of the exported `FrameAgent` class, as in 0.2.2. */
const FRAME_AGENT_PUBLIC_MEMBERS = [
  "bindPort",
  "cancelPick",
  "captureClick",
  "constructor",
  "dispose",
  "flushGeometry",
  "getPhase",
  "getStats",
  "handlePortText",
  "handleWindowEvent",
  "hasCommittedHandles",
  "isArmed",
  "markGeometryDirty",
  "pollPickTimeout",
];

/** 0.3.0 names that must stay out of every public entry. */
const PRIVATE_NAMES = [
  "captureReaderToken",
  "bindOutboundMessage",
  "isValidReaderToken",
  "isValidChallengeEcho",
  "isChallengeEnvelope",
  "READER_TOKEN_PATTERN",
  "READER_TOKEN_META_NAME",
  "MAX_REVIEW_CHALLENGE_LENGTH",
  "WindowChallengeMessage",
];

interface ExportNames {
  values: string[];
  types: string[];
}

/**
 * Names of a barrel made only of `export { … } from` and
 * `export type { … } from` clauses. Any other export form (`export *`,
 * a rename, a local declaration) fails the parse instead of hiding a name.
 */
function barrelExports(text: string): ExportNames {
  const values: string[] = [];
  const types: string[] = [];
  const clause = /^export (type )?\{([^}]*)\} from "[^"]+";$/gm;
  let consumed = 0;
  for (const match of text.matchAll(clause)) {
    consumed += 1;
    const names = (match[2] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    for (const name of names) {
      expect(name).toMatch(/^[A-Za-z_$][\w$]*$/);
      (match[1] === undefined ? values : types).push(name);
    }
  }
  const exportStatements = text.match(/^export\b/gm) ?? [];
  expect(exportStatements).toHaveLength(consumed);
  return { values: values.sort(), types: types.sort() };
}

/** Names declared by `export …` statements of a plain (non-barrel) module. */
function declaredExports(text: string): ExportNames {
  const values: string[] = [];
  const types: string[] = [];
  const declaration =
    /^export (?:declare )?(interface|type|function|const|let|var|class|enum) ([A-Za-z_$][\w$]*)/gm;
  let consumed = 0;
  for (const match of text.matchAll(declaration)) {
    consumed += 1;
    const name = match[2] ?? "";
    if (match[1] === "interface" || match[1] === "type") types.push(name);
    else values.push(name);
  }
  const exportStatements = text.match(/^export\b/gm) ?? [];
  expect(exportStatements).toHaveLength(consumed);
  return { values: values.sort(), types: types.sort() };
}

/** Property names of one `{ … }` body (one member per line, no nesting). */
function memberNames(body: string): string[] {
  return [...body.matchAll(/^\s*([A-Za-z_$][\w$]*)\??\s*[:(]/gm)].map((match) => match[1] ?? "").sort();
}

function interfaceBody(text: string, name: string): string {
  const match = new RegExp(`export interface ${name} \\{([^}]*)\\}`).exec(text);
  expect(match, `interface ${name}`).not.toBe(null);
  return match?.[1] ?? "";
}

function startOptionsBody(text: string): string {
  const match = /export (?:declare )?function startReviewAgent\(\s*options\??: \{([^}]*)\}/.exec(text);
  expect(match, "startReviewAgent options").not.toBe(null);
  return match?.[1] ?? "";
}

describe("public surface: library entry", () => {
  it("exports exactly the pinned runtime names", async () => {
    const namespace = (await import("../src/index.js")) as Record<string, unknown>;
    expect(Object.keys(namespace).sort()).toEqual(INDEX_VALUE_EXPORTS);
  });

  it("declares exactly the pinned value and type names", () => {
    const names = barrelExports(readText("src/index.ts"));
    expect(names.values).toEqual(INDEX_VALUE_EXPORTS);
    expect(names.types).toEqual(INDEX_TYPE_EXPORTS);
    // The pinned lists themselves are sorted and free of duplicates.
    for (const list of [INDEX_VALUE_EXPORTS, INDEX_TYPE_EXPORTS]) {
      expect([...new Set(list)].sort()).toEqual(list);
    }
  });

  it("keeps every 0.3.0 helper and token name out of the entry", () => {
    const pinned = new Set([...INDEX_VALUE_EXPORTS, ...INDEX_TYPE_EXPORTS]);
    for (const name of PRIVATE_NAMES) expect(pinned.has(name)).toBe(false);
    expect(readText("src/index.ts")).not.toMatch(/docToken/);
  });

  it("keeps the agent options at the 0.2.2 keys, with no token", () => {
    const source = readText("src/frame-agent.ts");
    expect(memberNames(interfaceBody(source, "FrameAgentOptions"))).toEqual(FRAME_AGENT_OPTION_KEYS);
    // No option, parameter or member of the agent module names the token.
    expect(source).not.toMatch(/docToken/);
  });

  it("keeps the challenge accessors off the exported class at run time", async () => {
    // P2-1: `@internal` and TypeScript `private` restrict declarations, not
    // JavaScript runtime access — the review's own words. The accessors
    // that handle the challenge value must therefore be absent from the
    // prototype itself, not merely from the shipped declarations.
    const namespace = (await import("../src/index.js")) as Record<string, unknown>;
    const AgentClass = namespace["FrameAgent"] as new () => Record<string, unknown>;
    const prototype = Object.getOwnPropertyNames(AgentClass.prototype);
    for (const name of ["getChallenge", "buildChallengeReady", "bindOutbound"]) {
      expect(prototype).not.toContain(name);
    }
    const agent = new AgentClass();
    expect(agent["getChallenge"]).toBeUndefined();
    expect(agent["buildChallengeReady"]).toBeUndefined();
    expect(agent["bindOutbound"]).toBeUndefined();
    expect(typeof agent["dispose"]).toBe("function");
  });
});

describe("public surface: browser agent entry", () => {
  it("exports exactly the pinned names", async () => {
    // Imported without a window: the entry must not self-start here.
    expect(typeof window).toBe("undefined");
    const namespace = (await import("../src/agent.js")) as Record<string, unknown>;
    expect(Object.keys(namespace).sort()).toEqual(AGENT_VALUE_EXPORTS);
    const names = declaredExports(readText("src/agent.ts"));
    expect(names.values).toEqual(AGENT_VALUE_EXPORTS);
    expect(names.types).toEqual(AGENT_TYPE_EXPORTS);
  });

  it("declares a handle with exactly the pinned keys and a start with exactly the pinned options", () => {
    const source = readText("src/agent.ts");
    expect(memberNames(interfaceBody(source, "ReviewAgentHandle"))).toEqual(AGENT_HANDLE_KEYS);
    expect(memberNames(startOptionsBody(source))).toEqual(AGENT_START_OPTION_KEYS);
  });

  it("returns a handle with exactly the pinned keys at run time", async () => {
    const { startReviewAgent } = await import("../src/agent.js");
    const globals = globalThis as Record<string, unknown>;
    const names = ["window", "document", "MutationObserver"] as const;
    const before = names.map((name) => ({
      name,
      had: Object.prototype.hasOwnProperty.call(globals, name),
      value: globals[name],
    }));
    const noop = (): void => undefined;
    const doc = {
      body: null,
      fonts: undefined,
      querySelector: (): null => null,
      addEventListener: noop,
      removeEventListener: noop,
    };
    globals["document"] = doc;
    globals["window"] = {
      document: doc,
      parent: { postMessage: noop },
      innerWidth: 1280,
      innerHeight: 800,
      visualViewport: undefined,
      requestAnimationFrame: (): number => 1,
      cancelAnimationFrame: noop,
      setInterval: (): number => 1,
      clearInterval: noop,
      addEventListener: noop,
      removeEventListener: noop,
    };
    globals["MutationObserver"] = class {
      observe(): void {}
      disconnect(): void {}
    };
    try {
      const handle = startReviewAgent({ pickTimeoutMs: 1000 });
      expect(Object.keys(handle).sort()).toEqual(AGENT_HANDLE_KEYS);
      expect(Object.getOwnPropertyNames(handle).sort()).toEqual(AGENT_HANDLE_KEYS);
      expect(Object.getOwnPropertySymbols(handle)).toEqual([]);
      expect(typeof handle.dispose).toBe("function");
      // The handle exposes no agent instance, by any name.
      expect(handle).not.toHaveProperty("agent");
      handle.dispose();
    } finally {
      for (const { name, had, value } of before) {
        if (had) globals[name] = value;
        else delete globals[name];
      }
    }
  });
});

// The built declarations are what consumers compile against: they must show
// the same surface as the sources above (run after `npm run build`, like the
// agent-asset suite).
describe("public surface: shipped declarations", () => {
  it("ships exactly the pinned library entry names", () => {
    const declarations = readText("dist/index.d.ts").replace(/^\/\/# sourceMappingURL=.*$/m, "");
    const names = barrelExports(declarations);
    expect(names.values).toEqual(INDEX_VALUE_EXPORTS);
    expect(names.types).toEqual(INDEX_TYPE_EXPORTS);
  });

  it("ships exactly the pinned agent entry, handle and options", () => {
    const declarations = readText("dist/agent.d.ts");
    const names = declaredExports(declarations);
    expect(names.values).toEqual(AGENT_VALUE_EXPORTS);
    expect(names.types).toEqual(AGENT_TYPE_EXPORTS);
    expect(memberNames(interfaceBody(declarations, "ReviewAgentHandle"))).toEqual(AGENT_HANDLE_KEYS);
    expect(memberNames(startOptionsBody(declarations))).toEqual(AGENT_START_OPTION_KEYS);
    expect(declarations).not.toMatch(/docToken|FrameAgent/);
  });

  it("ships an agent class with exactly the pinned public members and options", () => {
    const declarations = readText("dist/frame-agent.d.ts");
    expect(memberNames(interfaceBody(declarations, "FrameAgentOptions"))).toEqual(FRAME_AGENT_OPTION_KEYS);
    const classMatch = /export declare class FrameAgent \{\n([\s\S]*?)\n\}\n/.exec(declarations);
    expect(classMatch).not.toBe(null);
    const publicMembers = (classMatch?.[1] ?? "")
      .split("\n")
      // Members start at one indent level with an identifier; deeper lines
      // and closing braces belong to a multi-line return type.
      .filter((line) => /^ {4}[A-Za-z_$]/.test(line))
      .map((line) => line.trim())
      .filter((line) => !line.startsWith("private "))
      .map((line) => /^(?:readonly\s+)?([A-Za-z_$][\w$]*)/.exec(line)?.[1] ?? line)
      .sort();
    expect(publicMembers).toEqual(FRAME_AGENT_PUBLIC_MEMBERS);
    // Neither the token nor the entry-only helpers reach the declarations.
    expect(declarations).not.toMatch(/docToken/);
    for (const name of ["captureReaderToken", "bindOutboundMessage", "handlePageShow", "buildInitialReady"]) {
      expect(declarations).not.toContain(name);
    }
  });
});
