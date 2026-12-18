export function contrast() {
  // Convert even OKLCH and alpha to sRGB with the browser's color pipeline.
  const ctx = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
  const rgb = color=>{
    ctx.clearRect(0,0,1,1);
    ctx.fillStyle=color;
    ctx.fillRect(0,0,1,1);
    return [...ctx.getImageData(0,0,1,1).data].map(v=>v/255);
  };
  const lum = c=>c.slice(0,3).reduce((y,v,i)=>y+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),.05);
  const surfaces = [...new Set(["body",".rail","[data-entity-card-surface]"].map(sel=>{
    const s=getComputedStyle(document.querySelector(sel));
    return sel.startsWith("[") ? s.fill : s.backgroundColor;
  }))];
  const colors = {text:new Set(),graphics:new Set()};
  for (const el of document.querySelectorAll(".oe,.oe *")) {
    const s = getComputedStyle(el);
    if (el.matches("text")) colors.text.add(s.fill);
    else if (el.matches("path,rect")) {
      if (s.stroke!=="none") colors.graphics.add(s.stroke);
      if (el.matches("path,rect[width='8']") && s.fill!=="none") colors.graphics.add(s.fill);
    } else if (!el.closest("svg")) colors.text.add(s.color);
    if (s.outlineStyle!=="none") colors.graphics.add(s.outlineColor);
    if (el.matches(".swatch,.rail,.port")) colors.graphics.add(s.borderTopColor);
  }
  const min = {text:100,graphics:100};
  for (const [key,values] of Object.entries(colors)) for (const value of values) for (const surface of surfaces) {
    const fg=rgb(value), bg=rgb(surface);
    const a=lum(fg.map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]))),b=lum(bg);
    min[key]=Math.min(min[key],Math.max(a,b)/Math.min(a,b));
  }
  return {min,surfaces,text:[...colors.text],graphics:[...colors.graphics]};
}
