<script>
  import AppChrome from '@ds/AppChrome.svelte'
  import IdentityMenu from '@ds/IdentityMenu.svelte'
  import Modal from '@ds/Modal.svelte'
  import Button from '@ds/Button.svelte'
  import Power from '@ds/lucide/power.svelte'
  import MessageSquare from '@lucide/svelte/icons/message-square'
  import Link from '@lucide/svelte/icons/link-2'
  import Ellipsis from '@lucide/svelte/icons/ellipsis'
  import Copy from '@lucide/svelte/icons/copy'
  import External from '@lucide/svelte/icons/external-link'
  import History from '@lucide/svelte/icons/history'
  import Trash from '@lucide/svelte/icons/trash-2'
  import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open'
  import PaneSign from '@ds/PaneSign.svelte'
  import PortfolioPane from '@chat/pane/PortfolioPane.svelte'
  import ToolMark from './ToolMark.svelte'
  import Conversation from './Conversation.svelte'
  import {hierarchy,initialBranches,paneWords,sessions} from './fixtures.js'

  let product=$state('Remote'), locale=$state('fr'), mode=$state('light')
  let mobile=$state(innerWidth<768), siteMenu=$state(false), rail=$state(true), drawer=$state(false)
  let signedIn=$state(true), locked=$state(false), dialog=$state(''), width=$state(320)
  let selected=$state('reviewer'), current=$state('reviewer'), tab=$state('decisions')
  let expanded=$state([...initialBranches]), inactive=$state(false), filter=$state('')
  let done=$state({}), working=$state({}), chats=$state({}), extras=$state([])
  const preferences=$state({}), drafts=$state({})
  let actors=$state(Object.fromEntries(sessions.map(row=>[row[0],row])))
  const user={displayName:'Fabien Antoine',email:'fabien.antoine@example.com'}
  const t = (fr,en) => locale==='fr'?fr:en
  const page=$derived(product==='Pages')
  // A hidden search must not keep filtering the next pane, including inactive sessions.
  $effect(()=>{
    if (page || locked || !signedIn || !(mobile ? drawer : rail)) filter=''
  })
  const pageTitle=$derived(t('Compte rendu de réunion','Meeting minutes'))
  const close=$derived(t('Fermer','Close'))
  const cut=$derived(t('Couper Remote','Disconnect Remote'))
  const changeProduct=(target)=>{
    product=target; siteMenu=false; drawer=false; dialog=''
  }
  window.review=changeProduct
  product=parent.reviewState?.(locale,mode)??product
  $effect(()=>{
    document.documentElement.lang=locale
    document.documentElement.dataset.colorMode=mode
    document.title=product
    parent.reviewState?.(locale,mode)
  })
  const services=$derived([
    {label:t('Commentaires','Comments'),icon:MessageSquare,count:3,onclick:()=>dialog='comments'},
    {label:t('Partager','Share'),icon:Link,onclick:()=>dialog='share'},
    {label:t('Plus','More'),icon:Ellipsis,items:[
      {label:t('Copier le lien','Copy link'),icon:Copy,onclick:()=>dialog='share'},
      {label:t('Ouvrir seule','Open on its own'),icon:External,onclick:()=>dialog='page'},
      {label:t('Versions','Versions'),icon:History,onclick:()=>dialog='versions'},
      {label:t('Supprimer','Delete'),icon:Trash,onclick:()=>dialog='delete'}
    ]}
  ])
  const identityProps=$derived({user, isAuthenticated:signedIn, accountLabel:t('Compte','Account'),
    loginLabel:t('Se connecter','Sign in'), logoutLabel:t('Se déconnecter','Sign out'),
    onLogin:()=>{signedIn=true; siteMenu=false},onLogout:()=>{signedIn=false;siteMenu=false;drawer=false},
    actions:page||locked?[]:[{icon:Power,label:cut,onclick:()=>{siteMenu=false;dialog='cut'}}]})
  const tree=$derived(hierarchy({t,actors,marks:[first,second,third,fourth,fifth],done,inactive,filter,extras,working}))
  const scope=$derived(tree.index[selected])
  const session=$derived(tree.index[current])
  const words=$derived(paneWords(t,scope.kind))
  const branchKeys=$derived(Object.values(tree.index).filter(row=>row.childCount).map(row=>row.key))
  const decisions=$derived([
    {id:'reviewer',title:t('Retour clavier du menu','Keyboard navigation in the menu'),impact:'halted'},
    {id:'ds',title:t('Présentation du volet','Pane layout'),impact:'awaited'},
    {id:'base',title:t('Vérification','Verification'),impact:'blocking'}
  ].filter(d=>!done[d.id]&&(d.id===selected||tree.index[d.id].path.includes(selected))))
  const tracking=$derived([
    {id:'k',title:t('Tester le retour clavier','Test keyboard navigation')},
    {id:'f',title:t('Vérifier le retour du focus','Verify focus restoration')},
    {id:'m',title:t('Construire le menu en cascade','Build the cascading menu')}
  ])
  function toggle(key,open){
    if(!open && scope.path.includes(key)) selected=key
    expanded=open?[...expanded,key]:expanded.filter(k=>k!==key)
  }
  function openSession(key){
    selected=current=key
    drawer=false
    expanded=[...new Set([...expanded,...tree.index[key].path])]
  }
  function create(tool){
    const path=[...scope.path,scope.key]
    const target=path.find(key=>key.startsWith('r-'))??(path.includes('p-team')?'r-ds':path[0])
    const key='new'+extras.length
    actors[key]=[key,'agent','Nouvelle conversation','New conversation',tool,'neutral',tree.index[target].label]
    extras.push([key,target])
    filter=''; dialog=''; openSession(key)
  }
  const resize=(amount)=>width=Math.min(480,Math.max(270,amount))
  const pageDialog=$derived({
    share:t('Partager le compte rendu','Share meeting minutes'), comments:t('Commentaires','Comments'),
    versions:t('Versions','Versions'),page:pageTitle,delete:t('Supprimer cette page ?','Delete this page?')
  })
</script>
<!-- In srcdoc, a fragment would otherwise load the surrounding preview inside itself. -->
<svelte:window
  onclick={event=>{
    const link=event.target.closest?.('a[href^="#"]')
    if (!link) return
    event.preventDefault()
    if (page) document.getElementById('minutes')?.scrollTo(0,0)
  }}
  onresize={()=>{mobile=innerWidth<768;if(!mobile){siteMenu=false;drawer=false}}}/>
{#snippet first()}<ToolMark id={0}/>{/snippet}
{#snippet second()}<ToolMark id={1}/>{/snippet}
{#snippet third()}<ToolMark id={2}/>{/snippet}
{#snippet fourth()}<ToolMark id={3}/>{/snippet}
{#snippet fifth()}<ToolMark id={4}/>{/snippet}
{#snippet documentContent()}
  <article>
    <h1>{pageTitle}</h1>
    <p>{t('Sentropic · 27 décembre 2026','Sentropic · December 27, 2026')}</p>
    <h2>{t('Menu en cascade','Cascading menu')}</h2>
    <p>{t('Les portefeuilles regroupent les dépôts et leurs conversations. Sur téléphone, choisir une conversation referme le volet.','Portfolios group repositories and their conversations. On a phone, choosing a conversation closes the pane.')}</p>
    <h2>{t('À vérifier','To check')}</h2>
    <ul>{#each tracking as task}<li>{task.title}</li>{/each}</ul>
  </article>
{/snippet}
<div class="product">
  <AppChrome logoSrc={__MARK__} productName={product} brandHref="#"
    nav={page?[{label:pageTitle,href:'#minutes',active:true,titleOnly:true}]:[]} services={page?services:[]}
    {locale} localeLabel={t('Langue','Language')} onLocaleChange={v=>locale=v}
    colorMode={mode} colorModeLabels={{light:t('Clair','Light'),dark:t('Sombre','Dark'),auto:t('Automatique','Automatic')}}
    modeLabel={t('Apparence','Appearance')} onColorModeChange={v=>mode=v}
    mobileMenuOpen={siteMenu} menuLabel={t('Menu du site','Site menu')} closeLabel={close}
    onMobileMenuToggle={()=>{drawer=false;siteMenu=!siteMenu}}>
    {#snippet identity()}<IdentityMenu {...identityProps} compact/>{/snippet}
    {#snippet mobileIdentity()}<IdentityMenu {...identityProps} variant="accordion" size="touch" defaultOpen />{/snippet}
  </AppChrome>
  {#if !signedIn || (!page&&locked)}
    <section class="welcome">
      <h2>{!signedIn?t('Tu es déconnecté.','You are signed out.'):t('Accès à Remote coupé.','Remote access disconnected.')}</h2>
      {#if signedIn}<p>{t('Les sessions continuent sur les postes.','Sessions continue on the workstations.')}</p>{/if}
      <Button onclick={()=>{if(!signedIn)signedIn=true;else locked=false}}>{!signedIn?identityProps.loginLabel:t('Rouvrir l’accès','Reopen access')}</Button>
    </section>
  {:else if page}
    <div class="reader" id="minutes">{@render documentContent()}</div>
  {:else}
    <main class="workspace">
      {#if !mobile&&rail || mobile&&drawer}
        <div class="paneHost" class:overlay={mobile} style:width={mobile?'100%':width+'px'}>
          <PortfolioPane layout={mobile?'drawer':'rail'} drawerOpen={drawer} onDrawerClose={()=>drawer=false}
            {words} nodes={tree.nodes} expanded={filter?branchKeys:expanded} selectedKey={selected}
            onToggle={toggle} onSelect={key=>selected=key} onOpenConversation={openSession} openOnActivate
            scope={{...scope,agentRef:selected,portfolioUlid:selected,workspaceId:selected,tenantId:'demo'}}
            scopeLabel={scope.label} activeTab={tab} {decisions} {tracking}
            onTabChange={value=>tab=value} onAnswer={openSession}
            onClose={()=>{if(mobile)drawer=false;else rail=false}}
            onNew={()=>dialog='new'} onSearch={value=>filter=value}
            emptyLabel={t('Aucune session ne correspond.','No matching sessions.')}
            onExpandAll={open=>{expanded=open?branchKeys:[];if(!open)selected=scope.path[0]??selected}}
            showInactive={inactive} onInactive={v=>inactive=v}/>
        </div>
        {#if !mobile}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
          <div class="resize" role="separator" aria-label={t('Largeur du volet','Pane width')} aria-orientation="vertical" aria-valuemin={270} aria-valuemax={480} aria-valuenow={width} tabindex="0"
            onkeydown={e=>{if(['ArrowRight','ArrowLeft'].includes(e.key))resize(width+(e.key==='ArrowRight'?10:-10))}}
            onpointerdown={e=>{e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}}
            onpointermove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(e.clientX)}}></div>
        {/if}
      {/if}
      <div class="thread" inert={mobile&&drawer}>
        {#if mobile||!rail}
          <div class="openPane">
            <Button variant="ghost" size="sm" onclick={()=>{siteMenu=false;if(mobile)drawer=true;else rail=true}}>
              <PanelLeftOpen size={17}/>{words.title}
              {#if tree.nodes.find(node=>node.decision)}<PaneSign state={tree.nodes.find(node=>node.decision).decision} labels={words.signLabels}/>{/if}
            </Button>
          </div>
        {/if}
        <Conversation {session} {t} {locale} {words} {chats} {working} {done} {preferences} {drafts}/>
      </div>
    </main>
  {/if}
</div>

<Modal class="cutReview" open={dialog==='cut'} title={t('Couper Remote pour tout le monde ?','Disconnect everyone from Remote?')} closeLabel={close} onclose={()=>dialog=''}>
  <p class="consequences">{t('Tous les navigateurs seront déconnectés de Remote. Les sessions continueront sur les postes. Tu pourras rouvrir l’accès avec ta clé d’accès.','All browsers will disconnect from Remote. Sessions will keep running on the workstations. You can reopen access with your passkey.')}</p>
  {#snippet footer()}
    <Button variant="secondary" onclick={()=>dialog=''}>{t('Annuler','Cancel')}</Button>
    <Button variant="danger" onclick={()=>{dialog='';locked=true;drawer=false}}>{cut}</Button>
  {/snippet}
</Modal>
<Modal open={dialog==='new'} title={t('Nouvelle conversation','New conversation')} description={t('Choisis un outil.','Choose a tool.')} closeLabel={close} onclose={()=>dialog=''}>
  <div class="toolList">
    {#each [0,1,2,3,4] as id}
      <Button variant="secondary" aria-label={t('Outil ','Tool ')+(id+1)} onclick={()=>create(id)}><ToolMark {id} size={21}/></Button>
    {/each}
  </div>
</Modal>
<Modal open={!!pageDialog[dialog]} title={pageDialog[dialog]??''} closeLabel={close} onclose={()=>dialog=''}>
  {#if dialog==='comments'}{#each tracking as task}<p>{task.title}</p>{/each}
  {:else if dialog==='page'}{@render documentContent()}
  {:else if dialog==='versions'}<p>{t('27 décembre 2026 · Version actuelle','December 27, 2026 · Current version')}</p>
  {:else if dialog==='share'}<p>{t('Le partage du lien est désactivé dans la maquette.','Link sharing is disabled in the preview.')}</p>
  {:else}<p>{t('Cette page d’exemple est en lecture seule.','This example page is read-only.')}</p>{/if}
</Modal>
<style>
  .product {display:grid; grid-template-rows:auto minmax(0,1fr); height:100%;}
  .workspace {position:relative;display:flex;min-height:0;min-width:0;}
  .paneHost {flex:none; min-width:0; background:var(--st-semantic-surface-subtle);border-right:1px solid var(--st-semantic-border-subtle);}
  .overlay {position:absolute;inset:0;background:none;border:0;z-index:10;}
  .resize {width:8px; margin:0 -4px; cursor:col-resize; touch-action:none; z-index:3;}
  .resize:hover {background:color-mix(in srgb,var(--st-semantic-action-primary) 12%,transparent)}
  .thread {flex:auto; min-width:0; min-height:0; display:flex; flex-direction:column;}
  .openPane {border-bottom:1px solid var(--st-semantic-border-subtle);padding:0 6px;display:flex;align-items:center;min-height:44px;}
  .welcome {margin:auto; text-align:center; padding:20px;}
  .consequences {margin:0; font-size:var(--st-typography-control-size); max-width:65ch;}
  :global(.cutReview .st-modal__close) {
    flex:none; width:2.25rem; height:2.25rem; padding:0;
    border-radius:var(--st-radius-md); color:var(--st-semantic-text-secondary);
  }
  :global(.cutReview .st-modal__close:hover) {background:var(--st-semantic-surface-subtle)}
  .toolList {display:flex; flex-wrap:wrap; gap:8px;}
  .reader {overflow:auto;}
  article {max-width:760px;padding:clamp(20px,5vw,64px) 24px;margin:auto;line-height:1.65;}
  article h1 {font-size:clamp(1.65rem,4vw,2.2rem);letter-spacing:-.03em;margin:0;}
  article h2 {margin:1.6em 0 .5em;font-size:1.2rem;}
  article p {margin:.5em 0;color:var(--st-semantic-text-secondary);}
  article ul {padding-left:20px;}
</style>
