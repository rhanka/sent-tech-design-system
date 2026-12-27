<script>
  import {tick} from 'svelte'
  import AppShell from '@ds/AppShell.svelte'
  import NavRail from '@ds/NavRail.svelte'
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
  import Layers from '@lucide/svelte/icons/layers'
  import ListChecks from '@lucide/svelte/icons/list-checks'
  import SquarePen from '@lucide/svelte/icons/square-pen'
  import Search from '@lucide/svelte/icons/search'
  import PaneSign from '@ds/PaneSign.svelte'
  import PortfolioPane from '@chat/pane/PortfolioPane.svelte'
  import ToolMark from './ToolMark.svelte'
  import Conversation from './Conversation.svelte'
  import {hierarchy,initialBranches,paneWords,sessions} from './fixtures.js'

  let product=$state('Remote'), locale=$state('fr'), mode=$state('light')
  let mobile=$state(innerWidth<768), siteMenu=$state(false), paneOpen=$state(true), drawer=$state(false)
  let openSections=$state(['portfolios','activity']), pane=$state(), navRail=$state()
  let lastTarget=$state('portfolios')
  const splitStorage=new Map()
  const splitPreference={getItem:key=>splitStorage.get(key)??null,setItem:(key,value)=>splitStorage.set(key,value)}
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
    if (page || locked || !signedIn || !(mobile ? drawer : paneOpen)) filter=''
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
    {label:t('Commentaires','Comments'),icon:MessageSquare,count:3,mobileBar:true,onclick:()=>dialog='comments'},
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
  const pending=$derived(tree.nodes.find(node=>node.decision)?.decision)
  const shortcuts=$derived([
    {id:'portfolios',label:t('Portefeuilles et conversations','Portfolios and conversations'),icon:portfoliosIcon},
    {id:'activity',label:words.activityTabs,icon:decisionsIcon,indicator:pending?signal:undefined,description:words.signLabels[pending]},
    {id:'new',label:t('Nouvelle conversation','New conversation'),icon:newIcon},
    {id:'search',label:words.search,icon:searchIcon}
  ])
  const phoneActions=$derived(shortcuts.slice(0,2).map(action=>({
    ...action,icon:action.id==='activity'?ListChecks:Layers,mobileBar:true,
    opensDialog:true,onclick:()=>showPane(action.id)
  })))
  async function showPane(target){
    lastTarget=target
    siteMenu=false
    if(target==='new'){dialog='new';return}
    if(mobile)drawer=true
    else paneOpen=true
    await tick()
    await pane?.focusSection(target)
  }
  async function closePane(){
    if(mobile)drawer=false
    else paneOpen=false
    await tick()
    navRail?.focusItem(lastTarget)
  }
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
{#snippet portfoliosIcon()}<Layers size={20} aria-hidden="true"/>{/snippet}
{#snippet decisionsIcon()}<ListChecks size={20} aria-hidden="true"/>{/snippet}
{#snippet newIcon()}<SquarePen size={20} aria-hidden="true"/>{/snippet}
{#snippet searchIcon()}<Search size={20} aria-hidden="true"/>{/snippet}
{#snippet signal()}{#if pending}<PaneSign state={pending} labels={words.signLabels}/>{/if}{/snippet}
{#snippet primaryRail()}
  <NavRail bind:this={navRail} iconOnly label={words.navigation} items={shortcuts} onItemSelect={showPane}/>
{/snippet}
{#snippet navigation()}
  <PortfolioPane bind:this={pane} bind:openSections splitStorage={splitPreference}
    layout={mobile?'drawer':'rail'} drawerOpen={drawer} onDrawerClose={closePane}
    {words} nodes={tree.nodes} expanded={filter?branchKeys:expanded} selectedKey={selected}
    onToggle={toggle} onSelect={key=>selected=key} onOpenConversation={openSession} openOnActivate
    scope={{...scope,agentRef:selected,portfolioUlid:selected,workspaceId:selected,tenantId:'demo'}}
    scopeLabel={scope.label} activeTab={tab} {decisions} {tracking}
    onTabChange={value=>tab=value} onAnswer={openSession} onClose={closePane}
    onNew={()=>dialog='new'} onSearch={value=>filter=value}
    emptyLabel={t('Aucune session ne correspond.','No matching sessions.')}
    onExpandAll={open=>{expanded=open?branchKeys:[];if(!open)selected=scope.path[0]??selected}}
    showInactive={inactive} onInactive={v=>inactive=v}/>
{/snippet}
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
    nav={page?[{label:pageTitle,href:'#minutes',active:true,titleOnly:true}]:[]}
    services={page?services:mobile&&signedIn&&!locked?phoneActions:[]}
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
    <AppShell variant="workspace" class="workspace" panelCollapse="none"
      primaryRail={!mobile&&!paneOpen?primaryRail:undefined} primaryRailLabel={words.navigation}
      navigationPanel={!mobile&&paneOpen?navigation:undefined} navigationLabel={words.navigation}
      panelResize panelMinWidth={270} panelMaxWidth={480} panelResizeStep={10}
      navigationResizeLabel={t('Largeur du volet','Pane width')} panelWidths={{navigationPanel:width}}
      onPanelResize={(_,next)=>width=next}>
      {#if mobile}<div class="overlay" hidden={!drawer}>{@render navigation()}</div>{/if}
      <div class="thread" inert={mobile&&drawer}>
        <Conversation {session} {t} {locale} {words} {chats} {working} {done} {preferences} {drafts}/>
      </div>
    </AppShell>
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
      <Button variant="secondary" aria-label={t('Outil ','Tool ')+(id+1)} onclick={()=>create(id)}><ToolMark {id}/></Button>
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
  .overlay {position:absolute;inset:0;z-index:10;}
  .thread {height:100%; display:flex; flex-direction:column;}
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
