<script>
  import {tick} from 'svelte'
  import ChatComposer from '@chat/components/ChatComposer.svelte'
  import ModelSelector from '@chat/components/ModelSelector.svelte'
  import ReasoningSelector from '@chat/components/ReasoningSelector.svelte'
  import MessageActions from '@chat/components/MessageActions.svelte'
  import {formatModelSelectionKey,groupModelsByProvider,computeModelSelectorWidthCh} from '@chat/utils/model-selection.ts'
  import {modelsForTool,composerLabels} from './models.js'
  import ChatComposerActions from '@chat/components/ChatComposerActions.svelte'
  import ChatTimeline from '@chat/components/ChatTimeline.svelte'
  import ChatThread from '@ds/ChatThread.svelte'
  import ChatMessage from '@ds/ChatMessage.svelte'
  import Collapsible from '@ds/Collapsible.svelte'
  import ChatPermissionRequest from '@ds/ChatPermissionRequest.svelte'
  import ChatQuestion from '@ds/ChatQuestion.svelte'
  import PaneSign from '@ds/PaneSign.svelte'
  import Textarea from '@ds/Textarea.svelte'
  import Send from '@ds/lucide/send.svelte'
  import Square from '@ds/lucide/square.svelte'
  import {PERMISSION_LABELS_FR} from '@ds/chat-code.ts'
  import ToolMark from './ToolMark.svelte'
  let {session,t,locale,words,chats,working,done,preferences,drafts}=$props()
  const key=$derived(session.key)
  const writing=$derived(t('Écrire un message…','Write a message…'))
  const strings=$derived(composerLabels(t))
  const labels=name=>strings[name]
  const models=$derived(modelsForTool[session.toolId])
  const model=$derived(models.find(m=>m.model_id===preferences[key]?.modelId)??models[0])
  const groups=$derived(groupModelsByProvider([{
    provider_id:model.provider_id, label:labels('chat.model.selector.label'), status:'ready'
  }],models))
  const level=$derived(model.levels.includes(preferences[key]?.level)
    ? preferences[key].level : model.levels.includes('medium')?'medium':model.levels[0])
  let composer=$state(), copied=$state.raw()
  async function copy(message){
    try {
      await navigator.clipboard.writeText(message.content)
    } catch {
      // Some file viewers deny the async clipboard API in a child frame.
      const write=event=>{
        event.clipboardData.setData('text/plain',message.content)
        event.preventDefault()
      }
      document.addEventListener('copy',write,{once:true})
      try { if(!document.execCommand('copy'))return }
      finally { document.removeEventListener('copy',write) }
    }
    const flash=setTimeout(()=>{if(copied?.flash===flash)copied=undefined},1500)
    copied={message,flash}
  }
  async function edit(content){
    drafts[key]=content
    await tick()
    const field=composer.querySelector('textarea')
    field.focus()
    field.setSelectionRange(content.length,content.length)
  }
  const dialog=$derived(session.toolId===3?'npm run build':session.toolId===2?'src/app.ts':session.toolId===0?'npm run test:unit':'cargo test --workspace')
  const initial=$derived.by(()=>{
    if(key.startsWith('new'))return []
    if(key==='ds')return [t('Comment présenter le volet sur téléphone ?','How should the pane work on a phone?'),t('Le menu peut conserver les mêmes lignes que sur ordinateur. Il reste à préciser son ouverture et le retour à la conversation.','The menu can keep the same rows as on desktop. We still need to decide how it opens and how to return to the conversation.')]
    if(key==='reviewer')return [t('Vérifie le retour du focus quand on ferme un sous-menu avec Échap.','Check where focus goes after closing a submenu with Escape.'),t('Le focus se perdait à la fermeture. J’ai corrigé le menu pour qu’il revienne sur le bouton d’ouverture. Je peux lancer la compilation.','Focus was lost on close. I changed the menu to return focus to its trigger. I can now run the build.')]
    if(key==='builder')return [t('Construis le menu en cascade.','Build the cascading menu.'),t('Les portefeuilles et les dépôts se replient séparément. La ligne sélectionnée reste visible pendant la navigation.','Portfolios and repositories can be collapsed separately. The selected row stays visible while navigating.')]
    if(key==='archi')return [t('Comment organiser les conversations ?','How should we organize conversations?'),t('Je regroupe les sessions par dépôt. Les agents délégués apparaissent sous leur conducteur.','I group sessions by repository. Delegated agents appear under their conductor.')]
    return [t('Où en est la vérification ?','How is the check going?'),t('J’ai relu les dernières modifications dans ','I reviewed the latest changes in ')+session.repo+t('. Les fichiers sont prêts pour la prochaine vérification.','. The files are ready for the next check.')]
  })
  const asItem=(message,i)=>({kind:message.role==='user'?'message':'assistant-segment',key:i,message})
  const history=$derived(initial.map((content,i)=>asItem({role:i%2?'assistant':'user',content},i)))
  const events=$derived((chats[key]??[]).map(asItem))
  const approval=$derived(['reviewer','builder','archi','base','h2a','sent','apps'].includes(key))
  const question=$derived(key==='ds')
  const choices=$derived([
    {choiceId:'yes',effect:'allow',lifetime:'once',label:t('Autoriser une fois','Allow once'),variant:'primary'},
    {choiceId:'always',effect:'allow',lifetime:'session',scope:session.repo,subjects:[dialog],destination:t('Mémoire de la session','Session memory'),label:t('Toujours autoriser','Allow always')},
    {choiceId:'no',effect:'deny',lifetime:'once',label:t('Refuser','Deny')}
  ])
  function stream(id,content,steps=false){
    chats[id]??=[]
    const idx=chats[id].push({role:'assistant',content:'',steps})-1
    let cursor=0
    const timer=setInterval(()=>{
      if(working[id]!==timer){clearInterval(timer);return}
      cursor=Math.min(content.length,cursor+3)
      chats[id][idx].content=content.slice(0,cursor)
      if(cursor===content.length){clearInterval(timer);delete working[id]}
    },62)
    working[id]=timer
  }
  function send(){
    if(working[key]||!drafts[key]?.trim())return
    chats[key]??=[]
    chats[key].push({role:'user',content:drafts[key],modelId:model.model_id,reasoning:level})
    drafts[key]=''
    stream(key,t('J’ai vérifié le menu sur les deux formats. La sélection reste en place quand on replie puis rouvre le dépôt. Sur téléphone, le volet se ferme dès qu’une conversation est choisie.','I checked the menu in both layouts. The selection stays in place when the repository is collapsed and reopened. On a phone, the pane closes as soon as a conversation is selected.'),true)
  }
  function answer(id,value){
    if(done[id])return
    done[id]=value
    const result=value==='no'?t('Je laisse les fichiers en l’état. Aucune commande n’a été lancée.','I left the files as they were. No command was run.'):
      id==='ds'?t('J’ai pris en compte tes choix pour la présentation du volet.','I have taken your choices for the pane layout into account.'):
      t('Vérification terminée. La compilation est passée et le focus revient bien sur le bouton du menu.','Check complete. The build passed and focus returns to the menu button.')
    stream(id,result)
  }
</script>
{#snippet message(item)}
  {#if item.message.steps}
    <Collapsible size="sm" title={t('2 étapes','2 steps')}>
      <ol>
        <li>{t('Replier le dépôt, puis le rouvrir sur ordinateur.','Collapse and reopen the repository on desktop.')}</li>
        <li>{t('Choisir une conversation sur téléphone.','Select a conversation on the phone.')}</li>
      </ol>
    </Collapsible>
  {/if}
  {#if item.message.role==='user'}
    <ChatMessage role="user" content={item.message.content} data-model={item.message.modelId} data-reasoning={item.message.reasoning}>
      {#snippet actions()}
        {#key locale}
          <MessageActions compact role="user" {labels} isCopied={copied?.message===item.message}
            onCopy={()=>copy(item.message)} onEdit={()=>edit(item.message.content)}/>
        {/key}
      {/snippet}
    </ChatMessage>
  {:else}
    <ChatMessage role="assistant" content={item.message.content||'…'}/>
  {/if}
{/snippet}
{#snippet nothing()}{/snippet}
<div class="column">
  {#key key}
    <ChatThread label={t('Conversation','Conversation')}>
      <h1>
        <span title={session.role+' · '+session.label}><strong>{session.role}</strong> · {session.label}</span>
        <ToolMark id={session.toolId}/>
        <PaneSign state={session.own??session.activity} labels={words.signLabels}/>
      </h1>
      <ChatTimeline items={history} renderUserMessage={message} renderAssistantSegment={message} renderRuntimeSegment={nothing}/>
      {#if approval}
        <ChatPermissionRequest approvalId={key} toolCallId={'req-'+key} offerRevision="1" controlled
          title={session.toolId===2?t('Modifier ce fichier ?','Make this edit?'):t('Exécuter cette commande ?','Run this command?')}
          toolLabel={t('Dépôt','Repository')} toolName={session.repo} detail={dialog}
          session={session.label} device={t('Poste de travail','Workstation')}
          {choices} labels={locale==='fr'?PERMISSION_LABELS_FR:undefined}
          value={done[key]} outcome={done[key]?done[key]==='no'?'denied':'applied':undefined}
          onchoose={value=>answer(key,value)}/>
      {:else if question}
        <ChatQuestion questionId={key} offerRevision="1" {locale} title={t('Présentation du volet','Pane layout')}
          fields={[{fieldId:'show',type:'single-choice',prompt:t('Que montrer à l’ouverture ?','What should appear first?'),required:true,
            options:[{optionId:'chat',label:t('La dernière conversation','Last conversation')},{optionId:'menu',label:t('Les portefeuilles','Portfolios')}]},
            {fieldId:'note',type:'text',prompt:t('Commentaire','Note')}]}
          actions={[{actionId:'send',kind:'submit',label:t('Répondre','Answer'),variant:'primary'}]}
          outcome={done[key]?'applied':undefined} onanswer={intent=>answer(key,'answered')}/>
      {:else if key==='agent'}
        <ChatPermissionRequest toolLabel={t('Dépôt','Repository')} toolName={session.repo} labels={locale==='fr'?PERMISSION_LABELS_FR:undefined} fallbackReason={t('Réponds sur le poste.','Answer on the workstation.')}/>
      {/if}
      <ChatTimeline items={events} renderUserMessage={message} renderAssistantSegment={message} renderRuntimeSegment={nothing}/>
    </ChatThread>
  {/key}
  <div class="compose">
    <ChatComposer mode="ai" value={drafts[key]??''} ariaLabel={writing} surfaceRole="group" tabIndex={-1} maxHeight={152}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}}}
      bind:composerElement={composer} renderFloatingLayer={nothing}>
      {#snippet renderLeftControls()}
        {#key locale}
          <ModelSelector compact {models} {groups} {labels}
            widthCh={computeModelSelectorWidthCh(groups,models,model.provider_id,model.model_id)}
            value={formatModelSelectionKey(model.provider_id,model.model_id)}
            onChange={({modelId})=>preferences[key]={modelId,level}}/>
          <ReasoningSelector compact {labels} levels={model.levels} value={level}
            onChange={next=>preferences[key]={modelId:model.model_id,level:next}}/>
        {/key}
      {/snippet}
      {#snippet renderComposerSurface()}
        <Textarea bare rows={1} placeholder={writing} aria-label={writing} value={drafts[key]??''} oninput={e=>drafts[key]=e.currentTarget.value}/>
      {/snippet}
      {#snippet renderRightActions()}
        <ChatComposerActions labels={()=>t('Envoyer','Send')} showStopButton={!!working[key]}
          stopLabel={t('Interrompre la réponse','Stop response')} onStopAssistant={()=>{clearInterval(working[key]);delete working[key]}}
          primaryDisabled={!drafts[key]?.trim()||!!working[key]} onPrimaryAction={send}>
          {#snippet renderStopIcon()}<Square size={16} fill="currentColor"/>{/snippet}
          {#snippet renderSendIcon()}<Send size={16}/>{/snippet}
        </ChatComposerActions>
      {/snippet}
    </ChatComposer>
  </div>
</div>
<style>
  .column {
    --st-component-chatThread-maxHeight:none;
    --st-component-chatThread-minHeight:0;
    --st-component-chatThread-padding: .75rem;
    --st-component-chatThread-gap: .75rem;
    --st-component-chatMessage-maxWidth:85%;
    --st-component-chatMessage-padding:.5rem .75rem;
    --st-component-chatMessage-radius:.25rem;
    --st-component-chatPermission-radius:.25rem;
    --st-component-chatPermission-border:var(--st-semantic-border-subtle);
    --st-component-codeSnippet-radius:.25rem;
    --st-component-field-maxWidth:none;
    margin:0 auto; width:min(100%,840px); min-height:0; flex:auto; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) auto;
  }
  /* ChatPanelShell and StreamMessage use text-xs, with 11px for details. */
  .column :global(.st-chatThread__list) {flex:none;}
  .column :global(.st-chatMessage__body),.column :global(.st-chatMessage__bubble) {width:100%}
  .column :global(.st-chatMessage__bubble) {font-size:.75rem; line-height:1rem; overflow-wrap:anywhere;}
  .column :global(.st-chatMessage__content) {white-space:pre-wrap}
  .column :global(.st-chatMessage--user .st-chatMessage__bubble) {border:0}
  .column :global(.st-collapsible) {
    --st-component-collapsible-sm-fontSize:.6875rem;
    --st-component-collapsible-sm-paddingBlock:2px;
    --st-component-collapsible-sm-paddingInline:0;
    --st-component-accordion-text:var(--st-semantic-text-secondary);
    width:85%; font-size:.6875rem; margin-bottom:-.5rem;
  }
  ol {display:grid; gap:.5rem; margin:0; padding:.5rem .5rem .5rem 1.5rem; border:1px solid var(--st-semantic-border-subtle); border-radius:.25rem}
  .column :global(.st-chatPermission),.column :global(.st-chatQuestion) {
    --st-component-button-anatomy-density-sm-fontSize:.6875rem;
    --st-component-button-anatomy-density-sm-paddingBlock:.25rem;
    --st-component-button-anatomy-density-sm-paddingInline:.5rem;
    --st-component-button-anatomy-density-sm-paddingInlineEnd:.5rem;
    --st-component-button-anatomy-density-sm-controlHeight:1.5rem;
    --st-component-button-anatomy-typography-lineHeight:1rem;
    --st-component-button-anatomy-shape-radius:.25rem;
    font-size:.6875rem; line-height:1rem; padding:.5rem; gap:.5rem; border-radius:.25rem;
  }
  .column :global(.st-chatPermission__title),.column :global(.st-chatQuestion__title) {font-size:.75rem;font-weight:600}
  .column :global(.st-chatQuestion) {border-color:var(--st-semantic-border-subtle)}
  .column :global(.st-chatQuestion__row > .st-chatQuestion__meta[aria-hidden]) {color:var(--st-semantic-status-pending)}
  .column :global(.st-chatPermission__outcome[data-outcome=denied]) {color:var(--st-semantic-text-primary)}
  .column :global(.st-chatPermission__toolLabel),.column :global(.st-chatQuestion__meta) {font-size:.6875rem}
  .column :global(.st-chatPermission .st-codeSnippet) {font-size:.6875rem; line-height:1rem; padding:.25rem .5rem}
  .column :global(.st-chatQuestion__input) {font-size:.75rem}
  h1 {display:flex; align-items:center; gap:6px; font-size:.96875rem; font-weight:550; letter-spacing:-.3px; line-height:1.5rem; margin:0;}
  h1 span {overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
  h1 strong {font-weight:700;}
  .compose {margin:0 .75rem .75rem; font-size:.75rem; line-height:1.25rem;}
  .compose :global(.chat-composer-footer) {padding:.5rem; border:1px solid var(--st-semantic-border-strong);border-radius:.25rem; background:var(--st-semantic-surface-default);}
  .compose :global(.chat-composer-footer:focus-within) {border-color:var(--st-semantic-border-interactive); box-shadow:0 0 0 2px color-mix(in srgb,var(--st-semantic-action-primary) 13%,transparent);}
  .compose :global(.chat-composer-surface) {overflow:auto; padding-inline:.5rem;}
  .compose :global(textarea.st-textarea--bare) {min-height:1.25rem}
  .compose :global(.flex) {display:flex;align-items:center;gap:8px}
  .compose :global(.ml-auto) {margin-left:auto}
  .compose :global(button) {justify-content:center;width:32px;height:32px;border-radius:.25rem;border:0; color:var(--st-semantic-text-secondary); background:transparent;}
  .compose :global(.bg-primary) {color:var(--st-semantic-action-primaryText);background:var(--st-semantic-action-primary)}
  .compose :global(button:disabled) {opacity:.6}
  @supports (-webkit-touch-callout: none) {
    @media (pointer:coarse) {
      .column :global(textarea:focus),.column :global(.st-chatQuestion__input:focus) {font-size:1rem}
    }
  }
</style>
