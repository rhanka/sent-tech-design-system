import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {expect,it} from "vitest";
import {digestOfPreimage} from "@sentropic/diagram-canvas/explorer-bridge";
import {generateExplorerFixture} from "../../diagram-core/tests/ontology-seed.js";
import {renderExplorerDelivery} from "../src/explorer-static/index.js";

it("binds optional level 8 by ID, including reverse and within-level declarations",()=>{
  const document={$contract:"ontology-explorer@1",id:"example",title:"Survey",
    entities:[5,8,6,4].map(n=>({id:"item"+n,laneId:"l"+n,label:"Item "+n})),
    lineage:{bands:[],lanes:[5,8,6,4].map(n=>({id:"l"+n,levelId:n,label:"Level "+n,optional:n===8})),
      links:[{id:"edge",fromId:"item8",toId:"item6"}]}};
  const gaps=[8,4].map(toLevel=>({ref:"item"+toLevel,fromLevel:toLevel===8 ? 8 : 6,toLevel,status:"partial"}))
    .map(row=>({...row,id:digestOfPreimage(row)}));
  const contract={name:"coverage",version:"1.1.0",gapsSha256:digestOfPreimage(gaps)};
  const settings={gaps:{contract,gaps},gapManifest:{contract,documentSha256:digestOfPreimage(document)}};
  const {html,diagnostics}=renderExplorerDelivery(document,"preview",settings);
  expect(diagnostics).toEqual([]);
  expect(html).toContain("Within Level 8");
  expect(html).toContain("Level 6 ↔ Level 4");
  expect(html).toContain('extra" type="checkbox">');
  expect(html).toContain('"key":"e1","label":"Item 8","haystack":"item 8","tip":false,"base":false,"extra":true');
});

it("keeps hostile text inert and publishes exactly the declared assets",()=>{
  const label='A </script> " [\u2028&\u2029]';
  const document={$contract:"ontology-explorer@1",id:"demo",title:"Survey",
    entities:[{id:"opaque",label,laneId:"l",searchTerms:["Été"]}],
    lineage:{bands:[],lanes:[{id:"l",label:"Survey"}],links:[]}};
  for(const mode of ["preview","module"] as const) {
    const page=renderExplorerDelivery(document,mode);
    const data=page.html.match(/<script type="application\/json">([\s\S]*?)<\/script>/)![1]!;
    expect(data).not.toMatch(/[<>&\u2028\u2029]|opaque/);
    expect(JSON.parse(data).records[0].label).toBe(label);
    expect(page.assets.map(({name,integrity})=>({name,integrity}))).toEqual(page.manifest.assets);
    expect(page.assets).toHaveLength(mode==="preview"?0:2);
  }
});

it("measures the complete seeded overview, rich, prepared states and incident level slices",()=>{
  const out=process.env.EXPLORER_SERIES;
  const series:{name:string;entities:number;links:number;gaps:number;raw:number;gzip9:number;sha256:string}[]=[];
  function emit(name:string,fixture:ReturnType<typeof generateExplorerFixture>,headerOnly=true) {
    const {document,companion:gaps,manifest:gapManifest}=fixture;
    const {html,manifest,diagnostics}=renderExplorerDelivery(document,"preview",{headerOnly,gaps,gapManifest});
    const {parts}=manifest;
    expect(diagnostics).toEqual([]);
    expect(parts.html.raw).toBeLessThanOrEqual(16*1024*1024);
    expect(parts.css.raw).toBeLessThanOrEqual(16384);
    expect(html.match(/<article>/g)).toHaveLength(document.entities.length);
    expect(html.match(/<th scope="row">/g)).toHaveLength(document.entities.reduce((n,e)=>n+(e.attributes?.length??0),0));
    series.push({name,entities:document.entities.length,links:document.lineage!.links.length,gaps:gaps.gaps.length,...parts.html});
    if(out) {
      writeFileSync(join(out,name+".html"),html);
      writeFileSync(join(out,name+".json"),JSON.stringify(manifest,null,2));
    }
  }
  emit("overview",generateExplorerFixture(42));
  emit("rich",generateExplorerFixture(42),false);
  emit("optional",generateExplorerFixture(42,true));
  // Include all incident edges and their endpoints. Keep IDs and lane order,
  // recomputing both producer digests for each standalone synthetic revision.
  for(let i=0;i<7;i++) {
    const fixture=generateExplorerFixture(42);
    const {document,companion,manifest}=fixture;
    const lineage=document.lineage!;
    const ids=new Set(document.entities.filter(e=>e.bandId==="b"+i).map(e=>e.id));
    lineage.links=lineage.links.filter(l=>ids.has(l.fromId)||ids.has(l.toId));
    for(const l of lineage.links) {ids.add(l.fromId);ids.add(l.toId);}
    document.entities=document.entities.filter(e=>ids.has(e.id));
    companion.gaps=companion.gaps.filter(row=>ids.has(row.ref));
    companion.contract.gapsSha256=digestOfPreimage(companion.gaps);
    manifest.documentSha256=digestOfPreimage(document);
    emit("level-"+(i+1),fixture);
  }
  if(out) writeFileSync(join(out,"series.json"),JSON.stringify(series,null,2));
},120000);
