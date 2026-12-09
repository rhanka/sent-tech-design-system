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

/** The 0.2.2 discriminator, read directly on the union. */
function route(message: WindowBridgeMessage): string {
  switch (message.kind) {
    case "hello":
      return `hello ${message.release}`;
    case "ready":
      return "ready";
    case "bind":
      return "bind";
    default:
      return "other";
  }
}

/** A validated bootstrap value, routed the 0.2.2 way. */
function consume(data: unknown): string {
  const parsed = validateWindowMessage(data);
  if (!parsed.ok) return "invalid";
  if (parsed.value.kind === "ready") return `ready ${parsed.value.nonce}`;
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
