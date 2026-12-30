const activeUpdates = new WeakMap<HTMLElement, () => void>();
const focusMode = "data-st-chat-focus";

/**
 * Focus the ChatThread log after a program-driven update without scrolling it.
 * The next key press restores the focus indicator, even if focus stays here.
 */
export function focusChatThread(thread: HTMLElement): void {
  const previous = activeUpdates.get(thread);
  if (previous && thread.matches(":focus")) {
    thread.setAttribute(focusMode, "programmatic");
    return;
  }
  previous?.();

  thread.setAttribute(focusMode, "programmatic");

  const temporaryTabIndex = !thread.hasAttribute("tabindex");
  if (temporaryTabIndex) thread.tabIndex = -1;

  function showFocus() {
    thread.setAttribute(focusMode, "keyboard");
  }

  function cleanup() {
    activeUpdates.delete(thread);
    thread.removeAttribute(focusMode);
    thread.removeEventListener("keydown", showFocus, true);
    thread.removeEventListener("blur", cleanup);
    if (temporaryTabIndex && thread.tabIndex === -1) thread.removeAttribute("tabindex");
  }

  activeUpdates.set(thread, cleanup);
  thread.addEventListener("keydown", showFocus, true);
  thread.addEventListener("blur", cleanup);
  thread.focus({ preventScroll: true });
  if (!thread.matches(":focus")) cleanup();
}
