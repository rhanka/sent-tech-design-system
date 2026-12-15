const zlib=require('node:zlib');
const pngjs=require('pngjs/lib/crc');
function chunk(type,data){
  const name=Buffer.from(type);const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length);name.copy(out,4);data.copy(out,8);out.writeUInt32BE(pngjs.crc32(out.subarray(4,-4))>>>0,out.length-4);return out;
}
function optimize(b){
  const w=b.readUInt32BE(16), h=b.readUInt32BE(20);
  if(b[24]!==8||b[25]!==3)return b;
  let plte;const dats=[];
  for(let off=8;off<b.length;){
    const n=b.readUInt32BE(off),t=b.toString('ascii',off+4,off+8),data=b.subarray(off+8,off+8+n);
    if(t==='PLTE')plte=data;if(t==='IDAT')dats.push(data);off+=n+12;
  }
  const raw=zlib.inflateSync(Buffer.concat(dats)), hist=new Uint32Array(256),span=w+1;
  for(let y=0;y<h;y++){
    const start=y*span,filter=raw[start];raw[start]=0;
    for(let i=start+1;i<start+span;i++){
      const a=i>start+1?raw[i-1]:0,c=i>start+1&&y?raw[i-span-1]:0,up=y?raw[i-span]:0;
      let add=0;if(filter===1)add=a;else if(filter===2)add=up;else if(filter===3)add=(a+up)>>1;else if(filter===4){const p=a+up-c,da=Math.abs(p-a),du=Math.abs(p-up),dc=Math.abs(p-c);add=da<=du&&da<=dc?a:du<=dc?up:c;}
      raw[i]=(raw[i]+add)&255;hist[raw[i]]++;
    }
  }
  const order=Array.from(hist.keys()).filter(k=>hist[k]).sort((a,b)=>hist[b]-hist[a]);
  const map=new Uint8Array(256),pal=Buffer.alloc(order.length*3);order.forEach((k,j)=>{map[k]=j;plte.copy(pal,3*j,3*k,3*k+3)});
  for(let y=0;y<h;y++)for(let i=y*span+1;i<(y+1)*span;i++)raw[i]=map[raw[i]];
  const out=Buffer.concat([b.subarray(0,8),chunk('IHDR',b.subarray(16,29)),chunk('PLTE',pal),chunk('IDAT',zlib.deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
  return out.length<b.length?out:b;
}
module.exports={optimize,chunk};
