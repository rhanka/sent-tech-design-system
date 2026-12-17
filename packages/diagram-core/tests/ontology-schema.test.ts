import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { expect, it } from "vitest";
import explorer from "../schemas/ontology-explorer-1.json" with { type: "json" };
import companion from "../schemas/ontology-gaps-1.json" with { type: "json" };
import { digestOfPreimage } from "../src/sha256.js";
import { readCompanion, readDocument } from "../src/ontology/shape.js";

it("publishes reproducible schema digests and generated types", () => {
  execFileSync(process.execPath,["scripts/generate-ontology.mjs","--check"]);
  for (const [name,schema] of [["explorer",explorer],["gaps",companion]] as const)
    expect(readFileSync("schemas/ontology-"+name+"-1.sha256","utf8")).toBe(digestOfPreimage(schema)+"\n");
});

const end = { entityId:"10", cardinality:"1" };
const doc = {
  $contract:"ontology-explorer@1", id:"example", title:"Échantillon", generatedAt:"2024-02-29T00:00:00Z",
  entities:[{ id:"10", label:"Mesure", provenance:[{label:"Source",href:"#local"}], slideRefs:[{label:"Plan"}],
    attributes:[{id:"x",name:"Groupe",kind:"group",attributes:[{id:"a",name:"温度"}]}] }],
  lineage:{ lanes:[{id:"l",label:"Niveau"}], bands:[], links:[] },
  erd:{views:[{ id:"v",notation:"barker",entityIds:["10"], relationships:[{ id:"r",name:"R",from:end,to:end }],
    geometry:{ entities:{"10":{x:1,y:2,w:3,h:4}}, relationships:{r:{points:[{x:0,y:0},{x:1,y:1}]}}} }]},
  hover:{"lineage:entity:10":{described:true,title:"Mesure",properties:[],truncated:false}},
};
const sidecar = {
  contract:{name:"example",version:"1.0.0",gapsSha256:"0".repeat(64)},
  gaps:[{id:"g",ref:"10",fromLevel:1,toLevel:1,status:"n-a"}],
};
// Each mutation enters the named definition through its actual parent.
const cases: Record<string,[string,unknown]> = {
  id:["entities/0/id","a:b"], href:["entities/0/provenance/0/href","file:///blocked"],
  provenanceRef:["entities/0/provenance/0/detail",true], documentRef:["entities/0/slideRefs/0/locator",42],
  attribute:["entities/0/attributes/0/attributes/0/kind","group"], entity:["entities/0/label",""],
  lineage:["lineage/lanes",[]], rect:["erd/views/0/geometry/entities/10/w",0],
  point:["erd/views/0/geometry/relationships/r/points/0/x","0"],
  erdEnd:["erd/views/0/relationships/0/from/cardinality","*"], erd:["erd/views/0/notation","unknown"],
  hoverPayload:["hover/lineage:entity:10/truncated",null], gapHeader:["contract/version","2.0.0"],
  gap:["gaps/0/status","gap"],
};
it("exercises each definition with a positive and negative through both validators", () => {
  const ajv = new Ajv2020({strictRequired:false,strictTypes:false});
  ajv.addFormat("date-time",s => Number.isFinite(Date.parse(s)));
  for (const schema of [explorer,companion]) {
    const check = ajv.compile(schema);
    const good = schema === explorer ? doc : sidecar;
    const read = (v:unknown) => schema === explorer ? readDocument(v,{}) : readCompanion(v);
    expect(check(good)).toBe(true);
    expect(read(good).diagnostics).toEqual([]);
    for (const key of Object.keys(schema.$defs)) {
      const [path,bad] = cases[key]!;
      const copy = JSON.parse(JSON.stringify(good));
      const parts = path.split("/");
      const last = parts.pop()!;
      parts.reduce((v,k) => v[k],copy)[last] = bad;
      expect(check(copy),key).toBe(false);
      expect(read(copy).value,key).toBeUndefined();
      expect(read(copy).diagnostics[0]?.path,key).toContain("/"+path.split("/").slice(0,-1).join("/"));
    }
  }
});

it("rejects non-data, cyclic and oversized sources without invoking accessors", () => {
  let called = false;
  const cyclic: unknown[] = [];
  cyclic.push(cyclic);
  for (const bad of [cyclic,new Map(),new Date(),[,,],NaN,undefined,{get x(){called=true;return 1;}}])
    expect(readDocument({...doc,meta:{bad}},{}).value).toBeUndefined();
  expect(called).toBe(false);
  const size = Buffer.byteLength(JSON.stringify(doc));
  expect(readDocument(doc,{maxBytes:size}).value).toBeDefined();
  expect(readDocument(doc,{maxBytes:size-1}).diagnostics[0]?.code).toBe("limit-exceeded");
  expect(readDocument({...doc,generatedAt:"2025-02-29T00:00:00Z"},{}).value).toBeUndefined();
});
