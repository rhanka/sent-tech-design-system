import { flushSync, mount, unmount } from "svelte";
import ModalHost from "./ModalHost.svelte";

export interface ModalOptions {
  title: string;
  open?: boolean;
  description?: string;
  alignment?: "start" | "center";
  closeLabel?: string;
  dismissible?: boolean;
  closeOnOutsideClick?: boolean;
  preventDismiss?: boolean;
  lockScroll?: boolean;
  zIndex?: number;
  class?: string;
  /** Strings are plain text. Supplied nodes move into the dialog with their listeners. */
  body?: string | Node;
  footer?: string | Node;
  /** Called after a user dismissal. Programmatic close and unmount are silent. */
  onclose?: () => void;
}

export interface ModalHandle {
  open(next?: Partial<ModalOptions>): void;
  update(next: Partial<ModalOptions>): void;
  close(): void;
  unmount(): Promise<void>;
}

/** Mount the shared Modal in a DOM host. Updates are visible before the method returns. */
export function mountModal(target: Element, initial: ModalOptions): ModalHandle {
  const host = mount(ModalHost, { target, props: { initial } });
  flushSync();
  let disposed: Promise<void> | undefined;
  function update(next: Partial<ModalOptions>) {
    if (!disposed) flushSync(() => host.update(next));
  }
  return {
    open: next => update({ ...next, open: true }),
    update,
    close: () => update({ open: false }),
    unmount: () => disposed ??= unmount(host),
  };
}
