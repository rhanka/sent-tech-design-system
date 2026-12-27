import {PNG} from 'pngjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../../../../ds-lane')
const dir=resolve(base,'maquette/captures')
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
const top=make(1460,547)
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
    copy(from(site+'-phone-'+mode),top,1117,row,343,64,0,0)
    copy(from(site+'-phone-'+mode),top,1396,row,64,64,326,0)
  }
}
save('comparaison-barres',top)
