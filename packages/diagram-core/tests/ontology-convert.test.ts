import { generateExplorerFixture } from "./ontology-seed.js";
import { expect, it } from "vitest";
import {
  isWorkerDefault, m3ProfileRegistry, retainLineage, shippedExecutorBindings, allProfilesRegistry, validateDocument,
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

it("prunes invalid ERD members, owners and undersized rows before resolving geometry and hover", () => {
  const from = {entityId:"10",cardinality:"1"}, to = {...from,entityId:"2"};
  const relationship = {id:"r",name:"R",from,to};
  const spec = {id:"s",supertypeId:"10",subtypeIds:["2","missing","2"]};
  const arc = {id:"a",entityId:"10",relationshipIds:["r","missing","r","r2","broken"]};
  const result = convertOntologyExplorer({...tiny,erd:{views:[{
    id:"v",notation:"barker",entityIds:["10","2"],
    relationships:[relationship,{...relationship,id:"r2"},{...relationship,id:"broken",to:{...to,entityId:"absent"}}],
    specialisations:[{...spec,id:"empty",subtypeIds:["10"]},spec,{...spec,id:"orphan",supertypeId:"absent"}],
    exclusiveArcs:[{...arc,id:"short",relationshipIds:["r","r"]},arc],
    geometry:{entities:{missing:{x:0,y:0,w:1,h:1}},relationships:{broken:{}}},
  }]},hover:{"v:relationship:broken":description}});
  const view = result.document!.erd!.views[0]!;
  expect(view.specialisations?.map(s => s.subtypeIds)).toEqual([["2"]]);
  expect(view.exclusiveArcs?.map(a => a.relationshipIds)).toEqual([["r","r2"]]);
  expect(view.relationships?.map(r => r.id)).toEqual(["r","r2"]);
  expect(view.geometry).toEqual({entities:{},relationships:{}});
  expect(result.document!.hover).toEqual({});
  expect(result.sourcePaths["/erd/views/0/specialisations/0"]).toBe("/erd/views/0/specialisations/1");
  for (const list of ["specialisations/1/subtypeIds","exclusiveArcs/1/relationshipIds"]) {
    expect(result.diagnostics.map(d => [d.code,d.path])).toEqual(expect.arrayContaining([
      ["contract-dangling-ref","/erd/views/0/"+list+"/1"],["duplicate-id","/erd/views/0/"+list+"/2"],
    ]));
  }
});

function bound(input:unknown, rows:unknown[]) {
  const header = {...contract,gapsSha256:digestOfPreimage(rows)};
  return joinExplorerGaps(convertOntologyExplorer(input,{recover:true}),{contract:header,gaps:rows},
    {documentSha256:digestOfPreimage(input),contract:header});
}

it("keeps bound entity and link gaps through unrelated source warnings", () => {
  const doc = {...tiny,entities:[{...tiny.entities[0],slideRefs:[{label:"Plan",href:"file:///blocked"}]},tiny.entities[1]]};
  const join = bound(doc,gaps);
  expect(join.diagnostics).toEqual([]);
  expect(join.entities["10"]).toEqual(gaps.slice(0,3));
  expect(join.links.r).toEqual(gaps.slice(3));
  expect(join.manifest?.documentSha256).toBe(digestOfPreimage(doc));
});

it("joins standalone entity gaps and diagnoses each unavailable link at its own pointer", () => {
  const {lineage, ...solo} = tiny;
  const join = bound(solo,[...gaps,{...gaps[3],id:"other",ref:"unknown"}]);
  expect(join.entities["10"]).toEqual(gaps.slice(0,3));
  expect(join.diagnostics.map(d => [d.code,d.path])).toEqual([["bad-gap","/gaps/3/ref"],["bad-gap","/gaps/4/ref"]]);
});

it("isolates ambiguous source IDs and omitted rows from independent references", () => {
  const doc = {...tiny,entities:[...tiny.entities,tiny.entities[0],{id:"bad"}]};
  const valid = {...gaps[0],id:"valid",ref:"2",fromLevel:2};
  const join = bound(doc,[gaps[0],{...gaps[1],ref:"bad"},valid]);
  expect(join.entities).toEqual({"2":[valid]});
  expect(join.diagnostics.map(d => d.path)).toEqual(["/gaps/0/ref","/gaps/1/ref"]);
});

it("checks the original digest before isolating malformed companion rows", () => {
  const rows = [{...gaps[0],status:"other"},{...gaps[1],extra:true},gaps[2],gaps[3]];
  const joined = bound(tiny,rows);
  expect(joined.entities["10"]).toEqual([gaps[2]]);
  expect(joined.links.r).toEqual([gaps[3]]);
  expect(joined.diagnostics.map(d => d.path)).toEqual(["/gaps/0/status","/gaps/1/extra"]);
  expect(joinExplorerGaps(convertOntologyExplorer(tiny),{contract,gaps:rows},binding).manifest).toBeUndefined();
});

it("checks one-based entity levels and inclusive link spans without dropping valid siblings", () => {
  const doc = {...tiny,lineage:{...tiny.lineage,lanes:[...tiny.lineage.lanes,{id:"3",label:"Third"}]}};
  const join = bound(doc,[
    {...gaps[0],fromLevel:7,toLevel:7},{...gaps[1],fromLevel:2,toLevel:2},
    {...gaps[2],toLevel:4},{...gaps[3],toLevel:3},
    {...gaps[3],id:"same",fromLevel:2}, {...gaps[0],id:"valid"},
  ]);
  expect(join.diagnostics.map(d => [d.code,d.path])).toEqual([
    ["bad-gap","/gaps/0/fromLevel"],["bad-gap","/gaps/1/fromLevel"],
    ["bad-gap","/gaps/2/toLevel"],["bad-gap","/gaps/3/toLevel"],
  ]);
  expect(join.links.r?.map(g => g.id)).toEqual(["same"]);
  expect(join.entities["10"]?.map(g => g.id)).toEqual(["valid"]);
});

it("accepts either entity endpoint of a producer 6→4 gap and preserves authored order", () => {
  const doc = {...tiny,lineage:{...tiny.lineage,lanes:[
    {...tiny.lineage.lanes[0],levelId:4},{id:"extra",label:"Extra",levelId:8,optional:true},
    {...tiny.lineage.lanes[1],levelId:6},
  ]}};
  const atEnd = {...gaps[0],fromLevel:6,toLevel:4};
  const atStart = {...atEnd,id:"start",ref:"2"};
  const reversed = {...atEnd,id:"reversed",fromLevel:4,toLevel:6};
  const join = bound(doc,[atEnd,atStart,reversed,
    {...atEnd,id:"unrelated",toLevel:8},{...atEnd,id:"missing",fromLevel:9}]);
  expect(join.entities).toEqual({"10":[atEnd,reversed],"2":[atStart]});
  expect(join.diagnostics.map(d=>[d.code,d.path])).toEqual([
    ["bad-gap","/gaps/3/fromLevel"],["bad-gap","/gaps/4/fromLevel"],
  ]);
});

it("joins by stable level ID across a hidden layer and tests link spans in display order", () => {
  const { document, companion, manifest } = generateExplorerFixture(42,true);
  const source = convertOntologyExplorer(document);
  expect(source.diagnostics).toEqual([]);
  expect(source.inspector).toHaveLength(1061);
  expect(source.document?.lineage?.links).toHaveLength(1100);
  expect(source.document?.lineage?.lanes.map(l => l.levelId)).toEqual([1,2,3,4,5,8,6,7]);
  const join = joinExplorerGaps(source,companion,manifest);
  expect(join.diagnostics).toEqual([]);
  expect(Object.values(join.entities).flat()).toHaveLength(214);
  expect(join.entities.x1).toMatchObject([{fromLevel:8,toLevel:6,status:"source-gap"}]);

  const doc = {...tiny,lineage:{...tiny.lineage,lanes:[
    {...tiny.lineage.lanes[0],levelId:5},{id:"extra",label:"Extra",levelId:80,optional:true},
    {...tiny.lineage.lanes[1],levelId:6},
  ]}};
  const row = {...gaps[3],fromLevel:80,toLevel:6};
  const result = bound(doc,[row,{...row,id:"wrong",toLevel:2}]);
  expect(result.links.r).toEqual([row]);
  expect(result.diagnostics.map(d=>d.path)).toEqual(["/gaps/1/toLevel"]);
  expect(convertOntologyExplorer({ ...tiny, lineage:undefined }).document).toBeUndefined();
  const {lineage,...solo} = tiny;
  expect(bound(solo,[{...row,ref:"10"}]).entities["10"]).toHaveLength(1);
});

it("validates independent lineage trees and refuses an unbound executor", () => {
  const entities = [tiny.entities[0],{...tiny.entities[1],parentId:"10"}];
  const result = retainLineage(convertOntologyExplorer({...tiny,entities}))!;
  expect(result.diagnostics).toEqual([]);
  expect(Object.values(result.semantic.relations).map(r=>r.type))
    .toEqual(["lineage-link","contains","contains","contains","refines"]);
  const registry = allProfilesRegistry;
  expect(isWorkerDefault(m3ProfileRegistry)).toBe(true);
  expect(isWorkerDefault(shippedExecutorBindings)).toBe(true);
  expect(isWorkerDefault(registry)).toBe(false);
  expect(isWorkerDefault({...shippedExecutorBindings})).toBe(false);
  expect(validateDocument(result.semantic,{registry})).not.toHaveLength(0);
  expect(validateDocument(result.semantic,{registry,bindings:shippedExecutorBindings})).toEqual([]);
  const bands = [{...tiny.lineage.bands[0],parentBandId:"10"}];
  const recovered = convertOntologyExplorer({...tiny,lineage:{...tiny.lineage,bands}});
  expect(recovered.inspector[0]?.laneId).toBeUndefined();
  expect(recovered.diagnostics.map(d=>d.code)).toContain("hierarchy-cycle");
});
