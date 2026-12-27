import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gzipSync} from "node:zlib";
import {checkCompact} from "./explorer-compact-policy.mjs";
import {checkHTML,sha} from "./explorer-policy.mjs";
import {document,evidence} from "./explorer-citations.mjs";
import {gaps} from "./explorer-example.mjs";

const literal=readFileSync(new URL("../src/explorer-static/compact.ts",import.meta.url),"utf8").split("`");
assert.equal(literal.length,3);
const js=literal[1];
for(const goal of ["script","module"]) {
  const check=body=>checkCompact(body,"compact",goal,false);
  check(js);
  for(const [before,after] of [
    ['root.querySelector(".left")','root.querySelector(root.id)'],
    ['root.querySelector(".left")','right.querySelector(".left")'],
    ['root.addEventListener("click",click)','root.addEventListener("click",keyboard)'],
    ['tip.setAttribute("popover","manual")','tip.setAttribute(row.key,"manual")'],
    ['button.getAttribute("aria-describedby")','button.getAttribute("href")'],
    ['button.classList.add("anchor")','button.classList.add(row.label)'],
    ['row.panel = panel','row.panel = document'],
    ['row.panel = panel','row.panel = panel; panel.innerHTML = row.label'],
    ['setTimeout(hide,150)','setTimeout("hide",150)'],
    ['status.textContent','status.href'],
  ]) {
    assert(js.includes(before));
    assert.throws(()=>check(js.replace(before,after)),/unreviewed/);
  }
  for(const bad of [
    "const table={};table.a", "const records=new Map();records=window", "const alias=document;function f(){return alias}",
    "function vendor(){fetch('x')}", "if(false)import('x')", "document.defaultView", "root[row.key]",
    "const {key}=row", "postMessage(1)", "const x={...row}", "new Set()", "Reflect.get(row,key)",
    "JSON.parse(root.innerHTML)", "root.getAttribute('src')", "new Function('x')", "document.write('x')",
  ]) assert.throws(()=>check(js.replace('"use strict";','"use strict";'+bad)),undefined,bad);
  assert.throws(()=>check("const table={};"+js));
  checkCompact(js,"compact",goal);
  assert.throws(()=>checkCompact(js+" ","compact",goal),/byte pin/);
}
const limits={js:24576,gzip:8192,css:16384,html:98304};
function limit(key,n) {assert(n<=limits[key],key+" exceeds "+limits[key]);}
for(const [key,n] of Object.entries(limits)) {
  limit(key,n);
  assert.throws(()=>limit(key,n+1));
}

export function verifyCompact(render,reverse) {
  for(const mode of ["preview","module"]) {
    const external=mode==="module";
    const page=render(document,mode,{evidence,gaps});
    assert.deepEqual(page,render(reverse(document),mode,{evidence:reverse(evidence),gaps:reverse(gaps)}));
    const {html,manifest,assets}=page;
    const {parts}=manifest;
    const bodies=Object.fromEntries(assets.map(({name,body})=>[name.split(".").at(-1),body]));
    const verify=(source,files=bodies)=>checkHTML(source,external ? "module":"compact","M6",files);
    verify(html);
    assert.equal(assets.length,external ? 2 : 0);
    for(const asset of assets) assert(html.includes("./"+asset.name+'" integrity="'+asset.integrity+'"'));
    assert.equal(external ? bodies.mjs : html.match(/<script>([\s\S]*?)<\/script>/)[1],js);
    assert.equal(parts.html.sha256,sha(html));
    assert.equal(parts.js.sha256,sha(js));
    assert.equal(parts.css.sha256,sha(external ? bodies.css : html.match(/<style>([\s\S]*?)<\/style>/)[1]));
    assert.equal(parts.html.raw,["ledger","data","svg","outer",...(external ? [] : ["css","js"])].reduce((n,key)=>n+parts[key].raw,0));
    assert(html.includes(manifest.policy));
    assert.throws(()=>verify(html.replace("connect-src","img-src")));
    assert.match(html,/Calibration began at sunrise/);
    assert.doesNotMatch(html,/private\/|https?:\/\/(hidden|html)\.invalid|verbatim/);
    limit("js",Buffer.byteLength(js));
    limit("gzip",gzipSync(js,{level:9}).length);
    limit("css",parts.css.raw);
    limit("html",Buffer.byteLength(html));
    for(const bad of ['<script></script>','<template></template>','<link rel="preload">','<svg><image/></svg>',
      '<a href="#x">X</a>','<button onclick="x"></button>','<div style="color:red"></div>'])
      assert.throws(()=>verify(html.replace("</main>",bad+"</main>")));
    if(external) {
      for(const key of ["css","mjs"]) assert.throws(()=>verify(html,{...bodies,[key]:bodies[key]+" "}));
      for(const term of ['integrity="','crossorigin="','type="module"','src="./','href="./'])
        assert.throws(()=>verify(html.replace(term,term+"x")));
      assert.throws(()=>verify(html,{...bodies,chunk:""}));
    } else assert.throws(()=>verify(html.replace("<style>","<style> ")));
  }
}
