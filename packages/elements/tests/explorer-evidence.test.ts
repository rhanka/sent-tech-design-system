import { expect, it } from "vitest";
import { validateExplorerEvidence, type ExplorerEvidence } from "../src/explorer-static/index.js";

const doc = {
  $contract:"ontology-explorer@1",id:"sample",title:"Observations",
  entities:[{id:"a",label:"Tower",provenance:[{}, {label:"Survey"}]}],
};
function sample():ExplorerEvidence {
  return {version:"1.0",sources:[{
    sourceId:"s",originalAvailable:false,displayArtifactId:"copy",citedArtifactId:"original",
    chain:[
      {artifactId:"original",role:"original",linkKind:"file",kind:"text",mediaType:"text/plain",sha256:null,
        byteLength:null,displayLabel:"Register",available:false,locator:null,openHref:"https://example.org"},
      {artifactId:"copy",role:"conversion",linkKind:"file",kind:"html",mediaType:"text/html",sha256:null,
        byteLength:100,displayLabel:"Transcript",available:true,locator:"copy.html",openHref:"https://example.org"},
    ],
  }],citations:[{citationId:"one",sourceId:"s",locatorKey:"shared",locator:{source_file:"survey"},
    citedAnchor:{kind:"text",quote:{exact:"four metres"}},displayAnchor:{kind:"html",section:"Table"},
    evidence:{grounding:"matched-terms",groundingStatus:"normalized"}}],
  bindings:[{owner:{view:"lineage",kind:"entity",id:"a"},section:"provenance",index:1,citationIds:["one"]}]};
}

it("binds the unfiltered position and normalizes unavailable and HTML opens without mutating input",()=>{
  const data = sample();
  const checked = validateExplorerEvidence(doc,data);
  expect(checked.ok && checked.value.sources[0]!.chain.map(a=>a.openHref)).toEqual([null,null]);
  expect(data.sources[0]!.chain[0]!.openHref).toBe("https://example.org");
  data.bindings[0]!.index = 0;
  expect(validateExplorerEvidence(doc,data)).toMatchObject({ok:false,path:"/evidence/bindings/0"});
});

it("refuses invalid attachments atomically, including malformed spans but allowing quote-only anchors",()=>{
  const good = sample();
  const source = good.sources[0]!, citation = good.citations[0]!, binding = good.bindings[0]!;
  const projection = {name:"text",version:"1",artifactSha256:"0".repeat(64)};
  for (const change of [
    {version:"2.0"},{unknown:1},{sources:[source,source]},{citations:[citation,citation]},
    {sources:[{...source,displayArtifactId:"original"}]},{sources:[{...source,citedArtifactId:"gone"}]},
    {sources:[{...source,chain:[...source.chain,source.chain[0]]}]},
    {sources:[{...source,chain:[source.chain[0],{...source.chain[1],locator:"../copy.html"}]}]},
    {citations:[{...citation,sourceId:null}]},{citations:[{...citation,sourceId:"missing"}]},
    {citations:[{...citation,citedAnchor:{kind:"text",span:{start:1,end:0,projection}}}]},
    {citations:[{...citation,citedAnchor:{kind:"text",span:{start:0,end:1}}}]},
    {citations:[{...citation,citedAnchor:{kind:"text",quote:{exact:"x".repeat(16385)}}}]},
    {citations:[{...citation,citedAnchor:{kind:"pdf",page:1}}]},
    {citations:[{...citation,evidence:{grounding:"verified"}}]},
    {citations:[{...citation,evidence:{...citation.evidence,viewer:true}}]},
    {bindings:[binding,binding]},{bindings:[{...binding,citationIds:["one","missing"]}]},
    {bindings:[{...binding,section:"slideRefs"}]},{bindings:[{...binding,index:-1}]},
    ...[{view:"other"},{id:"missing"},{kind:"link"}].map(owner=>({bindings:[{...binding,owner:{...binding.owner,...owner}}]})),
  ]) expect(validateExplorerEvidence(doc,{...good,...change})).toMatchObject({ok:false,path:expect.stringMatching(/^\/evidence/)});
  const getter = {get sources(){throw Error("do not read");}};
  expect(validateExplorerEvidence(doc,getter)).toMatchObject({ok:false,message:"Supply plain JSON evidence."});
});
