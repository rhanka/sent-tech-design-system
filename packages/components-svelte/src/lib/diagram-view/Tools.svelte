<script lang="ts">
  import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
  import "@sentropic/diagram-canvas/editor/controls.css";
  import Input from "../Input.svelte";
  import Select from "../Select.svelte";
  import Button from "../Button.svelte";
  import Icon from "../Icon.svelte";
  import IconButton from "../IconButton.svelte";
  import Tooltip from "../Tooltip.svelte";
  import Modal from "../Modal.svelte";
  let { panel }: { panel: ToolPanel } = $props();
</script>

{#snippet action(b: ToolPanel["save"])}
  <span data-action={b.id} data-variant={b.variant}>
    {#if b.icon}
      <Tooltip content={b.label}>
        <IconButton variant={b.variant === "danger" ? "danger" : "secondary"} aria-label={b.label}
          aria-pressed={b.pressed} aria-expanded={b.expanded} disabled={b.disabled} onclick={b.run}>
          <Icon name={b.icon} />
        </IconButton>
      </Tooltip>
    {:else}
      <Button variant={b.variant} size="sm" disabled={b.disabled} onclick={b.run}>{b.label}</Button>
    {/if}
  </span>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (delegated keyboard shortcuts) -->
<section class="st-diagramView-panel" aria-label={panel.label} onkeydown={panel.key}>
  {#if panel.deletion}
    {@const dialog = panel.deletion}
    <Modal open title={dialog.title} preventDismiss>
      {#if dialog.choices.length}
        <fieldset class="st-diagramView-deleteChoices" aria-label={dialog.title}>
          {#each dialog.choices as choice (choice.value)}
            <label><input type="radio" name={dialog.group} checked={dialog.value === choice.value}
              onchange={() => dialog.pick(choice.value)} />{choice.label}</label>
          {/each}
        </fieldset>
      {/if}
      {#if dialog.warnings.length}
        <div role="note" aria-live="polite">
          {#each dialog.warnings as warning (warning)}<p>{warning}</p>{/each}
        </div>
      {/if}
      {#snippet footer()}
        <span data-action="validate-delete"><Button variant="danger" disabled={dialog.disabled} onclick={dialog.apply}>{dialog.accept}</Button></span>
        <span data-action="cancel-delete" data-modal-initial-focus><Button variant="secondary" onclick={dialog.dismiss}>{dialog.cancel}</Button></span>
      {/snippet}
    </Modal>
  {/if}
  {@render action(panel.save)}
  <div class="st-diagramView-tools">
    <div>{#each panel.modes as b (b.id)}{@render action(b)}{/each}</div>
    <div>{#each panel.history as b (b.id)}{@render action(b)}{/each}</div>
  </div>
  <div class="st-diagramView-inspector" data-folded={!panel.disclosure.expanded}>
    <div class="st-diagramView-status">
      <span role="status">{panel.status}</span>
      {#if !panel.confirm}{@render action(panel.disclosure)}{/if}
    </div>
    {#if panel.refusal}<div class="st-diagramTools__refusal" role="alert">{panel.refusal}</div>{/if}
    <div class="st-diagramView-fields" data-empty={panel.empty}>
      {#each panel.fields as f (f.id)}
        <div data-field={f.id}>
          {#if f.options}
            <Select label={f.label} value={f.value} onchange={e => f.set(e.currentTarget.value)}>
              {#each f.options as option (option.value)}
                <option value={option.value} disabled={option.disabled}>{option.label}</option>
              {/each}
            </Select>
          {:else}
            <Input label={f.label} value={f.value} oninput={e => f.set(e.currentTarget.value)} />
          {/if}
          {#if f.action}{@render action(f.action)}{/if}
        </div>
      {/each}
      {#if panel.hint}<div class="st-diagramView-hint">{panel.hint}</div>{/if}
      {#if panel.actions.length}
        <div class="st-diagramView-actions">{#each panel.actions as b (b.id)}{@render action(b)}{/each}</div>
      {/if}
    </div>
  </div>
</section>

<style>
  .st-diagramTools__refusal { text-align: center; }
</style>
