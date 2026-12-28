import { hydrate, flushSync } from "svelte";
import Shell from "./Shell.svelte";

export function mount(target, props) {
  const shell = hydrate(Shell, { target, props: { initial: props } });
  flushSync();
  return next => flushSync(() => shell.show(next));
}
