<script lang="ts">
  import type { Snippet } from "svelte";

  import Button from "./Button.svelte";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";
  import { confirmDialogCopy } from "./confirm-dialog-copy.js";
  import { createConfirmDialogState } from "./confirm-dialog-state.js";
  import type { IconName } from "./icons.js";

  export type ConfirmDialogProps = {
    open: boolean;
    title: string;
    icon?: IconName;
    tone?: "default" | "danger";
    busy?: boolean;
    error?: string;
    locale?: string;
    children: Snippet;
    onConfirm: () => void;
    onCancel: () => void;
  };

  let {
    open, title, icon, children, tone = "default", busy = false, error, locale, onConfirm, onCancel,
  }: ConfirmDialogProps = $props();

  const copy = $derived(confirmDialogCopy(locale));
  const dialogState = createConfirmDialogState();
  let content: HTMLDivElement | undefined = $state();
  $effect(() => dialogState.update(open, busy, content));
  const danger = $derived(tone === "danger");
</script>

<Modal {open} title={title.trim() || "Modal"} class="st-confirm-dialog" closeLabel={copy.close}
  closeOnOutsideClick lockScroll preventDismiss={busy} keepCloseFocusable onclose={onCancel}>
  <div bind:this={content} class="st-confirm-dialog__content">
    {#if icon}<div class="st-confirm-dialog__icon" aria-hidden="true"><Icon name={icon} size={32} /></div>{/if}
    <div class="st-confirm-dialog__title" aria-hidden="true">{title}</div>
    <div class="st-confirm-dialog__message">{@render children()}</div>
    <div class="st-confirm-dialog__status" role="status">{busy ? copy.busy : ""}</div>
    <div class="st-confirm-dialog__error" role="alert">{error ?? ""}</div>
    <div class="st-confirm-dialog__actions">
      <Button variant={danger ? "danger" : "primary"} aria-disabled={busy || undefined} onclick={event => { if (!busy) dialogState.confirm(event.detail, onConfirm); }}
        data-st-modal-initial-focus={!danger ? "" : undefined}>{copy.confirm}</Button>
      <Button variant="secondary" aria-disabled={busy || undefined} onclick={() => { if (!busy) onCancel(); }}
        data-st-modal-initial-focus={danger ? "" : undefined}>{copy.cancel}</Button>
    </div>
  </div>
</Modal>

<style>
  :global(.st-modal.st-confirm-dialog) {
    box-sizing: border-box;
    gap: 0;
    grid-template-columns: minmax(0, 1fr);
    max-width: 28rem;
    overflow-wrap: anywhere;
  }

  :global(.st-confirm-dialog > .st-modal__header) {
    justify-content: flex-end;
  }

  :global(.st-confirm-dialog > .st-modal__header .st-modal__title) {
    clip-path: inset(50%);
    height: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
    width: 1px;
  }

  :global(.st-confirm-dialog > .st-modal__footer:empty) {
    display: none;
  }

  :global(.st-confirm-dialog > .st-modal__header .st-modal__close) {
    min-width: 44px;
    min-height: 44px;
  }

  :global(.st-confirm-dialog__content) {
    display: grid;
    text-align: center;
  }

  :global(.st-confirm-dialog__icon) {
    display: flex;
    justify-content: center;
  }

  :global(.st-confirm-dialog__title) {
    font-size: 1.25rem;
    font-weight: bold;
    line-height: 1.2;
    margin: 0;
  }

  :global(.st-confirm-dialog__error) {
    color: var(--st-semantic-feedback-error, var(--st-semantic-text-primary));
  }

  :global(.st-confirm-dialog__icon),
  :global(.st-confirm-dialog__title),
  :global(.st-confirm-dialog__message),
  :global(.st-confirm-dialog__status:not(:empty)),
  :global(.st-confirm-dialog__error:not(:empty)) {
    margin-bottom: var(--st-spacing-3, 0.75rem);
  }

  :global(.st-confirm-dialog__actions) {
    direction: ltr;
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  :global(.st-confirm-dialog button[aria-disabled="true"]) {
    cursor: not-allowed;
    opacity: var(--st-component-button-anatomy-states-disabled-opacity, 0.55);
  }

  :global(.st-confirm-dialog__actions .st-button) {
    box-sizing: border-box;
    min-height: 44px;
    min-width: 44px;
    text-transform: none;
    width: 100%;
  }

  @media (width < 600px) {
    :global(.st-confirm-dialog__actions .st-button) {
      height: 48px;
      max-height: 48px;
      padding: 0 var(--st-spacing-2, 0.5rem);
      white-space: normal;
      word-break: normal;
      overflow-wrap: normal;
    }
  }

  @media (width >= 600px) {
    :global(.st-confirm-dialog__actions) {
      display: flex;
      justify-content: center;
    }

    :global(.st-confirm-dialog__actions .st-button) {
      width: auto;
    }
  }
</style>
