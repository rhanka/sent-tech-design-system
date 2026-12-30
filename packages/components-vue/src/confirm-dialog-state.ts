export function createConfirmDialogState() {
  let submitted = false;
  let wasBusy = false;
  let previousError: string | undefined;
  let previousFocus: HTMLElement | undefined;

  return {
    update(open: boolean, busy: boolean, error: string | undefined, content?: HTMLElement | null) {
      // The host signals the end of a submission through the controlled props.
      if (!open || (wasBusy && !busy) || error !== previousError) submitted = false;
      previousError = error;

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

    confirm(onConfirm: () => void) {
      if (submitted) return;
      submitted = true;
      onConfirm();
    },
  };
}
