// MIT · Studio port faea9376c


export const HOVER_INTENT_DWELL_MS = 200;
export function shouldDelayConnectedDim({ selectedIds, focusId } = {}) {
  const hasSelection = Array.isArray(selectedIds)
    ? selectedIds.length > 0
    : Boolean(selectedIds);
  const hasFocus = focusId !== null && focusId !== undefined;
  return !hasSelection && !hasFocus;
}

export function createHoverIntent(apply, {
  delayMs = HOVER_INTENT_DWELL_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let timer = null;
  function cancel() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }
  function request({ immediate = false } = {}) {
    cancel();
    if (immediate) {
      apply();
      return;
    }
    timer = setTimer(() => {
      timer = null;
      apply();
    }, delayMs);
  }
  return {
    request,
    cancel,
    isPending: () => timer !== null,
  };
}
