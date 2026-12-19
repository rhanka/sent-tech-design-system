import { digestOfPreimage } from "@sentropic/diagram-canvas/explorer-bridge";
import { describe, expect, it } from "vitest";
import { prepareExplorer, renderEntityCard, renderHoverCard } from "../src/explorer-static/index.js";
import { readLineage } from "../src/explorer-static/read.js";
import { hoverPayloadBytes } from "@sentropic/diagram-canvas";

const payload = { described: true, truncated: false, title: 'A "sample" 🙂', properties: [], provenance: "Review" };
const entities = [{ id:"a.1", label:"First", bandId:"b" }, { id:"a", label:"Last", laneId:"l3" }];
const lineage = {
  lanes: [1,2,3].map(i => ({id:"l"+i,label:"Level "+i})),
  bands: [{id:"b",laneId:"l1",label:"Group"}],
  links: [{id:"r",fromId:"a.1",toId:"a"}],
};
const doc = { $contract:"ontology-explorer@1",id:"d",title:"Example",entities,lineage };
describe("static explorer", () => {
  it("allows a standalone described card without a figure or rail", () => {
    const {html,diagnostics} = renderEntityCard({
      $contract:doc.$contract, id:"solo", title:"Single", entities:[entities[0]],
      hover:{"lineage:entity:a.1":payload},
    },"a.1");
    expect(diagnostics).toEqual([]);
    expect(html).toContain("var(--st-semantic-border-subtle, #64748b)");
    expect(html).toContain("<summary>Description</summary>");
    expect(html).not.toMatch(/<aside|Empty level|<script/);
  });
  it("trims whole code points and keeps the supplied flag and provenance", () => {
    const room = 2048 - hoverPayloadBytes({...payload,excerpt:""});
    const exact = {...payload,excerpt:"é".repeat(Math.floor(room/2))+"a".repeat(room%2)};
    expect(hoverPayloadBytes(exact)).toBe(2048);
    expect(renderHoverCard(exact).diagnostics).toEqual([]);
    expect(renderHoverCard({...exact,excerpt:exact.excerpt+"a"}).diagnostics).toHaveLength(1);
    const more = renderHoverCard({...exact,excerpt:exact.excerpt+"🙂"});
    expect(more.html).toContain(exact.excerpt+"…");
    expect(more.html).toContain("Review");
    expect(renderHoverCard({...payload,truncated:true}).html).toContain("truncated");
    expect(renderHoverCard({...payload,provenance:"x".repeat(3000)}).html).toBe("");
  });
  it("leaves no description for absent, false or invalid entries", () => {
    for (const v of [undefined,{described:false}]) expect(renderHoverCard(v)).toEqual({html:"",diagnostics:[]});
    for (const title of ["<img src=x>","\ud800","entity:1","occurrence:x","01ARZ3NDEKTSV4RRFFQ69G5FAV",
      "123e4567-e89b-12d3-a456-426614174000",""]) {
      expect(renderHoverCard({...payload,title}).html).toBe("");
    }
    for (const properties of [[null],Array(13).fill({label:"A",value:"B"})])
      expect(renderHoverCard({...payload,properties}).diagnostics).toHaveLength(1);
    expect(renderHoverCard({...payload,title:"A & B < 4"}).html).toContain("A &amp; B &lt; 4");
  });
  it("keeps empty levels, defaults, ungrouped and unresolved rows distinct from omissions", () => {
    const model = readLineage(doc);
    expect(model.columns).toHaveLength(3);
    expect(model.links[0]?.direct).toMatchObject({match:"unclassified",remove:false,gaps:[]});
    expect(model.records[0]?.rank).toBe(0);
    const bad = prepareExplorer({...doc,entities:[entities[0],{id:"x", label:"Other",laneId:"unknown"}]});
    expect(bad.svg).toContain("Unresolved");
    expect(bad.render().html).toContain("Other");
    expect(bad.render().html).toContain("Empty level");
    expect(bad.svg).not.toContain(">Gap<");
    expect(prepareExplorer({...doc,$contract:"ontology-explorer@2"}).render().html).toContain("Cannot read");
  });
  it("never drops nested fields on the text path or consumes supplied geometry", () => {
    const deep = { id:"x",name:"Inner",kind:"group",attributes:[{id:"y",name:"Leaf"}] };
    const result = prepareExplorer({...doc,lineage:{...lineage,geometry:{}},entities:[
      {...entities[0],attributes:[{id:"g",name:"Group",kind:"group",attributes:[deep]}]},entities[1]]});
    expect(result.warnings).toHaveLength(2);
    expect(result.render().html).toContain('scope="row">Leaf');
    expect(renderEntityCard(doc,"a.1",{rail:true}).html).toContain("<aside>");
  });
  it("reports the authored link path after skipping a duplicate", () => {
    const links = Array.from({length:12}, (_,i) => ({ ...lineage.links[0], id:"r"+(i === 1 ? 0 : i) }));
    const plan = prepareExplorer({...doc,lineage:{...lineage,links}});
    expect(plan.warnings[0]).toMatchObject({path:"/lineage/links/1",message:expect.stringContaining("Row omitted")});
    const warnings = plan.warnings.filter(w => w.message.startsWith("Route unavailable"));
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.at(-1)?.path).toBe("/lineage/links/11");
    expect(warnings.map(w => w.path)).toEqual(JSON.parse(plan.geometry).omitted.map((i: number) =>
      "/lineage/links/"+(i ? i+1 : i)));
  });
  it("keeps hostile labels in text and reserves card links for the direct archive", () => {
    const label = "a[b] \" ' </script><script> & \u2028\u2029";
    const plan = prepareExplorer({...doc,entities:[{...entities[0],label},entities[1]]});
    const plain = plan.render();
    const preview = plan.render("preview");
    expect(plain.html).not.toContain("<script");
    expect(plain.html).toContain('href="#lineage-level-1"');
    expect(plain.svg.match(/href="[^"]*"/g)).toEqual(['href="#lineage-e0"','href="#lineage-e1"']);
    expect(preview.svg).toEqual(plan.render("control").svg);
    for (const frame of [preview,plan.render("control")]) {
      expect(frame.html).not.toContain("href=");
      expect(frame.svg.match(/<g role="button" data-key="e\d" [^>]*tabindex="0"/g)).toHaveLength(2);
      expect(frame.html).toContain(frame.svg);
    }
    expect(preview.data).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(preview.data).records[0].label).toBe(label);
    expect(plain.html).toContain(plan.svg);
    expect(() => prepareExplorer(doc,{scope:"bad]"})).toThrow();
  });
});

describe("M2 projection into the m1 drawing", () => {
  it("retains the badge order, mandatory flag and source pointers after a malformed field", () => {
    const attrs = [
      {id:"x",name:"Key",pk:true,uk:true,nullable:false,mandatory:true,keyGroup:"A",keyOrdinal:0,
        fk:{entityId:"a",attributeId:"value"}},
      {id:"y",name:"Optional",fk:{entityId:"a.1",attributeId:"value"}},
    ];
    const input = {...doc,entities:[{...entities[0],attributes:[null,...attrs]},
      {...entities[1],attributes:[{id:"value",name:"Target"}]}]};
    const plan = prepareExplorer(input,{format:"m1"});
    expect(plan.diagnostics).toContainEqual(expect.objectContaining({
      code:"ownership-conflict",source:"contract",severity:"error",path:"/entities/0/attributes/2/fk",
    }));
    expect(plan.render().html).toContain("Key<br>Mandatory");
    expect(plan.render().html).toContain("PK FK UK NN");
    expect(plan.svg).toContain("PK/FK/UK/NN");
    expect(readLineage(input).records[0]?.fields[1]?.badges).toEqual([]);
  });

  it("keeps untrusted map keys out of visible warnings while preserving escaped machine paths", () => {
    const plan = prepareExplorer({...doc,hover:{"secret~/key":payload}});
    expect(plan.diagnostics).toContainEqual(expect.objectContaining({path:"/hover/secret~0~1key",code:"hover-invalid"}));
    expect(plan.render().html).not.toContain("secret");
  });

  it("requires an independent source binding and lists each declaration without executing its text", () => {
    const gaps = Array.from({length:15},(_,i) => ({
      id:"g"+i,ref:"a.1",fromLevel:1,toLevel:1,status:"source-gap",scope:"Sector "+i,sourceRef:"<script>Sheet "+i,
    }));
    const contract = {name:"register",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
    const gapManifest = {contract,documentSha256:digestOfPreimage(doc)};
    const options = {gaps:{contract,gaps},gapManifest};
    const plan = prepareExplorer(doc,options);
    expect(plan.diagnostics).toEqual([]);
    expect(plan.svg).toContain("Missing source (15)");
    expect(plan.svg).not.toContain("feedback-error");
    const {html} = renderEntityCard(doc,"a.1",options);
    expect(html).not.toContain("<script>");
    expect(html.match(/Within level 1/g)).toHaveLength(15);
    expect(html).toContain("Sector 14 · &lt;script&gt;Sheet 14");
    for (const refused of [prepareExplorer(doc,{gaps:options.gaps}),prepareExplorer({...doc,title:"Changed"},options)]) {
      expect(refused.diagnostics[0]?.code).toBe("gap-revision");
      expect(refused.render().html).not.toContain("Sheet 14");
      expect(refused.svg).toBe(prepareExplorer(doc).svg);
    }
  });
});

describe("companion link annotations", () => {
  const input = {...doc,lineage:{...lineage,links:[{...lineage.links[0],match:"interpreted"}]}};
  const rows = ["partial","source-gap","n-a","not-covered"].map((status,i) => ({
    id:"g"+i,status,ref:"r",fromLevel:1,toLevel:i === 3 ? 1 : 3,
  }));
  function bind(source:unknown,gaps:unknown[]) {
    const contract = {name:"sample",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
    return {gaps:{contract,gaps},gapManifest:{contract,documentSha256:digestOfPreimage(source)}};
  }

  it("pairs each glyph with a visible legend entry only for bound companions", () => {
    const plan = prepareExplorer(input,bind(input,rows));
    for (const mode of ["static","control","preview"] as const) {
      const legend = plan.render(mode).html.match(/<div class="legend">[\s\S]*?<\/div>/)![0];
      for (const text of ["···· Partial","/// ? Missing source","— Not applicable","─┤ ├─ Not covered"])
        expect(legend).toContain(text);
    }
    expect(prepareExplorer(input).render().html).not.toContain("/// ? Missing source");
  });

  it("keeps the interpreted ledger swatch alongside partial coverage", () => {
    const {ledger} = prepareExplorer(input,bind(input,rows)).render();
    expect(ledger).toContain('class="swatch dashed');
    expect(ledger).toContain("···· Partial");
  });

  it("shows bound coverage on a standalone card", () => {
    const source = {id:doc.id,title:doc.title,$contract:doc.$contract,entities};
    const result = renderEntityCard(source,"a.1",bind(source,[{...rows[1],ref:"a.1",toLevel:1}]));
    expect(result.diagnostics).toEqual([]);
    expect(result.html).toContain("/// ? Missing source (1)");
  });
});

describe("M3 static projection",()=>{
  const source = {...doc,entities:[...entities,{id:"x",label:"Observation",laneId:"extra"}],lineage:{
    ...lineage,lanes:[{id:"l1",label:"First",levelId:5},{id:"extra",label:"Optional",levelId:8,optional:true},
      {id:"l3",label:"Last",levelId:6}],
    links:[...lineage.links,{id:"added",fromId:"x",toId:"a"}],
  }};
  const gaps = [{id:"unknown",ref:"x",status:"source-gap",sourceRef:"Register 04",fromLevel:8,toLevel:8},
    {id:"attached",ref:"added",status:"partial",fromLevel:8,toLevel:6}];
  const contract = {name:"test",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
  const options = {gaps:{contract,gaps},gapManifest:{contract,documentSha256:digestOfPreimage(source)}};
  it("keeps hidden links and gaps in the ledger and switches only between prepared states",()=>{
    const plan = prepareExplorer(source,options);
    expect(plan.diagnostics).toEqual([]);
    expect(plan.figure!.counts).toMatchObject({gaps:2,hidden:1,hiddenGaps:2,drawn:1,conflicts:0});
    expect(plan.alternate!.counts).toMatchObject({hidden:0,hiddenGaps:0,drawn:2,conflicts:0});
    expect(plan.svg).not.toContain("Observation");
    expect(plan.alternate!.svg).toContain("Observation");
    const {html,ledger,js,data,css} = plan.render();
    expect(js+data).toBe("");
    expect(html).not.toContain("<script");
    expect(html).toContain("Show Optional");
    expect(css).not.toMatch(/:has\([^)]*-extra/);
    expect(html).toContain(plan.svg);
    expect(html).toContain(plan.alternate!.svg);
    expect(html).toContain("Register 04");
    expect(ledger).toContain("1 entities, 1 links, 2 gaps");
    expect(ledger).toContain("distant (1 intervening)");
    expect(plan.render("control").svg).toEqual(plan.render("preview").svg);
    expect(prepareExplorer(source,{...options,slot:"1"}).revision).not.toBe(plan.revision);
    const forged = {format:"m3" as const,joined:{entities:{x:gaps},links:{}}};
    expect(prepareExplorer(source,forged).figure!.counts.gaps).toBe(0);
    const hidden = prepareExplorer(source,{...options,shownLevels:[]});
    expect(hidden.alternate).toBeUndefined();
    expect(hidden.svg).toBe(plan.svg);
    expect(hidden.render().html).not.toContain("Show Optional");
    const shown = prepareExplorer(source,{...options,shownLevels:[8]});
    expect(shown.alternate).toBeUndefined();
    expect(shown.figure!.counts.hidden).toBe(0);
    const card = renderEntityCard(source,"x",options);
    expect(card.html).toContain("Missing source (1)");
    expect(card.html).toContain("Within level 8");
    expect(card.html).not.toContain("feedback-error");
  });
  it("counts an entity gap at toLevel even when its starting level is hidden",()=>{
    const rows = [{id:"end",ref:"a",status:"not-covered",fromLevel:8,toLevel:6}];
    const header = {...contract,gapsSha256:digestOfPreimage(rows)};
    const plan = prepareExplorer(source,{
      gaps:{contract:header,gaps:rows},gapManifest:{...options.gapManifest,contract:header},
    });
    expect(plan.diagnostics).toEqual([]);
    expect(plan.figure!.counts).toMatchObject({gaps:1,hiddenGaps:1});
    expect(plan.alternate!.counts).toMatchObject({gaps:1,hiddenGaps:0});
    expect(plan.render().html).toContain("Level 8 → 6");
    expect(plan.alternate!.svg).toContain("Not covered (1)");
  });
  it("keeps the first intermediate claim and diagnoses each conflicting or invalid declaration",()=>{
    const item = {linkId:"r",laneIds:["l2"],label:"Missing"};
    const plan = prepareExplorer(doc,{format:"m3",gaps:{version:"1.0",items:[
      item,{...item,label:"Conflicting"},{...item,laneIds:["l1"]},{...item,linkId:"missing"},
    ]}});
    expect(plan.diagnostics.map(d=>d.path)).toEqual(["/gaps/items/1","/gaps/items/2","/gaps/items/3"]);
    expect(plan.manifest.format).toBe("m3");
    expect(plan.figure!.counts.gaps).toBe(0);
    expect(plan.render().html).toContain("0 coverage records");
    expect(plan.svg.match(/>Gap</g)).toHaveLength(1);
    expect(plan.render().ledger).toContain("Missing");
    expect(plan.render().ledger).not.toContain("Conflicting");
  });
});
