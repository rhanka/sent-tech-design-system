import { flushSync, mount, unmount } from "svelte";
import Fixture from "./SvelteFixture.svelte";
import Other from "./SvelteFixture.svelte?copy";
import { hostReady } from "../../packages/components-svelte/src/lib/host-bridge.js";
import { start } from "./fixture.js";

const adapter = (Component) => (target, initial) => {
  const options = $state({ ...initial });
  const instance = mount(Component, { target, props: { options } });
  flushSync();
  return {
    update(props) { Object.assign(options, props); flushSync(); },
    destroy() { unmount(instance); },
  };
};

start(adapter(Fixture), hostReady, adapter(Other));
