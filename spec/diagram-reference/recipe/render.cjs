const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {withBrowser,root,scratch}=require('./browser.cjs');
const {optimize,chunk}=require('./png.cjs');
const {caseData,base}=require('./cases.cjs');
const {sourceCards,stagePlate}=require('./segments.cjs');
const {layers,archimate,pairedBpmn,arrowPlate,palettePlate}=require('./plates.cjs');
const atelier=require('./atelier.cjs');
const old=require('../dossier.r2.json');
const atlas=require('./atlas.json');
const figures=path.join(root,'static/figures');
const metrics={};
function compact(bytes,transparent=true){
  const src=path.join(scratch,'raster-input.png'), dst=path.join(scratch,'raster-index.png');
  fs.writeFileSync(src,bytes);
  execFileSync('ffmpeg',['-loglevel','error','-y','-i',src,'-filter_complex_threads','1','-filter_complex','split[a][b];[a]palettegen=max_colors=60:reserve_transparent=0[p];[b][p]paletteuse=dither=none','-frames:v','1','-compression_level','9','-threads','1',dst]);
  const buf=optimize(fs.readFileSync(dst));
  if(!transparent)return buf;
  let offset=8;
  while(offset<buf.length){
    const n=buf.readUInt32BE(offset),end=offset+n+12;
    if(buf.toString('ascii',offset+4,offset+8)==='PLTE'){
      const alpha=Buffer.alloc(n/3,255);
      for(let i=0;i<alpha.length;i++){
        const p=offset+8+i*3;
        if(Math.min(...buf.subarray(p,p+3))>=252)alpha[i]=0;
      }
      if(!alpha.includes(0))throw Error('Papier introuvable');
      return Buffer.concat([buf.subarray(0,end),chunk('tRNS',alpha),buf.subarray(end)]);
    }
    offset=end;
  }
  throw Error('Palette absente');
}
async function render(){
  fs.mkdirSync(figures,{recursive:true});
  await withBrowser(async browser=>{
    const page=await browser.newPage({viewport:{width:820,height:900},deviceScaleFactor:1,colorScheme:'light',reducedMotion:'reduce'});
    await page.route(/^https?:/,r=>r.abort());
    async function plate(name,svg,{transparent=true}={}){
      await page.setContent('<style>body{margin:0;background:white}svg{display:block}</style>'+svg);
      const m=await page.locator('body>svg').evaluate(el=>{
        const w=el.getBoundingClientRect(), runs=[...el.querySelectorAll('text')].map(t=>{
          const r=t.getBoundingClientRect(),s=t.getScreenCTM();
          return {label:t.textContent,min:parseFloat(getComputedStyle(t).fontSize)*Math.hypot(s.a,s.b),clipped:r.left<w.left||r.right>w.right||r.top<w.top||r.bottom>w.bottom};
        });
        return {width:w.width,height:w.height,min:Math.min(...runs.map(r=>r.min)),labels:runs.map(r=>r.label),clipped:runs.filter(r=>r.clipped).map(r=>r.label)};
      });
      if(m.min<10.999||m.clipped.length)throw Error(name+' '+JSON.stringify(m));
      metrics[name]=m;
      const image=await page.locator('body>svg').screenshot();
      fs.writeFileSync(path.join(figures,name+'.png'),compact(image,transparent));
    }
    const keep=['class','lifecycle','sequence','dataflow','tree','timeline','trace-waterfall','bpmn-anonyme','bpmn-carte','bpmn-onglets'];
    for(const name of keep){
      const s=old.sources.find(s=>s.id==='source-'+name);
      fs.writeFileSync(path.join(figures,name+'.png'),compact(Buffer.from(s.data,'base64')));
    }
    fs.copyFileSync(path.resolve(root,'../dossier-diagrams-std/screenshots/boites-etapes.png'),path.join(figures,'temoin-matin.png'));
    for(const name of ['workflow','architecture-r7','appels-atelier','erd','bpmn-standard'])await plate(name,atelier[name]);
    await plate('traits-communs',arrowPlate());
    await plate('palette-archimate',palettePlate());
    for(const [name,side] of [['bpmn-regard',true],['bpmn-archimate',false]])await plate(name,pairedBpmn(side));
    for(const layer of Object.keys(layers)){
      await plate('archimate-'+layer,archimate(layer,false));
      await plate('archimate-'+layer+'-sombre',archimate(layer,true),{transparent:false});
    }
    for(let i=0;i<4;i++){
      const c=caseData(i);
      c.legend=atlas[i].archify.legend;
      const svg=fs.readFileSync(path.join(base,'svg',c.id+'-light.svg'),'utf8');
      const cards=await sourceCards(page,svg,c);
      for(const [s] of c.stages.entries())for(const v of ['archify','cible']){
        const name=c.id+'-'+v+(s?'-'+(s+1):'');
        await plate(name,stagePlate(c,s,v,cards));
      }
    }
  });
  fs.writeFileSync(path.join(root,'revision/typography.json'),JSON.stringify(metrics,null,2)+'\n');
}
render().catch(e=>{console.error(e);process.exitCode=1});
