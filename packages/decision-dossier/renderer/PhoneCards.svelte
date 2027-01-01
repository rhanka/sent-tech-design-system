<script>
  import { phoneSizes } from "./phone-cards.js"

  let { nodes, label } = $props()
  const sizes = Object.entries(phoneSizes).map(([name, size]) => `--dossier-phone-${name}:${size}px`).join(";")
  const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;" }
  // Let long identifiers break after their separators.
  const soft = text => text.replace(/[&<>]/g, character => escapes[character]).replace(/([/._-])(?=[\p{L}\p{N}])/gu, "$1<wbr>")
</script>

{#snippet content(node)}
  {#if node.kicker}<small>{@html soft(node.kicker)}</small>{/if}
  <strong>{@html soft(node.title)}</strong>
  {#each node.text as line}<span>{@html soft(line)}</span>{/each}
  {#if node.links.length}
    <ul>
      {#each node.links as link (link.id)}
        <li data-phone-link={link.id}>{#if link.label}{@html soft(link.label)}{" "}{/if}→ <b>{@html soft(link.target)}</b></li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet list(nodes)}
  {#each nodes as node (node.id)}
    <div class={node.children.length ? "dossier-phone-zone" : "dossier-phone-card"} role="group" aria-label={node.title}
      data-phone-item={node.id} data-wide={node.wide ? "" : undefined}>
      {#if node.children.length}
        <div class="dossier-phone-head">{@render content(node)}</div>
        {@render list(node.children)}
      {:else}
        {@render content(node)}
      {/if}
    </div>
  {/each}
{/snippet}

<div class="dossier-phone-cards" role="region" aria-label={label} style={sizes}>{@render list(nodes)}</div>
