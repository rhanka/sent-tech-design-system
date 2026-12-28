<script lang="ts">
  import { untrack } from "svelte";
  import Modal from "./Modal.svelte";
  import type { ModalOptions } from "./modal-mount.js";

  let { initial }: { initial: ModalOptions } = $props();
  let options = $state.raw(untrack(() => ({ open: true, ...initial })));
  let { body, footer, onclose, ...dialogOptions } = $derived(options);

  export function update(next: Partial<ModalOptions>) {
    options = { ...options, ...next };
  }

  function dismiss() {
    update({ open: false });
    onclose?.();
  }

  function content(element: HTMLElement, value: string | Node) {
    function replace(node: string | Node) { element.replaceChildren(node); }
    replace(value);
    return { update: replace };
  }
</script>

{#snippet actions()}
  {#if footer != null}<div style="display: contents" use:content={footer}></div>{/if}
{/snippet}

<Modal {...dialogOptions} lockScroll={dialogOptions.lockScroll ?? true} onclose={dismiss} footer={footer == null ? undefined : actions}>
  {#if body != null}<div style="display: contents" use:content={body}></div>{/if}
</Modal>
