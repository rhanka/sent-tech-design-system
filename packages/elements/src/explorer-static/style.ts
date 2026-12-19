import { ZOOM_STEP_RATIO } from "@sentropic/diagram-canvas/diagramSceneModel";

export function stylesheet(scope: string, width: number, height: number, lanes: number, coverage = false) {
  const rules = Array.from({length: lanes}, (_,i) =>
    `#${scope}-pick-${i}:checked ~ .index .levels > :not(.level-${i}) {display:none}
#${scope}-pick-${i}:checked ~ .scale .lane-${i} rect {stroke:var(--blue);stroke-width:3}`);
  const status = coverage ? `
:root {--coverage-unknown:#854d0e}
@media screen and (prefers-color-scheme:dark) {:root {--coverage-unknown:#fcd34d}}
.not-covered {color:var(--st-semantic-feedback-error)}
.source-gap {color:var(--coverage-unknown)}
.n-a {color:var(--grey)}
.coverage ol {display:block}
.coverage li {padding:.15rem 0}
` : "";
  return `${status}
:root {
 color-scheme:light;
 --st-semantic-surface-default:#fff; --st-semantic-surface-raised:#fff;
 --st-semantic-surface-subtle:#f8fafc; --st-semantic-text-primary:#172033;
 --st-semantic-text-secondary:#475569; --st-semantic-border-interactive:#2563eb;
 --st-semantic-feedback-error:#c22121; --st-semantic-border-subtle:#64748b;
 --st-semantic-action-primary:var(--st-semantic-border-interactive);
 --st-component-lineage-bandBackground:var(--st-semantic-surface-subtle);
 --paper:var(--st-semantic-surface-default); --ink:var(--st-semantic-text-primary);
 --blue:var(--st-semantic-border-interactive); --soft:var(--st-semantic-surface-subtle);
 --grey:var(--st-semantic-text-secondary); --line:var(--st-semantic-border-subtle);
}
@media screen and (prefers-color-scheme:dark) {
 :root {
  color-scheme:dark;
  --st-semantic-surface-default:#101827; --st-semantic-surface-raised:#101827;
  --st-semantic-surface-subtle:#1c293c; --st-semantic-text-primary:#f8fafc;
  --st-semantic-text-secondary:#bccbde; --st-semantic-border-interactive:#88bcff;
  --st-semantic-feedback-error:#ff9494; --st-semantic-border-subtle:#93a4bd;
 }
}
* {box-sizing:border-box}
body {margin:0;background:var(--paper);color:var(--ink);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main {margin:auto;max-width:90rem;padding:clamp(.75rem,3vw,3rem)}
header,.legend,nav {display:flex;align-items:center;flex-wrap:wrap;gap:.5rem 1.25rem}
header {justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:.8rem}
h1,h2,h3,p,dl,ol,ul {margin:.4rem 0}
h1 {font-size:clamp(1.6rem,3vw,2.25rem);letter-spacing:-.035em}
h2 {font-size:1.35rem}
h3 {font-size:1.12rem}
.small,.legend,footer,.warnings {font-size:.9rem;color:var(--grey)}
[role=status],.choice {color:var(--blue);font-weight:650}
fieldset {margin:0;border:0;padding:.5rem 0;min-inline-size:0}
legend {font-weight:650;padding:0;float:left;margin-right:1rem;line-height:2.5rem}
input {width:1.5rem;height:1.5rem;accent-color:var(--blue);vertical-align:middle;margin:0}
summary,label,a:not(svg a),button {cursor:pointer;padding:.5rem;color:var(--blue);font-weight:600}
a:not(svg a),label {display:inline-block;vertical-align:middle}
svg a,main[data-bound=true] svg [role=button] {cursor:pointer}
svg [data-key]:is(:hover,:focus-visible) [data-entity-card-surface] {stroke:var(--blue);stroke-width:4}
.inspect {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.35rem;align-items:start}
.inspect:has(button:not([hidden])) {margin-bottom:.6rem}
.trigger {position:relative}
.trigger button {width:100%;padding-inline:.2rem}
.trigger .hover {padding:.4rem}
.trigger dl {display:block}
button {background:var(--paper);font:inherit;border:1px solid;border-radius:.35rem;padding:.4rem .8rem}
:checked + label {text-decoration:underline;text-underline-offset:.32rem}
:focus-visible,:target {outline:3px solid var(--blue);outline-offset:2px}
[hidden] {display:none!important}
.sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.scale,h2 {clear:both}
.port {margin:.7rem 0;overflow:auto;border:1px solid var(--line);border-radius:.5rem;max-inline-size:100%;block-size:min(73vh,${height+2}px)}
.port svg {display:block;max-inline-size:none}
#${scope}-fit:checked ~ .port {block-size:auto}
#${scope}-fit:checked ~ .port svg {inline-size:100%;block-size:auto;max-block-size:min(73vh,${height}px)}
#${scope}-plus:checked ~ .port svg {inline-size:${width*ZOOM_STEP_RATIO}px;block-size:${height*ZOOM_STEP_RATIO}px}
${rules.join("\n")}
.error {color:var(--st-semantic-feedback-error)}
.swatch {display:inline-block;width:2rem;border-top:3px solid var(--grey);margin:0 .5rem .3rem 0}
.near {border-color:var(--blue)}
.dotted {border-top-style:dotted}
.dashed {border-top-style:dashed}
.legend {clear:both;padding:.3rem}
.index {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,22rem);gap:1rem;margin:1rem 0}
.levels,.ledger ol {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem;align-items:start}
.levels section,.rail,article {border-top:2px solid var(--line);padding:.8rem;min-width:0}
.rail,.group,.hover,tr:nth-child(even) {background:var(--soft)}
.rail {border-color:var(--blue);max-block-size:20rem;overflow:auto}
.rail > summary {font-size:1.12rem}
[data-record],.ledger li {padding:.5rem 0}
.ledger li::marker {font-weight:700}
ul {list-style:none;padding:0}
ol {padding-left:1.5rem}
.ledger ol {gap:1rem 2rem}
.hover {font-size:.875rem;padding:.75rem;max-width:var(--st-component-hoverCard-maxWidth,22rem);border:1px solid var(--line)}
footer {border-top:1px solid var(--line);padding-top:.5rem}
dl {display:grid;grid-template-columns:1fr 1fr;gap:.4rem}
dd {margin:0}
table {width:100%;table-layout:fixed;border-collapse:collapse}
caption,td,th {padding:.55rem;text-align:left;vertical-align:top}
caption {font-weight:700}
th {font-weight:600}
article {margin-top:1rem}
@media(max-width:48rem) {
 .index,.levels,.ledger ol {grid-template-columns:minmax(0,1fr)}
 legend {float:none;line-height:1.5}
 .levels {gap:.5rem}
 .levels section {padding:.4rem}
 .levels h3,.levels ul {margin:0}
 .levels summary {padding:.3rem}
 .index {margin:.5rem 0;gap:.5rem}
 .port {block-size:min(52vh,${height+2}px)}
}
@media(forced-colors:active) {
 svg text,svg tspan {fill:CanvasText}
 svg path {stroke:CanvasText}
 svg rect {fill:Canvas;stroke:CanvasText}
}
@media print {
 .levels > section,[data-record] {display:block!important}
 details::details-content {display:block!important;content-visibility:visible!important}
 .index,.levels,.ledger ol {display:block}
 .port {block-size:auto!important;overflow:visible}
 .port svg {width:100%!important;height:auto!important}
 button,input,label,legend,.inspect,.trigger,.rail,nav,.instructions {display:none!important}
 tr,h2,h3 {break-inside:avoid}
}`;
}
