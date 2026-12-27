import {PNG} from 'pngjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../../../../ds-lane')
const dir=resolve(base,'maquette/captures-2',process.argv.includes('cards')?'cartes':'.')
const approved=name=>read(resolve(base,'maquette/captures-2/approved',name))
const read=file=>PNG.sync.read(readFileSync(file+'.png'))
const from=name=>read(resolve(dir,name))
const save=(name,png)=>writeFileSync(resolve(dir,name+'.png'),PNG.sync.write(png))
const reference=name=>read(resolve(base,'header-design/owner-REFERENCE-'+name))
const make=(width,height)=>{const canvas=new PNG({width,height}); canvas.data.fill(225); for(let i=3;i<canvas.data.length;i+=4)canvas.data[i]=255;return canvas}
function copy(src,canvas,x,y,w,h,left=0,top=0,scale=1){
  const range=Math.ceil(scale)
  for(let row=0; row<h;row++) for(let col=0;col<w;col++){
    let weights=0,channels=[0,0,0]
    const xx=left+col*scale,yy=top+row*scale
    for(let j=0;j<=range;j++)for(let i=0;i<=range;i++){
      let sx=Math.floor(xx)+i,sy=Math.floor(yy)+j
      let delta=Math.max(0,Math.min(xx+scale,sx+1)-Math.max(xx,sx))*Math.max(0,Math.min(yy+scale,sy+1)-Math.max(yy,sy))
      if(sx<0||sy<0||sx>=src.width||sy>=src.height)continue
      weights+=delta
      for(let k=0;k<3;k++)channels[k]+=delta*src.data[(src.width*sy+sx)*4+k]
    }
    if(weights>0)for(let k=0;k<3;k++)canvas.data[((row+y)*canvas.width+col+x)*4+k]=Math.round(channels[k]/weights)
  }
}
const ref=reference('menu'), header=reference('header')
const menu=make(1104,908)
for(const [mode,y] of [['light',0],['dark',460]]){
  copy(ref,menu,0,y,334,440,34,5,1.73)
  copy(from('menu-phone-'+mode),menu,348,y,390,440,0,64)
  copy(from('menu-desktop-'+mode),menu,752,y,320,440,0,80)
}
save('comparaison-menu',menu)
const top=make(1510,547)
copy(header,top,0,0,144,68,0,0,5/3)
copy(header,top,148,0,497,68,574,0,5/3)
copy(header,top,663,0,444,68,1759,0,5/3)
for(const [index,mode] of ['light','dark'].entries()){
  const y=76+index*232
  for (const [i,site] of ['remote','pages'].entries()){
    const png=from(site+'-desktop-'+mode)
    const row=y+i*113
    copy(png,top,0,row,160,80,10,0)
    copy(png,top,164,row,471,80,491,0)
    copy(png,top,640,row,467,80,961,0)
    copy(from(site+'-phone-'+mode),top,1117,row,390,64)
  }
}
save('comparaison-barres',top)
const phone=make(1116,318)
copy(read(resolve(base,'maquette/owner-phone-bar')),phone,0,0,390,109,17,14,1.833)
copy(from('remote-phone-light'),phone,404,0,390,109)
copy(from('pages-phone-light'),phone,404,118,390,64)
copy(from('remote-phone360-dark'),phone,0,118,360,109)
copy(from('pages-phone360-dark'),phone,0,240,360,64)
copy(read(resolve(base,'maquette/owner-REFERENCE-sections-repliables')),phone,808,0,308,119,0,0,1.65)
copy(from('folded-desktop-light'),phone,808,135,308,120,0,80)
save('comparaison-mobile',phone)

// The reference chat is scaled by the 16px message text and 42.7px send button.
const chatRef=read(resolve(base,'maquette/owner-REFERENCE-chat'))
const chat=make(1412,502)
const ratio=4/3
copy(chatRef,chat,0,0,686,96,0,74,ratio)
copy(chatRef,chat,686,0,200,96,chatRef.width-200*ratio,74,ratio)
copy(chatRef,chat,0,102,686,68,0,chatRef.height-68*ratio,ratio)
copy(chatRef,chat,686,102,200,68,chatRef.width-200*ratio,chatRef.height-68*ratio,ratio)
for(const [i,mode] of ['light','dark'].entries()){
  const y=182+i*164
  const screen=from('remote-desktop-'+mode)
  copy(screen,chat,0,y,840,72,460,123)
  copy(screen,chat,0,y+72,840,80,460,813)
  const mobile=from('remote-phone360-'+mode)
  copy(mobile,chat,915,y,360,79,0,109)
  copy(mobile,chat,915,y+79,360,80,0,713)
}
save('comparaison-chat',chat)

// Compare the unchanged pixels against the actual approved HTML rendered by the same browser.
const differences=[]
function check(tag,a,b,x,y,w,h,skip=()=>false){
  let changed=0,maxDelta=0,aboveTwo=0
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
    if(skip(i,j))continue
    const offset=4*(j*a.width+i)
    if(a.data.readUInt32LE(offset)!==b.data.readUInt32LE(offset)){
      changed++
      let delta=0
      for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(a.data[offset+c]-b.data[offset+c]))
      maxDelta=Math.max(maxDelta,delta)
      if(delta>2)aboveTwo++
    }
  }
  differences.push({tag,changed,maxDelta,aboveTwo})
}
for(const device of ['desktop','phone','phone360'])for(const mode of ['light','dark']){
  const tag=device+'-'+mode,desktop=device==='desktop'
  const pages=from('pages-'+tag),prev=approved('pages-'+tag)
  const head=desktop?80:64
  check(tag+' Pages',pages,prev,0,0,pages.width,pages.height,(x,y)=>!desktop&&y<head&&x>pages.width-120)
  const menu=from('menu-'+tag),old=approved('menu-'+tag)
  const w=desktop?320:menu.width-26,treeTop=head+87
  const split=Math.round(head+(menu.height-head)*.7)-14
  check(tag+' bar',menu,old,0,0,desktop?menu.width:150,head)
  check(tag+' tools',menu,old,0,head,w,47)
  check(tag+' tree',menu,old,0,treeTop,w,split-treeTop,
    (x,y)=>x>=w-49&&x<w-31&&[7,9,10].some(row=>Math.abs(y-treeTop-row*30-15)<=8))
  if(process.argv.includes('cards')){
    const current=from('remote-'+tag)
    const earlier=read(resolve(dir,'../remote-'+tag))
    check(tag+' Remote outside changed actions',current,earlier,0,0,current.width,current.height,
      (x,y)=>desktop&&y>=348&&y<374&&x>=481&&x<1279)
    const review=from('permissions-review-'+tag)
    const oldReview=read(resolve(dir,'../permissions-review-'+tag))
    check(tag+' file review composer',review,oldReview,0,review.height-94,review.width,94)
  }
}
writeFileSync(resolve(dir,'pixels.json'),JSON.stringify(differences,null,2)+'\n')
console.log('Differences',differences.filter(row=>row.changed))
if(differences.some(row=>row.aboveTwo))process.exitCode=1
if(process.argv.includes('cards')){
  const cards=make(1598,408)
  const owner=read(resolve(base,'maquette/owner-permission-card'))
  copy(owner,cards,0,0,842,133,0,0,11/6)
  for(const [i,mode] of ['light','dark'].entries()){
    const y=140+i*134
    for(const [device,x] of [['desktop',18],['phone360',866],['phone',1216]]){
      const card=from('permission-file-'+device+'-'+mode)
      copy(card,cards,x,y,card.width,card.height)
    }
  }
  save('comparaison-cartes',cards)
  for(const mode of ['light','dark']){
    // Keep one image pixel per CSS pixel across all three product widths.
    const questions=make(1574,724)
    for(const [device,x,w] of [['desktop',10,816],['phone360',844,336],['phone',1198,366]]){
      const left=device==='desktop'?472:12
      for(const [state,y,h] of [['question',8,288],['question-answered',308,40],['question-details',360,152],['single',516,204]]){
        const top=state==='single'&&device==='desktop'?246:262
        copy(from(state+'-'+device+'-'+mode),questions,x,y,w,h,left,top-2)
      }
    }
    save('comparaison-questions-'+mode,questions)
  }
}
