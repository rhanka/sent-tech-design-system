// Rows use opaque keys so changing language never changes selection or drafts.
export const sessions = [
  ['cross','conductor','Transverse','Transverse',1,'success','Transverse'],
  ['sent','conductor','sentropic','sentropic',1,'success','sentropic'],
  ['apps','conductor','apps','apps',2,'neutral','sentropic-apps'],
  ['h2a','conductor','h2a','h2a',0,'success','h2a'],
  ['ds','conductor','ds','ds',0,'success','sent-tech-design-system','awaiting'],
  ['archi','archi','Conception du menu','Menu design',2,'done','sent-tech-design-system'],
  ['builder','builder','Construction du menu','Menu implementation',1,'success','sent-tech-design-system'],
  ['reviewer','reviewer','Relecture du menu au clavier','Keyboard review of the menu',3,'success','sent-tech-design-system','halted'],
  ['agent','agent','Vérification','Verification',4,'background','sent-tech-design-system'],
  ['graph','conductor','graphify','graphify',4,'loop','graphify'],
  ['base','conductor','sentbase','sentbase',3,'success','sentbase','blocking'],
  ['infra','conductor','SENT-tech infra','SENT-tech infra',0,'paused','SENT-tech infra'],
  ['infra-2','agent','Vérification','Verification',2,'warning','SENT-tech infra'],
  ['office','conductor','SENT-tech activités','SENT-tech activities',2,'paused','SENT-tech activités'],
  ['office-2','agent','Vérification','Verification',4,'warning','SENT-tech activités'],
  ['others','agent','Menu en cascade','Cascading menu',1,'paused','Autres'],
  ['others-2','agent','Vérification','Verification',3,'warning','Autres']
]

export const repos = [
 ['sentropic','sent'], ['sentropic-apps','apps'], ['h2a','h2a'],
 ['sent-tech-design-system','ds'], ['graphify','graph'], ['sentbase','base']
]
export const initialBranches=['p-team','r-ds','ds']

export function questionForSession(key,t) {
  if(key==='ds') return {
    title:t('Présentation du volet','Pane layout'),
    fields:[
      {fieldId:'show',type:'single-choice',prompt:t('Que montrer à l’ouverture ?','What should appear first?'),required:true,
        options:[
          {optionId:'chat',label:t('La dernière conversation','Last conversation'),recommended:true,
            description:t('Reprendre la lecture au même endroit.','Pick up where you left off.')},
          {optionId:'menu',label:t('Les portefeuilles','Portfolios')}
        ]},
      {fieldId:'shortcuts',type:'multiple-choice',required:true,
        prompt:t('Quels raccourcis garder dans la barre ?','Which shortcuts should stay in the bar?'),
        options:[
          {optionId:'portfolios',label:t('Portefeuilles et conversations','Portfolios and conversations')},
          {optionId:'decisions',label:t('Décisions et suivi','Decisions and tracking')}
        ]},
      {fieldId:'note',type:'text',prompt:t('Commentaire','Note')}
    ]
  }
  // Single question from Remote's tests/browser-gate/phone.browser.ts.
  if(key==='base') return {
    title:t('Vérification','Verification'),
    fields:[{fieldId:'database',type:'single-choice',required:true,
      prompt:t('Quelle base utiliser pour les tests ?','Which database should the tests use?'),
      options:[
        {optionId:'pg',label:'PostgreSQL',recommended:true,
          description:t('La base du site ajoute deux minutes aux tests.','The site database adds two minutes to the tests.')},
        {optionId:'sqlite',label:'SQLite',description:t('Rien à installer.','Nothing to install.')},
        {optionId:'none',label:t('Aucune','None')}
      ]}]
  }
}
export const states = (t)=>({
  halted:t('Attend ta réponse','Waiting for your answer'),
  blocking:t('Une partie du travail dépend de ta réponse','Part of the work needs your answer'),
  awaiting:t('Réponse demandée, le travail continue','Answer requested, work continues'),
  success:t('Au travail','Working'), neutral:t('Au repos','Idle'),
  done:t('Terminé','Finished'), loop:t('Reprise automatique','Automatic retry'),
  paused:t('En pause','Paused'),background:t('En arrière-plan','Background task'),
  warning:t('Arrêté sur le poste','Stopped on the workstation')
})
export const paneWords = (t,kind)=>({
  navigation:t('Volet des portefeuilles','Portfolio pane'), title:t('Portefeuilles','Portfolios'),
  newSession:t('Nouvelle','New'), search:t('Rechercher','Search'),
  more:t('Options des portefeuilles','Portfolio options'), close:t('Fermer le volet','Close pane'),
  resize:t('Redimensionner le suivi','Resize activity panel'),
  expand:t('Déplier','Expand'), collapse:t('Replier','Collapse'), inactive:t('Inactifs','Inactive'),
  locked:t('Verrouillé','Locked'), expandAll:t('Tout déplier','Expand all'),collapseAll:t('Tout replier','Collapse all'),
  decisions:t('Décisions','Decisions'),tracking:t('Suivi','Tracking'),activityTabs:t('Décisions et suivi','Decisions and tracking'),
  answer:t('Répondre','Answer'), noDecisions:t('Aucune décision à prendre.','No decisions to make.'),
  noTracking:t('Aucun élément à suivre.','Nothing to track.'),
  kindLabel:kind==='agent'?t('Agent sélectionné','Selected agent'):kind==='workspace'?t('Dépôt sélectionné','Selected repository'):t('Portefeuille sélectionné','Selected portfolio'),
  signLabels:states(t)
})

export function hierarchy({t,actors,marks,done,inactive,filter,extras,working}){
 const index={}
 const query=filter.trim().toLocaleLowerCase()
 const actor = (id,kids=[]) => {
   const [,role,fr,en,tool,activity,repo,severity]=actors[id]
   return {kind:'agent',key:id,label:t(fr,en),role,tool:marks[tool],toolId:tool,repo,pinned:id==='ds',
     own:done[id]?null:severity,activity:working[id]||done[id]?'success':activity,
     children:kids.map(id=>actor(id))}
 }
 const team = repos.map(([label,id])=>({kind:'workspace',label,key:'r-'+id,
   children:[actor(id,id==='ds'?['archi','builder','reviewer','agent']:[])]}))
 const roots=[
  {key:'p-cross',label:'Transverse',locked:true,children:[actor('cross')]},
  {key:'p-team',label:'Sentropic',children:team},
  {key:'p-infra',label:'SENT-tech infra',children:[actor('infra'),actor('infra-2')]},
  {key:'p-office',label:t('SENT-tech activités','SENT-tech activities'),children:[actor('office'),actor('office-2')]},
  {key:'p-misc',label:t('Autres','Others'),folder:true,children:[actor('others'),actor('others-2')]}
 ]
 for(const root of roots) root.kind='portfolio'
 for(const [key,target] of extras) (team.find(node=>node.key===target)??roots.find(node=>node.key===target)??roots.at(-1)).children.push(actor(key))
 function visit(node,ancestors,match=false){
   index[node.key]=node
   node.path=ancestors
   const found=match || (node.label+' '+(node.role??'')).toLocaleLowerCase().includes(query)
   node.children=node.children.filter(child=>visit(child,[...ancestors,node.key],found))
   node.childCount=node.children.length
   const signs=[node.own,...node.children.map(child=>child.decision)]
   node.decision=['halted','blocking','awaiting'].find(s=>signs.includes(s))??null
   return (inactive||node.activity!=='warning') && (found||node.childCount>0)
 }
 return {nodes:roots.filter(node=>visit(node,[])),index}
}
