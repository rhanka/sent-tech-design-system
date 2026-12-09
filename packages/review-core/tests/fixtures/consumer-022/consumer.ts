// Consumer compilation fixture (P2-5): source code a consumer wrote
// against the supported 0.2.2 contract, compiled unchanged against the
// shipped 0.3.0 declarations by tests/consumer-022-contract.test.ts.
//
// Everything here is 0.2.2-era usage: the `kind` discriminator read
// directly on the bootstrap union, `WindowReadyMessage` extended as an
// interface, the 0.2.2 literals, the agent entry's historical starter,
// options and handle. None of it may need modification for 0.3.0.
import {
  FRAME_PROTOCOL,
  FrameAgent,
  validateWindowMessage,
  type AgentDomContext,
  type WindowBindMessage,
  type WindowBridgeKind,
  type WindowBridgeMessage,
  type WindowHelloMessage,
  type WindowReadyMessage,
} from "@sentropic/design-system-review-core";
import {
  findReviewRoot,
  startReviewAgent,
  type ReviewAgentHandle,
} from "@sentropic/design-system-review-core/agent";

/** Interface extension, valid since 0.2.2: `WindowReadyMessage` is an interface. */
interface TaggedReady extends WindowReadyMessage {
  tag: string;
}

/** Exhaustiveness witness: only a `never` (a really exhaustive switch) compiles here. */
function assertNever(value: never): never {
  throw new Error(`unreachable bridge kind: ${String(value)}`);
}

/**
 * The 0.2.2 discriminator, read directly on the union — with NO default
 * branch. `message.kind` keeps its historical type, `message.nonce` is
 * directly accessible on the whole union, and the switch stays
 * exhaustive over the three historical kinds, so after it `message` is
 * `never` and `assertNever` accepts it (P2-5). Any widening of the
 * public union breaks this compilation.
 */
function route(message: WindowBridgeMessage): string {
  const kind: WindowBridgeKind = message.kind;
  const nonce: string = message.nonce;
  switch (message.kind) {
    case "hello":
      return `hello ${kind} ${message.release}`;
    case "ready":
      return `ready ${nonce}`;
    case "bind":
      return `bind ${kind} ${nonce}`;
  }
  return assertNever(message);
}

/** A validated bootstrap value, routed the 0.2.2 way. */
function consume(data: unknown): string {
  const parsed = validateWindowMessage(data);
  if (!parsed.ok) return "invalid";
  const kind: WindowBridgeKind = parsed.value.kind;
  const nonce: string = parsed.value.nonce;
  if (kind === "ready") return `ready ${nonce}`;
  return route(parsed.value);
}

const nonce = "nonce-0123456789abcdef";
const ready: TaggedReady = { protocol: FRAME_PROTOCOL, kind: "ready", nonce, tag: "a" };
const hello: WindowHelloMessage = { protocol: FRAME_PROTOCOL, kind: "hello", nonce, release: "r1" };
const bind: WindowBindMessage = { protocol: FRAME_PROTOCOL, kind: "bind", nonce };

const agent = new FrameAgent({ pickTimeoutMs: 1000 });
const ctx: AgentDomContext = { root: null, viewportWidth: 1280, viewportHeight: 800 };
const phase = agent.getPhase();
agent.handleWindowEvent(
  { source: null, origin: "https://pages.example", data: hello, portCount: 0 },
  null,
);
agent.flushGeometry(ctx);
agent.dispose();

const handle: ReviewAgentHandle = startReviewAgent({ pickTimeoutMs: 1000 });
handle.dispose();
const findUsed = typeof findReviewRoot;

export const consumerContract = {
  route,
  consume,
  ready,
  hello,
  bind,
  agent,
  phase,
  handle,
  findUsed,
};
