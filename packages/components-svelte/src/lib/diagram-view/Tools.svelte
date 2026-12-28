<script lang="ts">
  import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
  import "@sentropic/diagram-canvas/editor/controls.css";
  import Input from "../Input.svelte";
  import Select from "../Select.svelte";
  import Button from "../Button.svelte";
  let { panel }: { panel: ToolPanel } = $props();
</script>

{#snippet buttons(items: ToolPanel["actions"])}
  {#each items as b (b.id)}
    <span data-action={b.id}><Button variant={b.variant} disabled={b.disabled} onclick={b.run}>{b.label}</Button></span>
  {/each}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (delegated keyboard shortcuts) -->
<section class="st-diagramView-panel" aria-label={panel.label} onkeydown={panel.key}>
  <div class="st-diagramView-tools">{@render buttons(panel.toolbar)}<span role="status">{panel.status}</span></div>
  {#if panel.refusal}<div role="alert">{panel.refusal}</div>{/if}
  <div class="st-diagramView-fields">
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
      </div>
    {/each}
  </div>
  {#if panel.hint}<div>{panel.hint}</div>{/if}
  {#if panel.actions.length}<div class="st-diagramView-tools">{@render buttons(panel.actions)}</div>{/if}
</section>

<style>
  /* The panel grid sets the column width, including the single selection
     field. Keep the scoped Input and Select styles aligned with that grid. */
  .st-diagramView-fields {
    --st-component-field-maxWidth: 100%;
    --st-component-field-labelTypography-size: 1rem;
  }
</style>
