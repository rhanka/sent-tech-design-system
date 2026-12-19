import { expect, it } from "vitest";
import {
  prepareExplorerShell, validateExplorerEvidence, renderCitationsBlock, renderEntityCard, renderExplorerPage, type ExplorerEvidence,
} from "../src/explorer-static/index.js";

const owner = {kind:"entity",view:"lineage",id:"meter"} as const;
const doc = {
  $contract:"ontology-explorer@1",id:"survey",title:"Field trial",
  entities:[
    {id:"meter",label:"Meter",laneId:"one",provenance:[{label:"Register",anchor:"R1",detail:"Reading notes"},
      {label:"Register",anchor:"R2"}],slideRefs:[{label:"Deck",locator:"Slide 2"}],
      workbookRefs:[{label:"Sheet",locator:"B2–B45"}]},
    {id:"empty",label:"Blank",laneId:"one"},
  ],
  lineage:{lanes:[{id:"one",label:"Field"}],bands:[],links:[
    {id:"feed",fromId:"meter",toId:"empty",provenance:[{label:"Handoff"}]},
  ]},
};
const sample:ExplorerEvidence = {
  version:"1.0",sources:[{sourceId:"s",originalAvailable:true,citedArtifactId:"a",displayArtifactId:"a",chain:[
    {artifactId:"a",role:"original",linkKind:"file",kind:"text",mediaType:"text/plain",available:true,sha256:null,
      byteLength:null,locator:"private/source.txt",displayLabel:"Field book",openHref:"javascript:alert(1)"},
  ]}],
  citations:[{citationId:"x",locatorKey:"shared",locator:{source_file:"private/source.txt",page:3},
    sourceId:"s",citedAnchor:{kind:"text",quote:{exact:"Measured <script> & retained."}},
    evidence:{grounding:"verbatim",groundingStatus:"normalized",confidence:"INFERRED"}},
    {citationId:"y",locatorKey:"shared",locator:{source_file:"other.txt"},sourceId:null,citedAnchor:null,
      evidence:{grounding:"verbatim"}}],
  bindings:[{owner,section:"provenance",index:0,citationIds:["x"]},{owner,section:"provenance",index:1,citationIds:["y"]},
    {owner:{view:"lineage",kind:"link",id:"feed"},section:"provenance",index:0,citationIds:["x","y"]}],
};

it("renders ordered source sections on cards, ledger and records without joining on the locator",()=>{
  const {html,diagnostics} = renderCitationsBlock(doc,owner,{evidence:sample});
  expect(html).toMatch(/Sources \(4\).*Register · R1 · Reading notes.*normalized · INFERRED.*Register · R2.*Ungrounded.*Deck · Slide 2.*Sheet · B2–B45/);
  expect(html).toContain("Measured &lt;script&gt; &amp; retained.");
  expect(html).not.toMatch(/verbatim|private|javascript|<script/);
  expect(validateExplorerEvidence(doc,sample)).toMatchObject({ok:false,path:"/evidence/sources/0/chain/0/openHref"});
  expect(diagnostics).toContainEqual(expect.objectContaining({code:"link-blocked",path:"/evidence/sources/0/chain/0/openHref"}));
  expect(renderEntityCard(doc,"meter",{evidence:sample}).html).toContain("normalized");
  const shell = prepareExplorerShell(doc,{evidence:sample});
  expect(shell.part.ledger).toMatch(/Handoff.*normalized.*Ungrounded/);
  expect(shell.part.html).toContain("No references supplied.");
  expect(shell.manifest.evidenceSha256).toMatch(/^[a-f0-9]{64}$/);
  const plain = prepareExplorerShell(doc);
  expect(shell.revision).not.toBe(plain.revision);
  expect(shell.svg).toEqual(plain.svg);
  expect(plain.part.html).not.toContain("data-anchor-id");
  const pair = renderExplorerPage([shell.part,prepareExplorerShell(doc,{evidence:sample,slot:"two"}).part]);
  const ids = Array.from(pair.html.matchAll(/ id="([^"]+)"/g),m=>m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const [,to] of pair.html.matchAll(/ href="#([^"]+)"/g)) expect(ids).toContain(to);
});

it("keeps repeated occurrences distinct and the frame entirely link-free",()=>{
  const evidence = structuredClone(sample);
  evidence.bindings[1]!.citationIds = ["x"];
  const {html} = renderCitationsBlock(doc,owner,{evidence,scope:"demo"});
  const aids = Array.from(html.matchAll(/data-anchor-id="([^"]+)"/g),m=>m[1]);
  expect(new Set(aids).size).toBe(2);
  for (let i=0;i<4;i++) {
    expect(html).toContain('id="demo-cite-block-'+i+'-call" href="#demo-cite-block-'+i+'"');
    expect(html).toContain('href="#demo-cite-block-'+i+'-call"');
  }
  const control = prepareExplorerShell(doc,{evidence,control:true,locale:"fr"}).render();
  expect(control.html).toMatch(/<details><summary>\[1\] Register · R1.*Extrait/);
  expect(control.html).not.toMatch(/href=|<script|private|javascript|role="button"/);
  expect(control.js+control.data).toBe("");
});

it("retains labels and locators without source opens or stale binding guesses",()=>{
  const addresses = ["//host.invalid","https://user:password@host.invalid","https://[","file:///hidden",
    "http://host.invalid/\n","https://host.invalid/%zz","#missing","javascript:alert(1)"];
  const input = {...doc,entities:[{id:"meter",label:"Meter",provenance:addresses.map((href,i)=>({href,label:"Source "+i}))}]};
  const result = renderCitationsBlock(input,owner,{control:true});
  expect(result.diagnostics.filter(w=>w.code==="link-blocked")).toHaveLength(addresses.length);
  for (const i of addresses.keys()) expect(result.html).toContain("Source "+i);
  expect(result.html).not.toMatch(/href=|host.invalid|file:|javascript|#missing/);
  const bad = prepareExplorerShell(doc,{evidence:{...sample,citations:[]}});
  expect(bad.part.html).toContain("Evidence omitted.");
  expect(bad.part.html).toContain("Sheet · B2–B45");
  expect(bad.part.html).not.toMatch(/data-anchor-id|normalized/);
});

it("uses view membership for ERD relationship owners",()=>{
  const relationship = {view:"model",kind:"relationship",id:"feed"} as const;
  const input = {...doc,erd:{views:[{id:"model",notation:"barker",entityIds:["meter","empty"],relationships:[
    {id:"feed",name:"Records",from:{entityId:"meter",cardinality:"1"},to:{entityId:"empty",cardinality:"0..n"},
      provenance:[{label:"Model dictionary"}]},
  ]}]}};
  const evidence = {...sample,bindings:[{...sample.bindings[0]!,owner:relationship}]};
  const {html} = renderCitationsBlock(input,relationship,{evidence});
  expect(html).toMatch(/Model dictionary.*normalized/);
  expect(html).not.toContain("Handoff");
  expect(()=>renderCitationsBlock(input,{...relationship,view:"lineage"})).toThrow(/owner/);
});
