import { initialize } from "./initialize.js";
import { bindReadPixelRatio } from "./bindReadPixelRatio.js";
import { bindAnimateFitAndRender } from "./bindAnimateFitAndRender.js";
import { bindHandlePointerUp } from "./bindHandlePointerUp.js";
import { bindScheduleResize } from "./bindScheduleResize.js";
import { bindDragNodeTo } from "./bindDragNodeTo.js";
import { bindHandlePointerMove } from "./bindHandlePointerMove.js";
import { bindPrefersReducedMotion } from "./bindPrefersReducedMotion.js";
import { bindCommitForceLinks } from "./bindCommitForceLinks.js";
import { bindCollectInPlaceIndices } from "./bindCollectInPlaceIndices.js";
import { bindStartExpandTween } from "./bindStartExpandTween.js";
import { bindBboxDiagonal } from "./bindBboxDiagonal.js";
import { bindSceneChanged } from "./bindSceneChanged.js";

export function createContext() {
  const ctx = {};
  initialize(ctx);
  bindReadPixelRatio(ctx);
  bindAnimateFitAndRender(ctx);
  bindHandlePointerUp(ctx);
  bindScheduleResize(ctx);
  bindDragNodeTo(ctx);
  bindHandlePointerMove(ctx);
  bindPrefersReducedMotion(ctx);
  bindCommitForceLinks(ctx);
  bindCollectInPlaceIndices(ctx);
  bindStartExpandTween(ctx);
  bindBboxDiagonal(ctx);
  bindSceneChanged(ctx);
  return ctx;
}
