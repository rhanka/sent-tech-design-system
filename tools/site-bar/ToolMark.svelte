<script>
  import Cat from '@lucide/svelte/icons/cat'
  let { id, size=14 }=$props()
  const marks=__TOOLS__
</script>
<span aria-hidden="true" style:width={size+'px'} style:height={size+'px'}>
  {#if marks[id]}<img alt="" width={size} height={size} src={marks[id]} />
  {:else if id===2}<b style:font-size={size*.65+'px'}>M</b>
  {:else}<Cat {size} strokeWidth={2.3}/>{/if}
</span>
<style>
  span,b { display:inline-flex; align-items:center; justify-content:center; flex:none; line-height:1; }
  span {color:var(--st-semantic-text-secondary);}
  b {width:100%; height:100%; color:#297fc6; border:1.4px solid currentColor; border-radius:50%; font-weight:760;}
  :global([data-color-mode=dark]) b {color:#69b3ff}
</style>
