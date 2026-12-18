import {createHash} from "node:crypto";
import {gzipSync} from "node:zlib";
import {compact} from "./compact.js";
import {esc} from "./html.js";
import {shellStyle} from "./shellStyle.js";
import type {shell} from "./shell.js";

// Only the M4 qualified palette. The compiled mapping fails graphics contrast.
const enhancedStyle = `
[hidden],.oe[data-bound=true] .plain{display:none!important}
button,.tools input{font:inherit;color:var(--blue);font-weight:600;border:1px solid var(--blue);border-radius:.4rem;
 background:var(--paper);min-height:2.5rem;padding:.35rem .7rem;max-width:100%;cursor:pointer;overflow-wrap:anywhere}
.tools input{color:inherit;width:16rem;cursor:text}
.tools input::placeholder{color:var(--grey);opacity:1}
.tools{background:var(--soft);margin-top:.6rem;border-radius:.5rem}
.hits{display:flex;flex-wrap:wrap;gap:.4rem;max-height:12rem;overflow:auto;scroll-padding:.5rem}
.hits.live{padding:.5rem}
button:hover,button.current{background:var(--soft);text-decoration:underline}
button.current{box-shadow:inset 4px 0 var(--blue)}
button:disabled{color:var(--grey);border-color:var(--grey);cursor:default}
.rail button,.incident button{padding:.25rem .5rem}
.zoom{white-space:nowrap;display:inline-block}
.zoom b{display:inline-block;min-width:3rem;text-align:center}
g[role=button]{cursor:pointer}
g[role=button]:is(:hover,:focus-visible) [data-entity-card-surface]{stroke:var(--blue);stroke-width:4}
.inspect.anchor{anchor-name:--trigger}
.tip{color:var(--st-semantic-text-primary);font:1rem/1.5 system-ui;overflow-wrap:anywhere}
.tip[popover]{position:fixed;position-anchor:--trigger;inset:auto;top:calc(anchor(bottom) + 4px);
 width:min(22rem,100vw - 16px);left:clamp(8px,anchor(left),100vw - min(22rem,100vw - 16px) - 8px);
 margin:0;padding:0;border:0;overflow:visible;background:transparent;max-height:none;
 filter:drop-shadow(0 4px 8px #0002)}
.tip.above{top:auto;bottom:calc(anchor(top) + 4px)}
.tip .hover{border-color:var(--blue)}
@media print{.tools,.zoom,.tip,button,[role=status]{display:none!important}.oe[data-bound=true] .plain{display:inline!important}}
`;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const measure=(s:string)=>({raw:Buffer.byteLength(s),gzip9:gzipSync(s,{level:9}).length,sha256:digest(s)});
function asset(body:string,ext:string) {
  return {name:"explorer."+digest(body)+"."+ext,integrity:"sha384-"+createHash("sha384").update(body).digest("base64"),body};
}
export function delivery(page:ReturnType<typeof shell>,mode:"preview"|"module") {
  const {part,revision,interaction}=page;
  const {locale,title,ledger,svg}=part;
  if (!svg || !interaction) throw Error("Interactive delivery requires a drawing. Use the static shell for diagnostics.");
  const external=mode==="module";
  const css=shellStyle+part.css+enhancedStyle;
  const data=JSON.stringify({version:"1.0",scope:part.scope,revision,records:interaction.rows})
    .replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
  const script=asset(compact,"mjs"), style=asset(css,"css");
  const policy="base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; "+
    "worker-src 'none'; script-src-attr 'none'; style-src-attr 'none'; "+(external ?
    "default-src 'none'; script-src 'self'; style-src 'self'" :
    "img-src 'none'; font-src 'none'; media-src 'none'; style-src 'sha256-"+createHash("sha256").update(css).digest("base64")+"'");
  const stylesheet=external ? `<link rel="stylesheet" href="./${style.name}" integrity="${style.integrity}" crossorigin="anonymous">` :
    `<style>${css}</style>`;
  const executable=external ? `<script type="module" src="./${script.name}" integrity="${script.integrity}" crossorigin="anonymous"></script>` :
    `<script>${compact}</script>`;
  const html=`<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`+
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${stylesheet}</head><body><main>`+
    interaction.body+`<script type="application/json">${data}</script></section></main>${executable}</body></html>`;
  const assets=external ? [script,style] : [];
  const outer=[ledger,svg,data,...(external ? [] : [css,compact])].reduce((s,v)=>s.replace(v,""),html);
  const manifest={source:page.manifest,mode,revision,policy,theme:"explorer-fallback@1",scriptAuthority:external ? "self + SRI" : "host",
    assets:assets.map(({name,integrity})=>({name,integrity})),
    parts:{html:measure(html),js:measure(compact),css:measure(css),ledger:measure(ledger),svg:measure(svg),data:measure(data),outer:measure(outer)}};
  return {html,assets,manifest,diagnostics:page.diagnostics as ReturnType<typeof shell>["diagnostics"]};
}
