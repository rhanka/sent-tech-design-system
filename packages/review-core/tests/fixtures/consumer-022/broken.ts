// Negative control (P2-5): a consumer that VIOLATES the contract. The
// fixture test compiles this with the same driver and expects failure —
// the 0.2.2-consumer compilation above must not be vacuously green.
import { FRAME_PROTOCOL, FrameAgent, type WindowReadyMessage } from "@sentropic/design-system-review-core";

// P2-2 at the exported interface: `docToken` is no field of the 0.2.2 base
// interface, so the literal carries an excess property.
const smuggled: WindowReadyMessage = {
  protocol: FRAME_PROTOCOL,
  kind: "ready",
  nonce: "nonce-0123456789abcdef",
  docToken: "v1.A",
};

// The starter options stay `{ pickTimeoutMs?: number }`.
const agent = new FrameAgent({ pickTimeoutMs: "soon" });

export const brokenConsumer = { smuggled, agent };
