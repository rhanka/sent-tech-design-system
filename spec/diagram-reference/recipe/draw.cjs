const {role}=require('./cases.cjs');
const ink='#193341',secondary='#476073',rule='#cbd8db',line='#54777c';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const text=(x,y,s,size=15,options={})=>'<text x="'+x+'" y="'+y+'" fill="'+(options.color??ink)+'" font-weight="'+(options.weight??400)+'" font-size="'+size+'" text-anchor="'+(options.anchor??'start')+'" letter-spacing="'+(options.space??0)+'">'+esc(s)+'</text>';
const rect=(x,y,w,h,fill,stroke='none',rx=0,extra='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'" stroke="'+stroke+'" '+extra+'/>';
const path=(d,stroke=line,width=1.5,extra='')=>'<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" '+extra+'/>';
const widthOf=(s,px=13)=>Array.from(s).reduce((w,c)=>w+(c===' '?.29:/[ijlI’'.,:·]/u.test(c)?.26:/[MWŒœ]/u.test(c)?.88:/[A-ZÉÈ0-9]/u.test(c)?.65:.54)*px,0);
const pill=(x,y,s,color=line,size=13)=>{const w=Math.ceil(widthOf(s,size))+18;return rect(x-w/2,y-11,w,22,'#fff','#b9cacc',11)+text(x,y+4.5,s,size,{anchor:'middle',color});};
const wrapper=(w,h,body)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>'+body+'</svg>';
function route(points,color=line,variant='') {
  const d='M'+points.map(p=>p.join(' ')).join(' L');
  const last=points.at(-1),prev=points.at(-2);
  const angle=Math.atan2(last[1]-prev[1],last[0]-prev[0])*180/Math.PI;
  return path(d,color,1.65,variant==='dashed'?'stroke-dasharray="5 4"':'')+
    '<path d="M-7 -3.2 L0 0 L-7 3.2" transform="translate('+last.join(' ')+') rotate('+angle+')" stroke="'+color+'" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>';
}
function glyph(kind,x,y,color,scale=1) {
  const g={
    backend:'<rect x="3" y="4" width="16" height="14" rx="2"/><path d="m9 8-3 3 3 3m4-6 3 3-3 3"/>',
    frontend:'<rect x="2" y="3" width="18" height="15" rx="2"/><path d="M2 8h18m-14 4h4"/>',
    database:'<ellipse cx="11" cy="5.5" rx="8" ry="3.5"/><path d="M3 5.5v11c0 4.8 16 4.8 16 0v-11M3 11c0 4.8 16 4.8 16 0"/>',
    cloud:'<path d="M5 16a4 4 0 0 1-1-7.8A6 6 0 0 1 15.5 7a4.5 4.5 0 0 1 1 9z"/>',
    messagebus:'<path d="M5 2h11l3 3v15H5zM8 8h8m-8 4h8m-8 4h5"/>',
    security:'<path d="m11 2 8 3v6c0 4.4-4.2 7.1-8 9-3.8-1.9-8-4.6-8-9V5z"/><path d="m7 11 3 3 5-6"/>'
  };
  return '<g transform="translate('+x+' '+y+') scale('+scale+')" fill="none" stroke="'+color+'" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+(g[kind]??g.backend)+'</g>';
}
const layouts=[
  {w:1248,h:1085,bands:[[72,209],[313,128],[493,128],[673,129],[857,135]],
   centers:[[325,132],[325,226],[679,180],[1037,180],[325,382],[679,382],[1037,382],[325,563],[679,563],[1037,563],[510,745],[1037,745],[510,929],[822,929]],
   routes:[
     [[[435,132],[530,132],[530,167],[569,167]],[486,132]],
     [[[435,226],[530,226],[530,193],[569,193]],[486,226]],
     [[[789,180],[927,180]],[856,180]],
     [[[1037,216],[1037,295],[325,295],[325,346]],[325,323]],
     [[[1037,216],[1037,295],[679,295],[679,346]],[679,323]],
     [[[1037,216],[1037,346]],[1037,323]],
     [[[325,418],[325,527]],[325,451]],
     [[[679,418],[679,473],[325,473],[325,527]],[679,451]],
     [[[1037,418],[1037,473],[325,473],[325,527]],[1037,451]],
     [[[435,563],[569,563]],[504,563]],[[[789,563],[927,563]],[855,563]],
     [[[1037,599],[1037,649],[510,649],[510,709]],[663,649]],
     [[[1037,599],[1037,709]],[1037,652]],
     [[[510,781],[510,893]],[510,834]],[[[510,965],[510,981],[822,981],[822,965]],[666,981]],
     [[[540,781],[540,809],[822,809],[822,893]],[688,809]],
     [[[1037,781],[1037,929],[932,929]],[1037,843]]
   ]},
  {w:1248,h:1050,bands:[[72,135],[254,140],[444,136],[633,136],[827,120]],
   centers:[[419,145],[939,145],[325,329],[679,329],[1037,329],[576,518],[1037,518],[841,709],[478,709],[478,892]],
   routes:[
     [[[419,181],[419,222],[660,222],[660,293]],[516,222]],
     [[[939,181],[939,238],[700,238],[700,293]],[834,238]],
     [[[789,329],[927,329]],[860,329]],[[[569,329],[435,329]],[500,329]],
     [[[1037,365],[1037,482]],[1037,421]],[[[686,518],[927,518]],[805,518]],
     [[[1037,554],[1037,608],[841,608],[841,673]],[929,608]],
     [[[1147,329],[1200,329],[1200,709],[951,709]],[1110,709]],
     [[[731,709],[588,709]],[660,709]],[[[478,745],[478,856]],[478,798]],
     [[[325,365],[325,892],[368,892]],[325,807]]
   ]},
  {w:1248,h:888,bands:[[72,141],[267,145],[496,141],[678,145]],centers:[
     [210,343],[473,343],[758,343],[1053,343],[473,147],[790,147],[211,571],[473,571],[758,571],[758,745],[1053,745]
   ],routes:[
     [[[262,385],[262,465],[454,465],[454,529]],[321,465]],
     [[[227,385],[227,529]],[227,441]],
     [[[473,385],[473,529]],[473,441]],
     [[[473,301],[473,189]],[473,235]],
     [[[580,147],[683,147]],[631,147]],
     [[[509,385],[509,435],[726,435],[726,529]],[558,435]],
     [[[726,385],[726,416],[612,416],[612,497],[493,497],[493,529]],[585,497]],
     [[[758,385],[758,529]],[758,469]],
     [[[1024,385],[1024,473],[790,473],[790,529]],[896,473]],
     [[[1082,385],[1082,703]],[1082,545]],
     [[[758,787],[758,803],[1053,803],[1053,787]],[905,803]],
     [[[758,703],[758,613]],[758,659]]
   ]},
  {w:1000,h:594,centers:[[160,181],[160,335],[501,335],[501,481],[839,335],[839,181]],
   routes:[
     [[[160,223],[160,293]],[160,257]],
     [[[266,335],[395,335]],[330,335]],
     [[[501,439],[501,377]],[501,408]],
     [[[733,335],[607,335]],[668,335]],
     [[[839,293],[839,223]],[839,257]],
     [[[733,181],[266,181]],[502,181]]
   ]}
];
function stepCard(n,x,y,step) {
  const [c,bg]=role[n.type];const l=x-110,t=y-36;
  return rect(l,t,220,72,'#fff','#cbd9da',9)+rect(l+10,t+10,27,22,bg,'none',7)+
    text(l+23.5,t+25,step,12,{anchor:'middle',weight:700,color:c})+text(l+44,t+26,n.label,16,{weight:650})+
    text(l+12,t+47,n.sub,13,{color:secondary})+text(l+12,t+63,n.tag,12,{weight:600,color:c});
}
function component(n,x,y,w=214) {
  const [c,bg]=role[n.type],left=x-w/2,top=y-42;
  return rect(left,top,w,84,'#fff','#b7c9d0',4)+rect(left,top+1,4,82,c)+
    rect(left+13,top+11,26,26,bg,'none',4)+glyph(n.type,left+16,top+14,c,.91)+
    text(left+48,top+21,n.kindLabel??({backend:'OUTIL',cloud:'ROUTEUR',database:'STOCKAGE',messagebus:'JOURNAL',security:'SÉCURITÉ',frontend:'PORTAIL'})[n.type],11.8,{color:c,weight:700,space:.4})+
    text(left+48,top+45,n.label,16,{weight:700})+text(left+14,top+62,n.sub,13.3,{color:secondary})+text(left+14,top+78,n.tag,12,{color:c,weight:600});
}
function dataCard(n,x,y){
  const [c,bg]=role[n.type],l=x-106,t=y-42,r=x+106,b=y+42;
  let shape;
  if(n.type==='database')shape='<path d="M'+l+' '+(t+10)+' C'+l+' '+(t-3)+' '+r+' '+(t-3)+' '+r+' '+(t+10)+' V'+(b-10)+' C'+r+' '+(b+3)+' '+l+' '+(b+3)+' '+l+' '+(b-10)+' Z" fill="'+bg+'" stroke="'+c+'"/>'+path('M'+l+' '+(t+10)+' C'+l+' '+(t+22)+' '+r+' '+(t+22)+' '+r+' '+(t+10),c,1);
  else if(n.type==='security')shape='<path d="M'+(l+10)+' '+t+'H'+(r-10)+'L'+r+' '+(t+10)+'V'+(b-10)+'L'+(r-10)+' '+b+'H'+(l+10)+'L'+l+' '+(b-10)+'V'+(t+10)+'Z" fill="'+bg+'" stroke="'+c+'"/>';
  else shape='<path d="M'+l+' '+t+'H'+(r-16)+'L'+r+' '+(t+16)+'V'+b+'H'+l+'Z" fill="'+bg+'" stroke="'+c+'"/>'+path('M'+(r-16)+' '+t+'v16h16',c,1);
  const shift=n.type==='database'?10:0;
  return shape+text(l+13,t+19+shift,n.tag,12,{color:c,weight:650})+text(l+13,t+42+shift,n.label,17,{weight:700})+text(l+13,t+63+shift,n.sub,13.2,{color:secondary});
}
function legend(d,w,y) {
  let x=22;let body=text(x,y,'Légende',14,{weight:700});x=102;
  for(const [k,s] of d.roles){const [c,bg]=role[k]??role.external;const swatch=d.i===3&&k!=='database'?route([[x,y-5],[x+17,y-5]],k==='security'?'#946639':k==='emphasis'?'#36756b':line):rect(x,y-12,13,13,bg,c,3);body+=swatch+text(x+22,y,s,13,{color:secondary});x+=widthOf(s,13)+48;}
  return path('M22 '+(y-28)+'H'+(w-22),rule,1)+body;
}
function renderCase(d){
  const layout=layouts[d.i],{w,h,centers,routes}=layout;
  let base= text(23,30,d.family.toLocaleUpperCase('fr')+'   /   MAQUETTE CIBLE',13,{color:'#276859',weight:700,space:1.2})+
    text(23,56,d.title,23,{weight:680});
  if(d.i<2)layout.bands.forEach(([y,hh],s)=>{
    const label=d.stages[s].split(' · ')[1];
    base+=rect(18,y,w-36,hh,s%2?'#f3f7f7':'#f7f9f8','#dbe5e3',9)+text(36,y+28,'ÉTAPE '+String(s+1).padStart(2,'0'),12,{weight:700,color:'#426963',space:.9})+text(36,y+52,label,16,{weight:650});
  });
  if(d.i===2)layout.bands.forEach(([y,hh],s)=>{
    const stage=[1,0,2,3][s];base+=rect(18,y,w-36,hh,['#f6f4fa','#f1f7f4','#eff6f8','#faf6ee'][s],'#cbd9d9',7)+text(33,y+21,d.stages[stage],14,{color:secondary,weight:650});
  });
  if(d.i===3)d.stages.forEach((s,j)=>{
    const x=[18,359,697][j];base+=rect(x,75,284,455,j===1?'#eff7f7':'#f7f8f7','#d3dfdf',8)+text(x+14,104,s,16,{weight:650});
  });
  let strokes='',labels='';
  d.links.forEach((edge,j)=>{
    const [points,p]=routes[j];const c=edge.variant==='security'?'#946639':edge.variant==='emphasis'?'#36756b':line;
    strokes+=route(points,c,edge.variant);
    labels+=pill(...p,edge.label,c,12.7);
  });
  if(d.i===2)strokes+=path('M612 430v10','#fff',5)+path('M612 430v10',line,1.65);
  let nodes='';d.nodes.forEach((n,j)=>{const [x,y]=centers[j];nodes+=d.i<2?stepCard(n,x,y,String(n.stage+1).padStart(2,'0')):d.i===2?component(n,x,y):dataCard(n,x,y);});
  return {svg:wrapper(w,h,base+strokes+nodes+labels+legend(d,w,h-23)),w,h,centers};
}
module.exports={stepCard,dataCard,renderCase,wrapper,text,rect,path,pill,route,component,glyph,widthOf,ink,secondary,line,rule,esc};
