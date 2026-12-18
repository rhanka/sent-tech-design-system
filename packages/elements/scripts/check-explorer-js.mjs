// Run after build, before pack, and on the extracted package in CI.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { gzipSync as stableGzip } from "fflate";
import { document, gaps } from "./explorer-example.mjs";
import { document as cited, evidence } from "./explorer-citations.mjs";
import { compiledExplorerTheme } from "./explorer-theme.mjs";
import { verifyCompact } from "./check-explorer-compact.mjs";
import { checkJS, checkHTML, sha } from "./explorer-policy.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = file => readFileSync(file,"utf8");
// Exact Node distribution. Only the controller string may execute in a preview.
// The shell and citation modules render script-free pages in both modes.
const modules = [
  "citations.js","compact.js","controller.js","delivery.js","evidence.js","evidenceShape.js",
  "html.js","index.js","read.js",
  "shell.js","shellRecords.js","shellStyle.js","style.js",
];
const source = read(join(root,"src/explorer-static/controller.ts")).split("`");
assert.equal(source.length,3);
checkJS(source[1],"controller.ts","script",false);
// Mutate the real closure so every receiver and data source is already bound.
// The grammar must reject each edit independently of the final byte pin.
for (const [before,after,reason] of [
  ['trigger.querySelector("[role=tooltip]")','trigger.querySelector(button.dataset.key)',/selector/],
  ['root.querySelector("[role=status]")','root.querySelector("[role=status]" + root.dataset.revision)',/selector/],
  ['root.querySelectorAll("[data-record]")','root.querySelectorAll(root.dataset.revision)',/selector/],
  ['root.querySelectorAll("[data-record]")','root.querySelectorAll("body")',/selector/],
  ['button.closest(".trigger")','button.closest(".rail")',/selector/],
  [/event\.target\.closest\("[^"]+"\)/,'event.target.closest(root.dataset.revision)',/selector/],
  ['panel.hidden = panel !== current.panel','delete panel.hidden',/unary/],
  ['button.getAttribute("aria-describedby")','button.getAttribute(button.dataset.key)',/attribute/],
  ['trigger.querySelector("[role=tooltip]")','button.querySelector("[role=tooltip]")',/receiver/],
]) {
  const mutant = source[1].replace(before,after);
  assert.notEqual(mutant,source[1],after);
  for (const pin of [false,true]) assert.throws(() => checkJS(mutant,"mutation","script",pin),reason,after);
}
checkJS(source[1],"controller.ts");
const wrap = body => "(function(){"+body+"}());";
const witness = body => checkJS(wrap(body),"witness","script",false);
witness('const records = new Map(); records.get("ok"); switch(records.size){case 1: break;}');
for (const bad of [
  "const a=window; a[k]", "globalThis?.[k]?.()", "const {parent:p}=window", "parent.postMessage(1)",
  "const a=document; a.querySelector('x')", "document.location.href='x'", "const a={};a['s'+'rc']=1",
  "const a={};a.getAttribute('href')", "const a={};a.setAttributeNS(null,'href','x')",
  "Object.assign(document,{...x})", "Object.defineProperty(document,'src',{})", "const {fetch:f}=globalThis",
  "fetch.call(null,'x')", "setTimeout('code',1)", "new Worker('x')", "eval('x')", "new Function('x')",
  "atob('x')", "new Blob()", "import('x')", "if(false){fetch('x')}", "function vendor(){new XMLHttpRequest()}",
  "const records=new Map();const f=records.get;f('x')", "const a=[];a[0]", "document.write('x')",
]) assert.throws(() => witness(bad),undefined,bad);
assert.throws(() => checkJS("const T={};"+wrap("T[k]"),"hoist","script",false));

const caps = { js:8192, gzip:3072, css:16384, html:98304 };
function limit(n,key) { assert(n <= caps[key],key+" exceeds "+caps[key]); }
for (const [key,n] of Object.entries(caps)) {
  limit(n,key);
  assert.throws(() => limit(n+1,key));
}
// Node distributions link different zlib builds. Keep the byte-for-byte
// manifest portable with pinned fflate, and enforce native budgets separately.
const nativeGzip9 = s => gzipSync(s,{level:9}).length;
function bytes(s) {
  return { raw:Buffer.byteLength(s), gzip9:s ? stableGzip(Buffer.from(s),{level:9,mtime:0}).length : 0, sha256:sha(s) };
}
function checkBudgets(parts,html,js) {
  const gzip6 = stableGzip(Buffer.from(html),{level:6,mtime:0}).length;
  assert(gzip6 <= 153600 && parts.html.raw < 983040);
  limit(nativeGzip9(js),"gzip");
  limit(parts.js.raw,"js"); limit(parts.js.gzip9,"gzip");
  limit(parts.css.raw,"css"); limit(parts.html.raw,"html");
  return gzip6;
}
const reverse = v => Array.isArray(v) ? v.map(reverse) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).reverse().map(([k,val]) => [k,reverse(val)])) : v;

function numericCases() {
  const rows = [{id:"10",label:"Ten"},{id:"2",label:"Two"},{id:"a",label:"Last"}];
  const build = order => ({
    ...document,hover:{},
    entities:order.map(row => ({...row,bandId:"b1",
      attributes:order.slice(0,2).map(({id,label}) => ({id,name:"Field "+label}))})),
    lineage:{...document.lineage,links:order.map(row => ({
      ...row,label:"Edge "+row.label,fromId:row.id,toId:"10",
    }))},
  });
  return [rows,[rows[1],rows[0],rows[2]]].map(order => ({ order, input: build(order) }));
}

function checkOrder(prepareExplorer) {
  // Integer-like IDs must follow the arrays, including inside one band.
  const drawings = [];
  for (const { order, input } of numericCases()) {
    const plan = prepareExplorer(input);
    const {html,svg,data,ledger} = plan.render("preview");
    assert.equal(prepareExplorer(reverse(input)).render("preview").html,html);
    const labels = order.map(row => row.label);
    assert.deepEqual(JSON.parse(data).records.map(r => r.label),labels);
    assert.deepEqual(JSON.parse(plan.geometry).cards.map(c => c.y),[120,276,432]);
    const matches = (s,re) => Array.from(s.matchAll(re),m => m[1]);
    assert.deepEqual(matches(html,/<article><h3 [^>]*>([^<]+)/g),labels);
    assert.deepEqual(matches(html,/<li><b>([^<]+)<\/b>/g),labels);
    assert.deepEqual(matches(svg,/data-entity-card-title=""[^>]*>([^<]+)/g),labels);
    assert.deepEqual(matches(ledger,/Edge (\w+)/g),labels);
    assert.deepEqual(matches(html,/<th scope="row">Field (\w+)/g),Array(3).fill(labels.slice(0,2)).flat());
    drawings.push(svg);
  }
  assert.notEqual(drawings[0],drawings[1]);
}

// Captured from be897b03b before replacing the reader. Compare actual bytes
// across fresh module graphs, then pin the digest independently of both runs.
function overlap(prepareExplorer) {
  const valid = structuredClone(document);
  delete valid.entities[0].slideRefs[0].href;
  return [{input:valid,gaps}, ...numericCases()].map(test => {
    const plan = prepareExplorer(test.input,{gaps:test.gaps});
    return [plan.geometry,plan.svg,plan.render("control").svg];
  });
}
function lineageStreams(prepareExplorer) {
  const plan = prepareExplorer(document,{format:"m3",gaps});
  const {geometry,paintBytes,hitBytes,svg,frameSvg} = plan.figure;
  return [geometry,paintBytes,hitBytes,svg,frameSvg];
}
if (process.argv[2] === "--lineage-streams") {
  const { prepareExplorer } = await import(process.argv[3]);
  writeFileSync(1, JSON.stringify(lineageStreams(prepareExplorer)));
  process.exit(0);
}
if (process.argv[2] === "--overlap") {
  const { prepareExplorer } = await import(process.argv[3]);
  writeFileSync(1, JSON.stringify(overlap(prepareExplorer)));
  process.exit(0);
}

async function verify(dir) {
  const fixture = join(dir,"fixtures/ontology-explorer");
  const dist = join(dir,"dist/explorer-static");
  const inventory = readdirSync(dist).filter(f => !/\.map$|\.d\.ts$/.test(f)).sort();
  assert.deepEqual(inventory,modules);
  // TypeScript can infer a direct Core import in declarations even when the
  // runtime uses the Canvas bridge. Check both parts of the published entry.
  for (const file of readdirSync(dist).filter(name => /\.(?:js|d\.ts)$/.test(name))) {
    assert.doesNotMatch(read(join(dist,file)), /@sentropic\/diagram-core\b/, file+" must use the Canvas bridge");
    assert.doesNotMatch(read(join(dist,file)), /explorer-review|design-system-review-core/,file+" must stay host-independent");
  }
  const pkg = JSON.parse(read(join(dir,"package.json")));
  const adapter = pkg.exports["./explorer-review"];
  assert(existsSync(join(dir,adapter.types)));
  const review = await import(pathToFileURL(join(dir,adapter.import)));
  assert.deepEqual(Object.keys(review).sort(),["captureCitationAnchor","resolveCitationAnchor"]);
  const { prepareExplorer, prepareExplorerShell, renderExplorerPage, renderExplorerDelivery } = await import(pathToFileURL(join(dist,"index.js")));
  verifyCompact(renderExplorerDelivery,reverse);
  const previewScripts = '<script type="application/json">{"version":"1.0"}</script><script>'+source[1]+'</script>';
  for (const control of [false,true]) {
    const mode = control ? "control" : "static";
    const shell = prepareExplorerShell(document,{control,gaps});
    assert.equal(shell.render().html,prepareExplorerShell(reverse(document),{control,gaps:reverse(gaps)}).render().html);
    if (!control && dir===root) compiledExplorerTheme(shell.render(),shell);
    const fr = prepareExplorerShell(document,{control,gaps,locale:"fr",slot:"second"});
    const citations = prepareExplorerShell(cited,{control,evidence});
    const citedHTML = citations.render().html;
    assert.equal(citedHTML,prepareExplorerShell(reverse(cited),{control,evidence:reverse(evidence)}).render().html);
    assert.match(citedHTML,/Calibration began at sunrise/);
    assert.doesNotMatch(citedHTML,/private\/|https?:\/\/(hidden|html)\.invalid|verbatim/);
    for (const [name,plan] of [["shell",shell],["citations",citations]]) {
      const single = plan.render();
      limit(Buffer.byteLength(single.html),"html");
      for (const page of [single,renderExplorerPage([plan.part,fr.part])]) {
        assert.equal(page.mode,mode);
        assert.equal(page.js,"");
        assert.equal(page.data,"");
        checkHTML(page.html,mode,name+"-"+mode);
        // Even the reviewed preview controller is forbidden in shell pages.
        const injected = page.html.replace("</main>",() => previewScripts+"</main>");
        assert.throws(() => checkHTML(injected,mode,name+"-"+mode),/script count/);
        limit(Buffer.byteLength(page.css),"css");
        if (control) assert(!page.html.includes("href="));
      }
    }
  }
  checkOrder(prepareExplorer);
  const clean = () => execFileSync(process.execPath, [fileURLToPath(import.meta.url),
    "--overlap",pathToFileURL(join(dist,"index.js")).href]);
  const first = clean();
  assert(first.equals(clean()));
  assert.equal(first.toString(),JSON.stringify(overlap(prepareExplorer)));
  assert.deepEqual(JSON.parse(first).map(parts => parts.map(sha)), [
    [
      "a5aff8e94035c7ade361b44b96b81889db3b297d1e35d3000a7631e05ff8e158",
      "a7101f1f894dccc23aed12042cf75f90a499ce786f9261244d376806ecfbeaab",
      "bae4dbd5cbae78820c4932d134ba3fe849f82a89d1ccf688ba13c3941a546471"
    ],
    [
      "1a4a861e13e40100657a04d47a0f9fe0362f7f2c08c9c282bd9b2cc5e0a62bc2",
      "6621d29447f816ce28421cf4cd45a745da3b57dd9a24886aaa1f18e6ee8658b4",
      "b66e4e18c0ba24a01bf2f78364b4706ea5deafc8b15f04b92bfc2fd916f6936a"
    ],
    [
      "4a53541651b10c83e389aa0746e9c6836a0ccfb9897720ea2c813df762c8fb29",
      "0f4a965bca1b58b3c2c347114dd1086c4d59e5fe542184a876cefa45becd6bfd",
      "f662412fe9af14d90d2d0333d8d3b5ab00dcd595f56afbe16ae24f47cf5cd4bf"
    ]
  ]);
  const independent = () => execFileSync(process.execPath,[fileURLToPath(import.meta.url),
    "--lineage-streams",pathToFileURL(join(dist,"index.js")).href]);
  const streams = lineageStreams(prepareExplorer);
  const fresh = independent();
  assert(fresh.equals(independent()));
  assert.equal(fresh.toString(),JSON.stringify(streams));
  assert.deepEqual(streams.map(sha),[
    "f93bb85e3485b6d2ccdca09ef59fa9106bad159cf394c8708b8278c61d86813b",
    "367952b7d0b4db7cd18bc51562e37f3bec0227afaf8c0fa8696e8c2abf3d9d90",
    "9d743cb70c41cf161253f7630ddb37e9752191dff0c4029c7a01c61f3f034b16",
    "0413a430e5e1ed566f7e841600454416fa30aac77830ffbd2592e6574a865276",
    "bc152c70cdd2f3f1b4ea5f03a7f226838264dd1c28680131b921d5b44cbdad96",
  ]);
  const m3 = prepareExplorer(document,{format:"m3",gaps});
  assert.deepEqual(prepareExplorer(reverse(document),{format:"m3",gaps}).manifest,m3.manifest);
  for (const mode of ["static","control","preview"]) {
    const output = m3.render(mode);
    checkHTML(output.html,mode,"lineage-"+mode);
    assert(output.html.includes(output.svg));
    assert.equal(output.svg,streams[mode==="static" ? 3 : 4]);
    limit(Buffer.byteLength(output.html),"html");
    limit(Buffer.byteLength(output.css),"css");
  }
  const plan = prepareExplorer(document,{gaps,operator:true});
  const sample = await import("./explorer-companion.mjs");
  const covered = prepareExplorer(sample.document,sample.options);
  assert.deepEqual(covered.warnings.map(w => [w.code,w.path]),[["link-blocked","/entities/0/slideRefs/0/href"]]);
  assert.equal(covered.manifest.documentSha256,sample.options.gapManifest.documentSha256);
  assert.match(covered.svg,/Missing source \(2\)/);
  const interpreted = covered.svg.match(/<g data-link="2">.*?<\/g>/)[0];
  assert.match(interpreted,/<path [^>]*stroke-dasharray="8 6"/);
  assert.match(interpreted,/stroke-dasharray="2 5".*···· Partial/);
  assert.match(covered.svg,/<g data-link="4">.*?v10M[^"]+v10"[^>]*feedback-error/);
  for (const mode of ["static","control","preview"]) {
    const output = covered.render(mode);
    checkHTML(output.html,mode,"companion-"+mode);
    assert.equal(output.js,plan.render(mode).js);
    limit(Buffer.byteLength(output.html),"html");
    limit(Buffer.byteLength(output.css),"css");
    assert.match(output.html,/Within level 1 · North · Observations · Sheet 4/);
  }
  const secondLink = plan.svg.match(/<g data-link="2">.*?<\/g>/)[0];
  const gap = plan.svg.match(/<g data-link="4">.*?<\/g>/)[0];
  assert.match(secondLink,/M176 228V516H1008V444.*>2<\/text>/);
  assert.match(gap,/d="M432 588H568M616 588H752"[^>]*feedback-error[^>]*stroke-dasharray="2 5"/);
  assert.match(gap,/d="M568 579v18M616 579v18".*>Gap<.*>4<tspan[^>]*> ×/);
  for (const d of ["M152 228V588H432","M752 588H1032V444"])
    assert.match(gap,new RegExp('d="'+d+'"[^>]*text-secondary[^>]*stroke-dasharray="2 5"'));
  assert.match(plan.render("control").ledger,/Missing coverage.*Coverage review/);
  const second = prepareExplorer(reverse(document),{gaps:reverse(gaps),operator:true});
  assert.equal(plan.geometry,second.geometry);
  assert.equal(plan.svg,second.svg);
  assert.deepEqual(plan.warnings.map(w => w.path),["/entities/0/slideRefs/0/href"]);
  const manifest = { version:"m1", policy:"preview script authorization inherited from host", modules,
    compression:"fflate 0.8.3, mtime 0", geometry:bytes(plan.geometry), svg:bytes(plan.svg), variants:{} };
  for (const mode of ["static","control","preview"]) {
    const {html,svg,css,ledger,data,js} = plan.render(mode);
    checkHTML(html,mode,mode+".html");
    if (mode === "static") {
      for (const href of ["#jump","#lineage-e1","https://example.org/"])
        assert.throws(() => checkHTML(html.replace('href="#lineage-e0" data-key','href="'+href+'" data-key'),mode,"bad card"));
      for (const marker of ["<a href",'<a href="#lineage-e0" data-key'])
        assert.throws(() => checkHTML(html.replace(marker,marker.replace("<a ",'<a target="_top" ')),mode,"target"));
    } else {
      assert(!html.includes("href="));
      assert.throws(() => checkHTML(html.replace(svg,plan.svg),mode,"archive drawing in frame"));
      for (const link of ['<a/>','<a href="#lineage-e0"/>'])
        assert.throws(() => checkHTML(html.replace("</svg>",link+"</svg>"),mode,"frame link"));
    }
    assert.equal(svg,second.render(mode).svg);
    if (mode === "preview") assert.equal(svg,plan.render("control").svg);
    assert.equal(html.match(/<svg[\s\S]*?<\/svg>/g)?.length,1);
    assert.equal(html.match(/<svg[\s\S]*?<\/svg>/)?.[0],svg);
    assert.equal(js,mode === "preview" ? source[1] : "");
    const outer = [css,ledger,data,js,svg].reduce((s,part) => s.replace(part,""),html);
    const parts = Object.fromEntries(Object.entries({js,css,data,ledger,svg,outer,html}).map(([k,v]) => [k,bytes(v)]));
    manifest.variants[mode] = { ...parts, gzip6:checkBudgets(parts,html,js) };
    if (mode === "preview") {
      const path = join(fixture,"preview.html");
      if (process.argv.includes("--write") && dir === root) writeFileSync(path,html);
      const actual = read(path);
      checkHTML(actual,mode,path);
      assert.equal(sha(actual),sha(html),"regenerate operator fixture");
      assert(Buffer.from(html).equals(readFileSync(path)));
      for (const bad of ['<script></script>','<a href="#jump">x</a>','<div onclick="x"></div>',
        '<template></template>','<svg><image/></svg>','<link rel="preload">'])
        assert.throws(() => checkHTML(html.replace("</main>",bad+"</main>"),mode,"negative"));
    }
  }
  const path = join(fixture,"manifest.json");
  const content = JSON.stringify(manifest,null,2)+"\n";
  if (process.argv.includes("--write") && dir === root) writeFileSync(path,content);
  assert.equal(read(path),content);
  assert.deepEqual(readdirSync(fixture).sort(),["manifest.json","preview.html"]);
  // npm pack --json reserves stdout for the package listing.
  console.error(dir,manifest.variants.preview.html);
}

// Licensing inventories every workspace, even on shards that only restored
// an unrelated Elements dist from cache. Check the committed bytes there.
// Real packs and publishes always require the full build, even with the flag.
const inventory = process.env.npm_lifecycle_event === "prepack" &&
  process.env.npm_command === "pack" && process.env.npm_config_dry_run === "true" &&
  (process.env.SENTROPIC_LICENSE_INVENTORY === "1" || !existsSync(join(root,"dist")));
if (inventory) {
  const fixture = join(root,"fixtures/ontology-explorer");
  const html = read(join(fixture,"preview.html"));
  const manifest = JSON.parse(read(join(fixture,"manifest.json")));
  assert.deepEqual(manifest.modules,modules);
  const { preview } = manifest.variants;
  checkHTML(html,"preview","preview.html");
  assert.deepEqual(bytes(html),preview.html);
  assert.deepEqual(bytes(source[1]),preview.js);
  assert.deepEqual(bytes(html.match(/<style>([\s\S]*?)<\/style>/)[1]),preview.css);
  assert.equal(checkBudgets(preview,html,source[1]),preview.gzip6);
  console.error("Explorer pack inventory verified preview.html against the AST policy, manifest and budgets");
} else {
  await verify(root);
}
if (!inventory && !process.argv.includes("--write")) {
  const browser = join(root,"dist/browser");
  const core = Object.entries(JSON.parse(read(join(browser,"sri.json"))).files).filter(([,v]) => v.group === "core");
  assert(core.length && core.reduce((sum,[path]) => sum+nativeGzip9(readFileSync(join(browser,path))),0) <= 153600);
}
if (process.argv.includes("--pack")) {
  // Keep module resolution relative to this checkout, like an installed consumer.
  const tmp = mkdtempSync(join(root,".explorer-pack-"));
  try {
    const name = execFileSync("npm",["pack","--silent","--pack-destination",tmp],{cwd:root,encoding:"utf8"}).trim().split("\n").at(-1);
    execFileSync("tar",["-xzf",join(tmp,name),"-C",tmp]);
    await verify(join(tmp,"package"));
  } finally {
    rmSync(tmp,{recursive:true,force:true});
  }
}
