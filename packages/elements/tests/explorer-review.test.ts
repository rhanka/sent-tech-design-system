// @vitest-environment jsdom
import { expect, it } from "vitest";
import { encodeAnchor } from "@sentropic/design-system-review-core";
import { captureCitationAnchor, resolveCitationAnchor } from "../src/element/dom/explorer-review.js";
import { renderCitationsBlock } from "../src/explorer-static/index.js";

const owner = {view:"lineage",kind:"entity",id:"sample"} as const;
function mount(ids:string[],scope:string,control=false) {
  const input = {$contract:"ontology-explorer@1",id:"survey",title:"Survey",
    entities:[{id:owner.id,label:"Sample",provenance:ids.map(()=>({label:"Register"}))}]};
  const evidence = {version:"1.0",sources:[],
    citations:ids.map(citationId=>({citationId,locatorKey:"same",locator:{source_file:"sheet"},
      sourceId:null,citedAnchor:null,evidence:{grounding:"unverified"}})),
    bindings:ids.map((id,index)=>({owner,section:"provenance",index,citationIds:[id]}))};
  const root = document.createElement("main");
  root.innerHTML = renderCitationsBlock(input,owner,{scope,control,evidence}).html;
  return root;
}

it("resolves a moved citation by explicit identity and orphans after deletion even when the neighbour shifts into its slot",()=>{
  const first = mount(["c1","c2"],"first");
  const key = captureCitationAnchor(first,first.querySelector(".evidence p")!,"v1")!;
  expect(key).toBeTruthy();
  const changed = mount(["c2","c1"],"second",true);
  const resolved = resolveCitationAnchor(changed,key,"v2");
  expect(resolved).toMatchObject({status:"resolved",kind:"element",strategy:"aid",versionChanged:true});
  expect(resolved.element).toBe(changed.querySelectorAll(".evidence")[1]);
  const removed = mount(["c2"],"first");
  expect(resolveCitationAnchor(removed,key,"v3")).toMatchObject({status:"orphan",element:null});
  expect(captureCitationAnchor(first,changed.querySelector(".evidence")!,"v1")).toBeNull();
  expect(captureCitationAnchor(first,first.querySelector("li")!,"v1")).toBeNull();
});

it("refuses ambiguous roots, malformed keys and selector-only anchors",()=>{
  const root = mount(["c1"],"one");
  const row = root.querySelector(".evidence")!;
  const key = captureCitationAnchor(root,row,"v")!;
  const selector = encodeAnchor({t:"element",sel:"li",v:"v"});
  for (const value of ["bad",selector]) expect(resolveCitationAnchor(root,value,"v").status).toBe("orphan");
  root.append(mount(["c1"],"two"));
  expect(captureCitationAnchor(root,row,"v")).toBeNull();
  expect(resolveCitationAnchor(root,key,"v").status).toBe("orphan");
});
