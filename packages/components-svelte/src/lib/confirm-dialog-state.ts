export function createConfirmDialogState() {
  let confirming = false;
  let wasBusy = false;
  let previousFocus: HTMLElement | undefined;

  return {
    update(open: boolean, busy: boolean, content?: HTMLElement | null) {
      if (!open) {
        previousFocus = undefined;
        wasBusy = false;
        return;
      }

      const dialog = content?.closest(".st-confirm-dialog");
      if (dialog && busy !== wasBusy) {
        const active = (dialog.getRootNode() as Document | ShadowRoot).activeElement;
        if (busy) {
          previousFocus = active?.matches("button") && dialog.contains(active)
            ? active as HTMLElement
            : undefined;
        } else {
          if (previousFocus && dialog.contains(previousFocus) && dialog.contains(active)) {
            previousFocus.focus({ preventScroll: true });
          }
          previousFocus = undefined;
        }
      }
      wasBusy = busy;
    },

    confirm(clickCount: number, onConfirm: () => void) {
      if (confirming || clickCount > 1) return;
      confirming = true;
      queueMicrotask(() => { confirming = false; });
      onConfirm();
    },
  };
}
