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
