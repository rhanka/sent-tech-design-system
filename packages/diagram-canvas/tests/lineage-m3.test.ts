import { expect, it } from "vitest";
import { convertOntologyExplorer, digestOfPreimage, joinExplorerGaps } from "@sentropic/diagram-core";
import { generateExplorerFixture } from "../../diagram-core/tests/ontology-seed.js";
import { buildLineageModel, layoutLineage, lineageBytes, lineageOperations, prepareLineageFigure,
  writeLineageSvg } from "../src/presentation/index.js";
import { channelCapacity } from "../src/layout/channels.js";
import { checkRouteSpacing } from "../src/layout/routeSpacing.js";

const lanes = [1,2,3,4,5,6].map(id=>({id:String(id),label:"Level "+id}));
const bands = [
  {id:"inner",label:"Inside",laneId:"1",parentBandId:"outer"},
  {id:"outer",label:"Outside",laneId:"1"},
];
const entities = [
  {id:"a",label:"Alpha",bandId:"inner",attributes:[{id:"f",name:"Value"}]},
  {id:"b",label:"Beta",laneId:"2",parentId:"a"},
  {id:"c",label:"Gamma",laneId:"6"},
  {id:"d",label:"Delta",laneId:"1"},
];
function read(links:unknown[]) {
  const source = convertOntologyExplorer({$contract:"ontology-explorer@1",id:"d",title:"Example",
    entities,lineage:{lanes,bands,links}});
  expect(source.document).toBeDefined();
  return source;
}
const link = {id:"edge",fromId:"a",toId:"c",family:"flow",match:"partial",toRemove:true};

it("conserves both producer scales with deterministic groups, measured corridors and no collisions",()=>{
  for (const optional of [false,true]) {
    const {document,companion,manifest} = generateExplorerFixture(42,optional);
    const source = convertOntologyExplorer(document);
    const joined = joinExplorerGaps(source,companion,manifest);
    const collapsedBands = document.lineage!.bands.map(b=>b.id);
    for (const shownLevels of optional ? [[],[8]] : [[]]) {
      for (const fold of [false,true]) {
        const inputs = {joined,shownLevels,collapsedBands:fold ? collapsedBands : []};
        const model = buildLineageModel(source,inputs);
        const plan = layoutLineage(model);
        const hidden = optional && !shownLevels.length;
        expect(plan.omitted).toEqual([]);
        expect(plan.conflicts).toEqual([]);
        expect(model.hiddenGaps).toHaveLength(hidden ? 80 : 0);
        expect(model.ledger.filter(r=>r.disposition==="hidden")).toHaveLength(hidden ? 516 : 0);
        expect(model.ledger.filter(r=>r.disposition==="internal")).toHaveLength(fold ? 86 : 0);
        expect(plan.boxes.filter(b=>b.node.kind==="card")).toHaveLength(fold ? 0 : shownLevels.length ? 1061 : 824);
        const members = [...plan.routes.flatMap(r=>r.group.members),...plan.boxes.flatMap(b=>b.node.internal),
          ...model.ledger.filter(r=>r.disposition==="hidden").map(r=>r.id)];
        expect(members.sort()).toEqual(document.lineage!.links.map(l=>l.id).sort());
        expect(plan.gutters.every(g=>g.strips.every(w=>w>=96 && w<=240) &&
          g.strips.reduce((n,w)=>n+channelCapacity(w),0)>=g.demand)).toBe(true);
        const rects = new Map(plan.boxes.map(b=>[b.node.key,b]));
        expect(checkRouteSpacing({rects,routes:plan.routes}).conflicts).toEqual([]);
        for (const [i,b] of plan.boxes.entries()) {
          const overlap = plan.boxes.slice(0,i).find(a=>a.x<b.x+b.width && a.x+a.width>b.x &&
            a.y<b.y+b.height && a.y+a.height>b.y);
          expect(overlap).toBeUndefined();
        }
        if (fold) {
          const repeat = buildLineageModel(source,{...inputs,collapsedBands:[...collapsedBands].reverse()});
          expect(repeat.ledger).toEqual(model.ledger);
          expect(repeat.columns).toEqual(model.columns);
        }
      }
    }
  }
});

it("projects refinement before membership, preserves original distances and separates ports and paint",()=>{
  const source = read([link,{...link,id:"clone"},{...link,id:"field",fromAttributeId:"f"},
    {...link,id:"in",toId:"b"},{...link,id:"changed",fromId:"b"},
    {...link,id:"back",fromId:"c",toId:"a"},{...link,id:"loop",toId:"a"},
    {...link,id:"other",match:"candidate"},{...link,id:"family",family:"same-as"},
    {...link,id:"keep",toRemove:false}]);
  const expanded = layoutLineage(buildLineageModel(source));
  expect(expanded.boxes.slice(0,6).map(b=>b.node.label)).toEqual(["Level 1","Outside","Inside","Alpha","Ungrouped","Delta"]);
  expect(expanded.routes.find(r=>r.group.from.port==="f")!.points[0]!.y).toBe(expanded.boxes[3]!.y+48);
  expect(expanded.routes.find(r=>r.group.link.id==="loop")!.points).toHaveLength(4);
  expect(expanded.conflicts).toEqual([]);
  const folded = buildLineageModel(source,{collapsedEntities:["a"],collapsedBands:["inner","outer"]});
  const outer = folded.columns[0]!.children[0]!;
  expect(outer.members).toEqual(["a","b"]);
  expect(outer.internal).toEqual(["in","loop"]);
  expect(folded.groups.map(g=>g.members)).toEqual([["edge","clone","field","changed"],["back"],["other"],["family"],["keep"]]);
  expect(folded.groups[0]!.from).toEqual({key:outer.key,port:""});
  expect(layoutLineage(folded).omitted).toEqual([]);
});

it("exhausts distance, family, match, review and positive evidence without changing distance ink",()=>{
  const families = ["attribute","concept","data-model","flow","same-as",undefined];
  const matches = ["exact","partial","interpreted","candidate","conditional","unclassified"];
  const links = ["a","b","c"].flatMap(toId=>families.flatMap(family=>matches.flatMap(match=>
    [false,true].flatMap(toRemove=>[false,true].map(gap=>({toId,family,match,toRemove,gap}))))));
  const source = read(links.map(({toId,family,match,toRemove},i)=>({id:"l"+i,fromId:"a",toId,match,toRemove,...family ? {family} : {}})));
  const gaps = links.flatMap(({gap,toId},i)=>gap ? [{id:"g"+i,ref:"l"+i,fromLevel:1,
    toLevel:toId==="a" ? 1 : toId==="b" ? 2 : 6,status:"not-covered"}] : []);
  const contract = {name:"tests",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
  const joined = joinExplorerGaps(source,{contract,gaps},{contract,documentSha256:source.documentSha256});
  expect(joined.diagnostics).toEqual([]);
  const layout = layoutLineage(buildLineageModel(source,{joined}));
  expect(layout.routes).toHaveLength(links.length);
  expect(layout.conflicts).toEqual([]);
  const {ops} = lineageOperations(layout);
  links.forEach(({toId,match,family,toRemove,gap},i)=>{
    const group = ops.filter(o=>o.owner==="route-"+(i+1));
    const shaft = group.find(o=>o.kind==="path")!;
    if (shaft.kind!=="path") throw Error("Missing shaft");
    expect(shaft.stroke.includes("interactive")).toBe(toId==="b");
    expect(shaft.dash).toBe(match==="interpreted" ? "8 6" : ["partial","candidate","conditional"].includes(match) ? "2 5" : "");
    expect(group.some(o=>o.kind==="path" && o.fill!=="none")).toBe(family==="flow");
    expect(group.some(o=>o.kind==="text" && o.text==="×")).toBe(toRemove);
    expect(group.some(o=>o.kind==="text" && o.text==="Gap")).toBe(gap && toId!=="a");
    expect(group.some(o=>o.kind==="text" && o.text.includes("Not covered"))).toBe(gap && toId==="a");
  });
});

it("cuts contiguous runs once in traversal order, keeps both ticks dotted spans and the unresolved ledger",()=>{
  const source = read([{...link,fromId:"c",toId:"a"},{...link,id:"stub",toId:"gone"},
    {...link,id:"lost",fromId:"gone",toId:"gone"}]);
  const plan = prepareLineageFigure(source,{omissions:[[4,3,1]]},{scope:"example"});
  expect(plan.counts).toMatchObject({drawn:1,unresolved:2,conflicts:0,unrouted:0});
  expect(plan.svg.match(/>Gap</g)).toHaveLength(2);
  expect(plan.svg).toContain("Unresolved");
  expect(plan.stream.ops.filter(o=>o.kind==="path" && o.stroke.includes("error") && o.dash==="2 5")).toHaveLength(4);
  expect(writeLineageSvg({...JSON.parse(plan.paintBytes),hits:JSON.parse(plan.hitBytes)},"example")).toBe(plan.svg);
  expect(Object.isFrozen(plan.stream.ops[0])).toBe(true);
  expect(lineageBytes([{...plan.stream.hits[0],owners:["changed"]},...plan.stream.hits.slice(1)])).not.toBe(plan.hitBytes);
});

it("refuses lossy serialization before invoking user code",()=>{
  let calls = 0;
  const cyclic:unknown[] = [];
  cyclic.push(cyclic);
  for (const invalid of [new Map(),new Set(),new Date(),Object.create(null),cyclic,[,],Object.assign([],{x:1}),
    {get field(){calls++;return 1;}},Object.defineProperty({},"x",{value:1}),{[Symbol()]:1},{toJSON(){calls++;}},
    1n,Infinity,NaN,undefined,()=>0]) expect(()=>lineageBytes({invalid})).toThrow();
  expect(calls).toBe(0);
  expect(lineageBytes([-0])).toBe("[0]");
});
