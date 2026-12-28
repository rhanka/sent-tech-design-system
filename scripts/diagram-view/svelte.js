import { hydrate, flushSync, unmount } from "svelte";
import Shell from "./Shell.svelte";

export function mount(target, props) {
  const shell = hydrate(Shell, { target, props: { initial: props } });
  flushSync();
  return Object.assign(next => flushSync(() => shell.show(next)), { destroy: () => unmount(shell) });
}
