<script>
  import Tabs from '@ds/Tabs.svelte'
  import Button from '@ds/Button.svelte'
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  let product = $state('Remote')
  let viewport = $state(innerWidth < 768 ? 'phone' : 'desktop')
  let expanded = $state(false)
  let frame = $state()
  let fr = $state(true)
  let small = $state(innerWidth < 768)
  const t=(a,b)=>fr?a:b
  const items = values => values.map(([value,label])=>({value,label,content:''}))
  const srcdoc='<!doctype html><html lang="fr" data-st-theme="sent-tech" data-color-mode="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+document.getElementById('skin').textContent+'</style></head><body data-product><scr'+'ipt>'+document.getElementById('runtime').textContent+'</scr'+'ipt></body></html>'
  function change(value){
    product=value
    frame?.contentWindow?.review?.(product)
    expanded=false
  }
  function reset(){
    product='Remote'
    expanded=false
    fr=true
    document.documentElement.dataset.colorMode='light'
    frame.srcdoc=srcdoc
  }
  window.reviewState = (locale,mode) => {
    fr=locale==='fr'
    document.documentElement.lang=locale
    document.documentElement.dataset.colorMode=mode
    return product
  }
</script>
<svelte:window onresize={()=>small=innerWidth < 768}/>
<main class:small>
  <aside aria-label={t('Maquette','Preview')}>
    {#if small}
      <Button size="sm" variant="ghost" aria-expanded={expanded} onclick={()=>expanded=!expanded}><SlidersHorizontal size={14}/>{t('Maquette','Preview')}</Button>
    {/if}
    {#if !small || expanded}
      <div class="choices">
        <Tabs controlled label={t('Produit','Product')} activeValue={product} items={items([['Remote','Remote'],['Pages','Pages']])} onchange={change}/>
        <Tabs controlled label={t('Écran','Screen')} activeValue={viewport} items={items([['phone',t('Téléphone','Phone')],['desktop',t('Ordinateur','Desktop')]])} onchange={value=>{viewport=value;expanded=false}}/>
        <Button size="sm" variant="ghost" onclick={reset}><RotateCcw size={14}/>{t('Recommencer','Reset')}</Button>
        <span>{t('Maquette · Rien n’est envoyé.','Preview · Nothing is sent.')}</span>
      </div>
    {/if}
  </aside>
  <div class="stage" class:phone={viewport==='phone'} class:desktop={viewport==='desktop'}>
    <iframe title={product} bind:this={frame} {srcdoc}></iframe>
  </div>
</main>
<style>
  main { height:100%; display:grid; grid-template-rows:auto minmax(0,1fr); }
  aside { position: relative; z-index:2; background:var(--st-semantic-surface-subtle); border-bottom:1px solid var(--st-semantic-border-subtle); }
  .choices { display:flex; align-items:center; gap:24px; padding:0 20px; --st-component-tabs-tabPaddingBlock:10px; --st-component-tabs-tabPaddingInline:6px; --st-component-tabs-tabFontSize:.8125rem; }
  .choices :global(.st-tabs) {gap:0}
  .choices :global(.st-tabs__list) {border-bottom:0}
  .choices span {margin-left:auto; font-size:.8125rem; color:var(--st-semantic-text-secondary)}
  .small .choices {position:absolute; top:100%; left:0; right:0; flex-wrap:wrap; justify-content:center; padding:8px 10px 14px; gap:8px 14px; background:var(--st-semantic-surface-subtle); border-bottom:1px solid var(--st-semantic-border-subtle); box-shadow:var(--st-shadow-medium)}
  .small .choices span {margin:0}
  .stage {display:grid; grid-template-rows:100%; grid-template-columns:100%; place-items:center; overflow:auto; background:color-mix(in srgb,var(--st-semantic-border-subtle) 65%, var(--st-semantic-surface-default));}
  iframe {width:100%;height:100%;border:0;display:block;background:var(--st-semantic-surface-default)}
  .phone iframe {width:min(390px,100%); height:min(844px,100%); box-shadow:0 0 0 1px var(--st-semantic-border-subtle),0 4px 20px rgb(15 23 42 / .1);}
  .small .desktop iframe {min-width:1100px; justify-self:start}
  @media(max-width:850px) {main:not(.small) .choices span {display:none}}
</style>
