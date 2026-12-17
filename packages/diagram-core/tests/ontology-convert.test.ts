import { generateExplorerFixture } from "./ontology-seed.js";
import { expect, it } from "vitest";
import {
  canonicalBytes, convertOntologyExplorer, digestOfPreimage, explorerLocalId, joinExplorerGaps,
  type WireExplorerDocument, type ExplorerGap,
} from "../src/index.js";

const description = { described:true, title:"Résumé", properties:[], truncated:false };
const tiny = {
  $contract:"ontology-explorer@1", id:"tiny", title:"Échantillon",
  entities:[
    { id:"10",label:"Ten",bandId:"10",attributes:[{id:"f",name:"État"}] },
    { id:"2",label:"Two",laneId:"2",attributes:[{id:"g",name:"Цена",fk:{entityId:"10",attributeId:"f"}}] },
  ],
  lineage:{
    lanes:[{id:"10",label:"Input"},{id:"2",label:"Output"}],
    bands:[{id:"10",label:"Group",laneId:"10"}],
    links:[{id:"r",fromId:"10",toId:"2",toAttributeId:"g"}],
  },
  hover:{"lineage:entity:10":description}, meta:{"2":true,"10":"inert"},
} satisfies WireExplorerDocument;

it("keeps authored arrays, defaults once, records the exact source and separates opaque names", () => {
  const result = convertOntologyExplorer(tiny);
  expect(result.diagnostics).toEqual([]);
  expect(result.documentSha256).toBe(digestOfPreimage(tiny));
  expect(result.document?.lineage?.links[0]).toEqual({...tiny.lineage.links[0],match:"unclassified",toRemove:false});
  expect(result.inspector.map(row => row.laneId)).toEqual(["10","2"]);
  expect(result.document?.entities[0]?.attributes[0]).toMatchObject({kind:"attribute",pk:false,uk:false,nullable:true,fk:null});
  expect(result.document?.entities[1]?.attributes[0]?.fk).toEqual({entityId:"10",attributeId:"f"});
  expect(result.document?.meta).toEqual(tiny.meta);
  expect(tiny.lineage.links[0]).not.toHaveProperty("match");
  expect(explorerLocalId(["a.b","c","entity","d"])).not.toBe(explorerLocalId(["a","b.c","entity","d"]));
  expect(explorerLocalId(["a","v","entity","10"])).not.toBe(explorerLocalId(["a","v","band","10"]));
  const reverse = (v:unknown):unknown => Array.isArray(v) ? v.map(reverse) : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v).reverse().map(([k,item]) => [k,reverse(item)])) : v;
  expect(canonicalBytes(convertOntologyExplorer(reverse(tiny)))).toBe(canonicalBytes(result));
  expect(convertOntologyExplorer({...tiny,entities:[...tiny.entities].reverse()}).documentSha256).not.toBe(result.documentSha256);
  expect(convertOntologyExplorer({...tiny,$contract:"ontology-explorer@2"}).diagnostics[0]?.code).toBe("unknown-contract-major");
});

it("keeps original pointers after filtering and resolves attributes only within their owner and view", () => {
  const result = convertOntologyExplorer({...tiny,
    entities:[tiny.entities[0],tiny.entities[0],{...tiny.entities[1],parentId:"2",attributes:[
      {id:"f",name:"Other",fk:{entityId:"10",attributeId:"x"}},{id:"f",name:"Duplicate"}]}],
    hover:{"lineage:attribute:f":description,"v:attribute:f":description,"lineage:entity:10":{...description,title:"é".repeat(1100)}},
    erd:{views:[{id:"v",notation:"barker",entityIds:["2"],frames:[{id:"m",label:"Frame",entityIds:["10"]}],
      geometry:{entities:{"not/a~key":{x:0,y:1,w:2,h:3}}}}]},
  });
  expect(result.sourcePaths["/entities/1/attributes/0"]).toBe("/entities/2/attributes/0");
  expect(result.document?.hover).toHaveProperty("v:attribute:f");
  expect(result.document?.hover).not.toHaveProperty("lineage:attribute:f");
  expect(result.document?.erd?.views[0]?.modelLevel).toBe("logical");
  expect(result.diagnostics.map(d => [d.code,d.path])).toEqual(expect.arrayContaining([
    ["duplicate-id","/entities/1"],["hierarchy-cycle","/entities/2/parentId"],
    ["duplicate-id","/entities/2/attributes/1"],["ownership-conflict","/entities/2/attributes/0/fk"],
    ["ownership-conflict","/lineage/links/0/toAttributeId"],["ambiguous-hover","/hover/lineage:attribute:f"],
    ["contract-hover-oversize","/hover/lineage:entity:10"],["contract-dangling-ref","/erd/views/0/frames/0/entityIds/0"],
    ["contract-dangling-ref","/erd/views/0/geometry/entities/not~1a~0key"],
  ]));
  expect(result.diagnostics.every(d => !d.message.includes("not/a~key"))).toBe(true);
});

it("checks view-local hover, ambiguous view names, missing ends and malformed recursion", () => {
  const view = {id:"v",notation:"crows-foot",entityIds:["10"]};
  const result = convertOntologyExplorer({...tiny,erd:{views:[view,view]},
    lineage:{...tiny.lineage,links:[{id:"a",fromId:"absent",toId:"2"}]},
    hover:{"v:entity:10":description,"lineage:link:absent":description,"lineage:band:10":description}});
  expect(Object.keys(result.document!.hover!)).toEqual(["lineage:band:10"]);
  expect(result.diagnostics.map(d => d.code)).toEqual(expect.arrayContaining(["ambiguous-hover","dangling-end","contract-dangling-ref"]));
  expect(convertOntologyExplorer({...tiny,entities:[{...tiny.entities[0],attributes:[{id:"x",name:"X",kind:"group"}]}]}).document).toBeUndefined();
});

const gaps: ExplorerGap[] = (["not-covered","partial","source-gap","n-a"] as const).map((status,i) => ({
  id:"gap"+i,ref:i === 3 ? "r" : "10",fromLevel:1,toLevel:i === 2 ? 1 : 2,scope:"Scope "+i,status,
  basis:"Observation",sourceRegistry:"Register",sourceRef:"Sheet 3",
}));
const contract = {name:"observations",version:"1.2.0",gapsSha256:digestOfPreimage(gaps)};
const binding = {documentSha256:digestOfPreimage(tiny),contract};
it("checks both headers, content, membership and source revision before joining", () => {
  const source = convertOntologyExplorer(tiny);
  const sidecar = {contract,gaps};
  const join = joinExplorerGaps(source,sidecar,binding);
  expect(join.diagnostics).toEqual([]);
  expect(join.entities["10"]).toEqual(gaps.slice(0,3));
  expect(join.links.r).toEqual(gaps.slice(3));
  for (const bad of [undefined,{}, {...binding,contract:{...contract,name:"other"}}, {...binding,contract:{...contract,version:"1.1.0"}}])
    expect(joinExplorerGaps(source,sidecar,bad).manifest).toBeUndefined();
  expect(joinExplorerGaps(convertOntologyExplorer({...tiny,title:"New"}),sidecar,binding).manifest).toBeUndefined();
  expect(joinExplorerGaps(source,{contract,gaps:gaps.slice(1)},binding).manifest).toBeUndefined();
  for (const change of [{fromLevel:0},{toLevel:8},{fromLevel:1.5},{status:"unknown"},{scope:42},{extra:true}]) {
    const rows = [{...gaps[0],...change}];
    const header = {...contract,gapsSha256:digestOfPreimage(rows)};
    expect(joinExplorerGaps(source,{contract:header,gaps:rows},{...binding,contract:header}).manifest).toBeUndefined();
  }
  const rows = [...gaps,gaps[0],{...gaps[0],id:"unknown",ref:"Ten"}];
  const header = {...contract,gapsSha256:digestOfPreimage(rows)};
  expect(joinExplorerGaps(source,{contract:header,gaps:rows},{...binding,contract:header}).diagnostics.map(d => d.path))
    .toEqual(["/gaps/4/id","/gaps/5/ref"]);
});

it("preserves seeded producer counts, many scopes per element and deterministic digests", () => {
  const { document, companion, manifest } = generateExplorerFixture(42);
  expect(generateExplorerFixture(42).manifest).toEqual(manifest);
  const converted = convertOntologyExplorer(document);
  expect(converted.diagnostics).toEqual([]);
  expect(converted.inspector).toHaveLength(824);
  expect(converted.document?.lineage?.links).toHaveLength(584);
  expect(converted.document?.lineage?.lanes).toHaveLength(7);
  const join = joinExplorerGaps(converted,companion,manifest);
  expect(join.diagnostics).toEqual([]);
  expect(new Set(join.entities.e0?.map(g => g.scope)).size).toBe(16);
  expect(Object.values(join.entities).flat()).toHaveLength(134);
});
