// Build-time only. The input is a trusted, compiled theme, never producer CSS.
import postcss from "postcss";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const refs = value => [...value.matchAll(/\bvar\(\s*(--[\w-]+)\s*([,)])/gi)]
  .map(([,name,end])=>({name,optional:end===","}));

/** Keep the original rules (including repeated declarations and media order).
 * Follow every branch, even a nested fallback in the non-default palette. */
export function subsetTheme(source,usage) {
  const root = postcss.parse(source,{from:undefined});
  const roles = new Map();
  root.walkAtRules(rule=>assert.equal(rule.name,"media","Only mode media queries are supported"));
  root.walkDecls(d=>{
    if (!d.prop.startsWith("--")) return;
    if (!roles.has(d.prop)) roles.set(d.prop,[]);
    roles.get(d.prop).push(d);
  });
  const active = new Set(), used = new Set();
  function visit({name,optional}) {
    if (active.has(name)) throw Error("Cyclic role "+name);
    if (used.has(name)) return;
    const declarations = roles.get(name);
    if (!declarations) {
      if (optional) return;
      throw Error("Unresolved role "+name);
    }
    active.add(name);
    for (const d of declarations) {
      if (/url\s*\(|image-set|expression|\\|\/\*|<|>/i.test(d.value)) throw Error("Unsafe dependency "+name);
      refs(d.value).forEach(visit);
    }
    active.delete(name);
    used.add(name);
  }
  refs(usage).filter(r=>r.name.startsWith("--st-")).forEach(visit);
  root.walkComments(c=>c.remove());
  root.walkDecls(d=>{ if (!used.has(d.prop) && d.prop!=="color-scheme") d.remove(); });
  root.walkRules(r=>{ if (!r.nodes.length) r.remove(); });
  root.walkAtRules(r=>{ if (!r.nodes?.length) r.remove(); });
  const css = root.toString().trim();
  assert(!/<\/style|url\s*\(|image-set|@import/i.test(css));
  return {css,roles:[...used].sort()};
}

export function compiledExplorerTheme(page,plan) {
  const source = readFileSync(new URL("../../themes/css/sent-tech.css",import.meta.url),"utf8");
  // SVG paint attributes are trusted operations. Never seed from authored text.
  const paint = plan.figure.stream.ops.flatMap(op=>[op.fill,op.stroke]).join(" ");
  // The two instance widths are local aliases defined by the critical sheet.
  const usage = page.css.replaceAll("var(--st-appShell-navigation-width)","")
    .replaceAll("var(--st-appShell-context-width)","");
  const result = subsetTheme(source,usage+" "+paint);
  assert(Buffer.byteLength(result.css)+Buffer.byteLength(page.css)<=16384);
  const m = plan.figure.binding.metrics;
  assert.deepEqual([m.lineageCardWidth,m.lineageMaxVisibleRows,m.laneGap,m.headerHeight,m.rowHeight,
    m.padding,m.fontSize,m.titleFontSize,m.badgeGap,m.accentWidth,m.hoverCardMaxWidth],
    [320,12,24,36,24,12,18,24,8,8,352],"Re-measure the explorer before changing its geometry");
  return {...result,source};
}
