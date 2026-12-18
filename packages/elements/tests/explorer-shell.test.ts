import { expect, it } from "vitest";
import { digestOfPreimage } from "@sentropic/diagram-canvas/explorer-bridge";
import { prepareExplorerShell, renderExplorerPage } from "../src/explorer-static/index.js";

const doc = {
  $contract:"ontology-explorer@1",id:"fixture",title:"Measurements",
  entities:Array.from({length:55},(_,i)=>({id:"e"+i,label:"Café "+i,bandId:"inner",searchTerms:["signal"],
    attributes:i ? [] : Array.from({length:44},(_,j)=>({id:"a"+j,name:"Reading "+(j+1)}))})),
  lineage:{lanes:[5,8,6,4].map(n=>({id:"l"+n,levelId:n,label:"Tier "+n,optional:n===8})),
    bands:[{id:"inner",laneId:"l6",parentBandId:"outer",label:"Inner"},
      {id:"outer",laneId:"l6",label:"Outer"}],links:[]},
};
const rows = [{ref:"e0",fromLevel:6,toLevel:4,status:"source-gap",sourceRef:"Survey"}];
const gaps = rows.map(g=>({...g,id:digestOfPreimage(g)}));
const contract = {name:"example",version:"1.1.0",gapsSha256:digestOfPreimage(gaps)};
const options = {gaps:{contract,gaps},gapManifest:{contract,documentSha256:digestOfPreimage(doc)}};

it("keeps the full directory and terminal fields outside collapsed controls",()=>{
  const plan = prepareExplorerShell(doc,{...options,scope:"test",leftCollapsed:true,rightCollapsed:true,query:"CAFE"});
  const {html,js,data} = plan.render();
  expect(plan.matches.total).toBe(55);
  expect(plan.matches.entries).toHaveLength(50);
  expect(plan.tree.entries[0]!.path).toEqual(["Tier 6","Outer","Inner"]);
  expect(plan.figure!.counts.gaps).toBe(1);
  expect(plan.figure!.binding.hiddenRanks).toEqual([1]);
  expect(plan.alternate!.binding.hiddenRanks).toEqual([]);
  expect(html).toContain("Tier 6 ↔ Tier 4 · Survey");
  expect(html).toContain("Reading 44</th>");
  expect(html.match(/<article>/g)).toHaveLength(55);
  expect(html.match(/<details class="rail \w+">/g)).toHaveLength(2);
  expect(html).not.toMatch(/aria-expanded|<script/);
  expect(js+data).toBe("");
});
it("binds translations to operations and the prepared key without translating authored text",()=>{
  const fr = prepareExplorerShell(doc,{...options,locale:"fr",control:true,query:"signal"});
  const en = prepareExplorerShell(doc,{...options,control:true});
  expect(fr.revision).not.toBe(en.revision);
  expect(fr.matches.total).toBe(55);
  expect(fr.figure!.svg).toContain("+33 de plus");
  expect(fr.figure!.svg).toContain("Source manquante");
  expect(fr.render().html).toContain("Fiches complètes");
  expect(fr.render().html).not.toMatch(/href=|role="button"|<script|Missing source|Ungrouped/);
  expect(()=>renderExplorerPage([fr.part,en.part])).toThrow(/distinct/);
  expect(()=>prepareExplorerShell(doc,{selection:{entityId:"none"}})).toThrow(/Unknown/);
});
it("keeps non-entity descriptions beside the original band, field and link",()=>{
  const note = (title:string)=>({described:true,title,truncated:false,properties:[]});
  const plan = prepareExplorerShell({...doc,entities:doc.entities.slice(0,2),
    lineage:{...doc.lineage,links:[{id:"rel",fromId:"e0",toId:"e1"}]},
    hover:{"lineage:attribute:a0":note("Calibration notes"),
      "lineage:band:inner":note("Band notes"),"lineage:link:rel":note("Connection details")}});
  expect(plan.part.ledger).toContain("Connection details");
  expect(plan.part.html).toMatch(/Inner \(2\)<\/strong><div class="hover"><strong>Band notes/);
  expect(plan.part.html).toMatch(/Reading 1<div class="hover"><strong>Calibration notes/);
});

it("escapes hostile text and degrades missing lineage without a false switch",()=>{
  const page = prepareExplorerShell({...doc,lineage:undefined,entities:[{id:"a",label:"</style><script>"}]},
    {query:"</style><script>"}).render();
  expect(page.html).not.toMatch(/<script|href="#[^"]*-levels"|<svg|type="radio"/);
  expect(page.html).toContain("No lineage drawing available");
  expect(page.html).toContain("&lt;script&gt;");
});
