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

// Date.parse alone rolls a non-leap February 29 over to March.
function dateTime(s:string) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(s)) return false;
  const day = s.slice(0,10);
  return Number.isFinite(Date.parse(s)) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10) === day;
}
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
  ajv.addFormat("date-time",dateTime);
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

it("publishes the same text restrictions that both strict readers apply", () => {
  const ajv = new Ajv2020({strictRequired:false,strictTypes:false});
  ajv.addFormat("date-time",dateTime);
  const documentValid = ajv.compile(explorer), companionValid = ajv.compile(companion);
  for (const char of ["\u0001","\u000b","\u001f","\ufffe","\uffff","\t","\n","\r","🙂"]) {
    const valid = ["\t","\n","\r","🙂"].includes(char);
    const text = "Example"+char;
    const input = {...doc,entities:[{...doc.entities[0],label:text}]};
    const gaps = {...sidecar,gaps:[{...sidecar.gaps[0],sourceRef:text}]};
    expect.soft(documentValid(input)).toBe(valid);
    expect.soft(!!readDocument(input,{}).value).toBe(valid);
    expect.soft(companionValid(gaps)).toBe(valid);
    expect.soft(!!readCompanion(gaps).value).toBe(valid);
  }
  for (const input of [{...doc,title:"bad\ufffe"},{...doc,generatedAt:"2025-02-29T00:00:00Z"}]) {
    expect(documentValid(input)).toBe(false);
    expect(readDocument(input,{}).value).toBeUndefined();
  }
});
