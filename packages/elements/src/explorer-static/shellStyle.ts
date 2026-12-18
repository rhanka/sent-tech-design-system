import { ZOOM_STEP_RATIO } from "@sentropic/diagram-canvas/diagramSceneModel";
import type { PreparedLineageFigure } from "@sentropic/diagram-canvas/diagram-render";

export function instanceStyle(scope:string,count:number,figure:PreparedLineageFigure|undefined,
  alternate:PreparedLineageFigure|undefined,control:boolean) {
  if (!figure) return "";
  const s = "#"+scope;
  const magnify = (plan:PreparedLineageFigure,selector:string) =>
    `${s}-plus:checked~.port ${selector}svg{inline-size:${plan.width*ZOOM_STEP_RATIO}px;block-size:${plan.height*ZOOM_STEP_RATIO}px}`;
  return `${s}{--height:${figure.height+2}px}`+magnify(figure,"")+
    (alternate ? `${s}-extra:not(:checked)~* .extra,${s}-extra:checked~* .base{display:none}
${s}-extra:checked~fieldset{--height:${alternate.height+2}px}`+magnify(alternate,".extra ") : "")+
    (control ? Array.from({length:count},(_,i)=>`
${s}-pick-${i}:checked~.index .levels>:not(.level-${i}){display:none}
${s}-pick-${i}:checked~.workspace .lane-${i} rect{stroke:var(--blue);stroke-width:3}`).join("") : "");
}

export const shellStyle = `
:root{color-scheme:light;scroll-padding:1rem;
 --st-semantic-surface-default:#fff;--st-semantic-surface-raised:#fff;--st-semantic-surface-subtle:#f8fafc;
 --st-semantic-text-primary:#172033;--st-semantic-text-secondary:#475569;
 --st-semantic-border-interactive:#2563eb;--st-semantic-feedback-error:#c22121;
 --st-semantic-border-subtle:#64748b;--st-semantic-action-primary:#2563eb;--coverage-unknown:#854d0e}
@media screen and (prefers-color-scheme:dark){
 :root{color-scheme:dark;--st-semantic-surface-default:#101827;--st-semantic-surface-raised:#101827;
 --st-semantic-surface-subtle:#1c293c;--st-semantic-text-primary:#f8fafc;
 --st-semantic-text-secondary:#bccbde;--st-semantic-border-interactive:#88bcff;
 --st-semantic-feedback-error:#ff9494;--st-semantic-border-subtle:#93a4bd;
 --st-semantic-action-primary:#88bcff;--coverage-unknown:#fcd34d}}
*{box-sizing:border-box;min-inline-size:0}
body{margin:0;background:var(--st-semantic-surface-default)}
.oe{--paper:var(--st-semantic-surface-default);--soft:var(--st-semantic-surface-subtle);
 --blue:var(--st-semantic-border-interactive);--grey:var(--st-semantic-text-secondary);
 --line:var(--st-semantic-border-interactive);--error:var(--st-semantic-feedback-error);
 --st-appShell-navigation-width:var(--st-component-appShell-navigationWidth,20rem);
 --st-appShell-context-width:var(--st-component-appShell-contextWidth,22rem);
 --gap:var(--st-spacing-3,.75rem);
 color:var(--st-semantic-text-primary);background:var(--st-component-appShell-background,var(--paper));
 padding:clamp(.75rem,2vw,2rem);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
h1,h2,h3,p,dl,ol{margin:.4rem 0}
h1{font-size:clamp(1.65rem,3vw,2.25rem);line-height:1.2;letter-spacing:-.035em}
h2{font-size:1.35rem}h3{font-size:1.1rem}
header{display:flex;align-items:center;gap:var(--gap);flex-wrap:wrap;padding-bottom:.6rem;border-bottom:1px solid var(--line)}
header nav{margin-inline-start:auto}
header nav a,fieldset>nav a{border-radius:var(--st-radius-md,.375rem);text-decoration:none}
header nav a:hover,fieldset>nav a:hover,summary:hover{background:var(--soft);text-decoration:underline}
fieldset>nav a{background:var(--soft);padding-inline:var(--gap)}
.oe>h2{margin-top:.9rem}
.oe>fieldset>legend{float:left;line-height:2.5rem;margin-inline-end:1rem}
.oe>fieldset>h2{clear:both}
@media (max-width:48rem){.oe>fieldset>legend{float:none;line-height:1.6}}
[role=status],.legend,footer{color:var(--grey);font-size:.9rem}
.warnings{width:100%;border-inline-start:3px solid var(--error)}
fieldset{border:0;margin:0;padding:0}
legend{font-weight:650;padding:0;line-height:1.6}
input{height:1.5rem;width:1.5rem;vertical-align:middle;margin:0;accent-color:var(--blue)}
summary,label,a:not(svg a){cursor:pointer;color:var(--blue);font-weight:600;padding:var(--st-spacing-2,.5rem)}
label,a:not(svg a){display:inline-block;vertical-align:middle;max-width:100%}
:checked+label{background:var(--soft);text-decoration:underline;text-underline-offset:.25rem}
:focus-visible,:target{outline:3px solid var(--blue);outline-offset:2px}
:target{background:var(--soft)}
svg a:is(:hover,:focus-visible) [data-entity-card-surface]{stroke:var(--blue);stroke-width:4}
ol{padding-inline-start:1.6rem}
fieldset>nav ol,header nav,.legend{display:flex;flex-wrap:wrap;align-items:center;gap:var(--st-spacing-1,.25rem);list-style:none;padding:0}
.index{max-height:13rem;overflow:auto;scroll-padding:4.5rem .5rem .5rem;padding:.4rem}
.levels,.ledger>ol{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr));gap:var(--st-spacing-4,1rem);align-items:start}
.levels section,article{border-top:2px solid var(--line);padding:.5rem}
.levels h3{max-height:3.5rem;overflow:auto}
.levels h3{position:sticky;top:0;background:var(--paper);padding:.25rem;z-index:1}
.levels ol,.rail ol{list-style:none;padding-inline-start:.65rem}
.workspace{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:var(--gap);align-items:start;margin:1rem 0}
.right{grid-column:3;grid-row:1}
.scale{grid-column:2;grid-row:1}
.rail,.port,.hover{border:1px solid var(--st-component-appShell-border,var(--line));border-radius:var(--st-radius-md,.375rem)}
.rail,.hover,.group,tr:nth-child(even){background:var(--soft)}
.rail{inline-size:2.5rem;border-top:3px solid var(--blue)}
.rail>summary{min-block-size:2.5rem;font-size:1.05rem}
.rail:not([open])>summary{writing-mode:vertical-rl;padding:.35rem}
.left[open]{inline-size:min(24vw,var(--st-appShell-navigation-width))}
.right[open]{inline-size:min(26vw,var(--st-appShell-context-width))}
.rail>div{overflow:auto;max-height:70vh;padding:.5rem;scroll-padding:.5rem}
.port{overflow:auto;overscroll-behavior:auto;block-size:min(73vh,var(--height));margin:.6rem 0;max-inline-size:100%}
.port svg{display:block;max-inline-size:none}
.scale input:first-of-type:checked~.port svg{inline-size:100%;block-size:min(73vh,var(--height))}
.legend{gap:.6rem 1rem}
.ledger>ol>li{padding:.65rem;border-block-start:1px solid var(--line)}
.records article{padding:var(--gap);margin-block:1.2rem}
.swatch{display:inline-block;width:2rem;border-top:3px solid var(--grey);margin:0 .5rem .3rem 0}
.near{border-color:var(--blue)}.dotted{border-top-style:dotted}.dashed{border-top-style:dashed}
.error,.not-covered{color:var(--error)}.source-gap{color:var(--coverage-unknown)}.n-a{color:var(--grey)}
.ledger>ol{column-gap:2.5rem}.ledger>ol>li::marker{font-weight:700}
.citations{margin-block:.5rem}
.citations>ol>li{margin-block:.5rem;padding:.25rem}
.citations>.numbered{list-style:none;padding-inline-start:0}
.citations .evidence{border-inline-start:3px solid var(--line);padding-inline-start:.75rem}
.citations .evidence p{margin-block:.2rem;white-space:pre-wrap}
.ledger,.records{margin-top:1.5rem}
article{margin-top:1rem}
.hover{max-width:var(--st-component-hoverCard-maxWidth,22rem);font-size:.875rem;padding:var(--gap)}
footer{border-top:1px solid var(--line);padding-top:.4rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
dl{display:grid;grid-template-columns:1fr 1fr;gap:.4rem}
dt,caption{font-weight:650}dd{margin:0}
table{width:100%;table-layout:fixed;border-collapse:collapse}
caption,td,th{padding:.5rem;text-align:left;vertical-align:top}
@media(max-width:48rem){
 .workspace,.levels,.ledger>ol{grid-template-columns:minmax(0,1fr)}
 .scale,.right{grid-area:auto}
 .rail,.rail[open]{inline-size:100%}
 .rail:not([open])>summary{writing-mode:horizontal-tb;padding:.5rem}
 .index{max-height:42vh}
 .levels section{padding:.25rem}
 .port,.scale input:first-of-type:checked~.port svg{block-size:min(52vh,var(--height))}
 header{gap:.25rem}header nav{margin:0}
}
@media(forced-colors:active){
 svg text{fill:CanvasText}svg path{stroke:CanvasText}svg rect{fill:Canvas;stroke:CanvasText}
}
@media print{
 .oe{padding:0;font-size:10pt}
 header,.workspace,.levels,.index,.levels>section,.ledger>ol{display:block!important}
 .index,.port{max-height:none;block-size:auto!important;overflow:visible}
 .port svg{inline-size:100%!important;block-size:auto!important;max-block-size:70vh}
 .levels h3{position:static;max-height:none;overflow:visible}
 input,label,legend,.rail,nav,.incident,.results,.index details,.oe a[href$="-levels"]{display:none!important}
 .citations a{display:none!important}
 .citations summary{list-style:none;color:inherit;padding:0}
 .citations details::details-content{display:block!important;content-visibility:visible!important}
 .warnings::details-content{display:block!important;content-visibility:visible!important}
 a:not(svg a){color:inherit;text-decoration:none;padding:0}
 tr,h2,h3,.hover{break-inside:avoid}h2,h3,caption{break-after:avoid}
}
`;
