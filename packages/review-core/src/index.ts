// @sentropic/design-system-review-core public entry point.

export {
  COMMENT_STATE_UI_LABELS,
  MAX_SECTION_KEY_LENGTH,
  getCommentStateLabel,
  normalizeCommentTarget,
} from "./types.js";
export type {
  AnchorPayload,
  CollaborationActor,
  CollaborationActorKind,
  Comment,
  CommentAuthor,
  CommentAuthorship,
  CommentProvenance,
  CommentState,
  CommentTarget,
  CommentTargetKind,
  CommentThreadSummary,
  ElementAnchorPayload,
  RegionAnchorPayload,
  RegionRect,
  ReviewComment,
  ReviewThread,
  TenantContext,
  TextAnchorPayload,
  TextPositionSelector,
  TextQuoteSelector,
} from "./types.js";

export {
  FALLBACK_ACTOR_COLOR,
  GENERIC_AGENT_LABEL,
  assertValidAgentWriteProvenance,
  canEditOrDeleteComment,
  formatSyntheticToolCallId,
  isAgentProvenance,
  isHumanComment,
  isNonEmptyToolCallId,
  resolveAuthorshipFromFallback,
} from "./authorship.js";
export type {
  AuthorshipResolver,
  CanEditOrDeleteOptions,
  ResolvedAgentSession,
} from "./authorship.js";

export { ReviewAdapterError } from "./adapter.js";
export type {
  CommentsAdapter,
  CreateCommentInput,
  ReplyCommentInput,
  ReviewAdapterErrorCode,
} from "./adapter.js";

export { createFixtureCommentsAdapter } from "./fixture-adapter.js";
export type {
  FixtureCallerContext,
  FixtureCommentsAdapterHandle,
  FixtureCommentsAdapterOptions,
  FixtureInitialComment,
} from "./fixture-adapter.js";

export { groupCommentsIntoThreads } from "./threads.js";
export type { AnchorDecoder, GroupThreadsOptions } from "./threads.js";

export { countThreadsByFilter, filterThreads } from "./filters.js";
export type { ThreadFilter, ThreadFilterCounts } from "./filters.js";

export {
  countUnreadComments,
  countUnreadThreads,
  isCommentUnread,
  isUnread,
} from "./unread.js";
export type { ThreadReadState } from "./unread.js";

export { DEFAULT_PIN_GAP, layoutPins } from "./layout-pins.js";
export type { PinInput, PinLayoutOptions, PositionedPin } from "./layout-pins.js";

export {
  ANCHOR_KEY_PREFIX,
  AnchorTooLongError,
  AnchorValidationError,
  MAX_QUOTE_CONTEXT_LENGTH,
  decodeAnchor,
  encodeAnchor,
  tryEncodeAnchor,
} from "./anchor-codec.js";
export type {
  DecodeAnchorOptions,
  EncodeAnchorOptions,
  TryEncodeAnchorResult,
} from "./anchor-codec.js";

export {
  createAnchor,
  createAnchorFromElement,
  createAnchorFromRegion,
  createAnchorFromSelection,
  resolveAnchor,
} from "./anchor-dom.js";

// Cross-origin frame bridge (PR1, block-level only). The library entry keeps
// zero side effects: the separately loadable browser asset (`./agent`,
// `dist/agent.js`) self-starts only as a real browser script.
export {
  FRAME_PROTOCOL,
  GEOMETRY_MESSAGES_PER_SECOND,
  GEOMETRY_MESSAGE_BURST,
  HANDSHAKE_MAX_ATTEMPTS,
  HANDSHAKE_TIMEOUT_MS,
  MAX_ACTIVE_WATCH_HANDLES,
  MAX_GEOMETRY_ENTRIES_PER_MESSAGE,
  MAX_NONCE_LENGTH,
  MAX_PICK_ID_LENGTH,
  MAX_PORT_MESSAGE_BYTES,
  MAX_REVIEW_CHALLENGE_LENGTH,
  MAX_SELECTOR_LENGTH,
  MAX_SELECTOR_STEPS,
  MAX_STABLE_ID_LENGTH,
  MAX_VERSION_LENGTH,
  MAX_WATCH_ENTRIES_PER_MESSAGE,
  MIN_NONCE_LENGTH,
  READER_TOKEN_META_NAME,
  READER_TOKEN_PATTERN,
  createTokenBucket,
} from "./frame-protocol.js";
export type {
  AckMessage,
  ArmMessage,
  CancelMessage,
  ChildPortKind,
  ChildPortMessage,
  DisarmedMessage,
  GeometryEntry,
  GeometryMessage,
  GeometryState,
  ParentPortKind,
  ParentPortMessage,
  PickedMessage,
  RevealMessage,
  TokenBucket,
  TokenBucketOptions,
  ViewportRect,
  WatchEntry,
  WatchMessage,
  WindowBindMessage,
  WindowBridgeKind,
  WindowBridgeMessage,
  WindowChallengeMessage,
  WindowHelloMessage,
  WindowReadyMessage,
} from "./frame-protocol.js";

export {
  intersectRectWithViewport,
  isAsciiOnly,
  isChallengeEnvelope,
  isFiniteRectNumbers,
  isHttpsOrigin,
  isSafeSelector,
  isValidChallengeEcho,
  isValidCounter,
  isValidGeometryEntry,
  isValidHandle,
  isValidNonce,
  isValidPickId,
  isValidReaderToken,
  isValidStableId,
  isValidVersion,
  isValidWatchEntry,
  parseBoundedPortMessage,
  validateChildPortMessage,
  validateParentPortMessage,
  validateWindowMessage,
} from "./frame-validators.js";
export type { InvalidReason, Valid } from "./frame-validators.js";

export { captureBlockAnchor, measureBlockRect, resolveBlockTarget } from "./frame-resolver.js";
export type {
  BlockResolveStatus,
  BlockTargetResult,
  CapturedBlockAnchor,
  ResolvedBlockTarget,
  UnresolvedBlockTarget,
} from "./frame-resolver.js";

export { admitWatchEntries, ReviewFrameHost } from "./frame-parent.js";
export type {
  FrameHostCloseReason,
  FrameHostPhase,
  FrameHostStats,
  HostPort,
  HostWindowEvent,
  HostWindowOutcome,
  InboundHostPort,
  ReviewFrameHostOptions,
  WatchAdmission,
  WatchAdmissionDrop,
} from "./frame-parent.js";

export {
  FrameAgent,
  bindOutboundMessage,
  captureReaderToken,
  viewportOf,
} from "./frame-agent.js";
export type {
  AgentDomContext,
  AgentPort,
  AgentWindowEvent,
  AgentWindowOutcome,
  FrameAgentOptions,
  FrameAgentPhase,
  FrameAgentStats,
} from "./frame-agent.js";

// NOTE: `./agent` (the self-starting browser asset) is intentionally not
// re-exported here: importing the library entry in a window environment
// (including jsdom) must never start an agent. Load it via the `./agent`
// subpath or the `dist/agent.js` script tag instead.
export type {
  AnchorResolutionStrategy,
  OrphanedAnchor,
  ResolveAnchorOptions,
  ResolveAnchorResult,
  ResolvedElementAnchor,
  ResolvedRegionAnchor,
  ResolvedTextAnchor,
} from "./anchor-dom.js";
