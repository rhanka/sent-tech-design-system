<script lang="ts">
  import { CodeSnippet, CopyButton, EmptyState } from "@sentropic/design-system-svelte";

  let { title, message, commands, warning, status, copyLabel, copiedLabel }: {
    title: string;
    message: string;
    commands: { label: string; code: string }[];
    warning: string;
    status: string;
    copyLabel: string;
    copiedLabel: string;
  } = $props();
</script>

<div class="enrolment">
  <EmptyState {title} {message}>
    {#each commands as command (command.code)}
      <div class="step">
        <div class="step-title">
          <strong>{command.label}</strong>
          <CopyButton size="sm" value={command.code} label={copyLabel} {copiedLabel} aria-label={copyLabel + " · " + command.label} />
        </div>
        <CodeSnippet code={command.code} language="sh" copyable={false} />
      </div>
    {/each}
    <p>{warning} <CodeSnippet inline code={status} /></p>
  </EmptyState>
</div>

<style>
  .enrolment {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .enrolment :global(.st-empty-state),
  .enrolment :global(.st-empty-state__content),
  .step {
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }

  .enrolment :global(.st-empty-state) {
    padding: clamp(0.75rem, 4cqi, 2rem);
  }

  .step {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    margin-top: var(--st-spacing-2, 0.5rem);
    text-align: start;
  }

  .step-title {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem;
  }

  .step :global(.st-codeSnippet) {
    padding-inline-end: 0.875rem;
  }

  .enrolment p {
    color: var(--st-semantic-text-secondary);
    margin: var(--st-spacing-2, 0.5rem) 0 0;
  }
</style>
