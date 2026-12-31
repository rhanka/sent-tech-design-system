// Public entry point for `@sentropic/design-system-review-core/selection`.
// Exposes only what the host UI screens and child-frame bootstrap import.

export { elementRef, encodePin, readPin, validAnchor } from "./anchor.js";
export type { Covered, ElementRef, Point, ReviewAnchor } from "./anchor.js";

export { brief, resolveItem } from "./blocks.js";
export { capture } from "./capture.js";
export {
  attach,
  clearTimeout,
  consume,
  detach,
  method,
  rectOf,
  setTimeout,
  stringify,
} from "./dom.js";

export { geometrySource, locate, refreshedNear, tableIndex } from "./geometry.js";
export type {
  CommentLayerFrameSource,
  FrameSourceGeometry,
  FrameSourceGeometryListener,
  Location,
} from "./geometry.js";

export {
  describe,
  describeItem,
  hoverLabel,
  limitedLabel,
  roleLabel,
} from "./labels.js";

export { measurement } from "./measure.js";

export { selectionPort } from "./port.js";
export type { Box, Item, Pick, SelectionPort, Tool } from "./port.js";

export { toggleElement } from "./shapes.js";
export { survey } from "./survey.js";
