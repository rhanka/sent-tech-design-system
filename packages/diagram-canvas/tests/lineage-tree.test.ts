import { expect, it } from "vitest";
import { convertOntologyExplorer } from "@sentropic/diagram-core";
import { generateExplorerFixture } from "../../diagram-core/tests/ontology-seed.js";
import { searchExplorerEntities } from "../src/presentation/explorer.js";
import { buildLineageTree } from "../src/presentation/lineageTree.js";

it("counts each original leaf once and caps folded display matches after counting", () => {
  const {document} = generateExplorerFixture(42,true);
  document.entities[0]!.searchTerms = ["Météo"];
  const {nodes,entries} = buildLineageTree(convertOntologyExplorer(document));
  expect(nodes.map(n=>n.count)).toEqual([118,118,118,118,118,237,117,117]);
  expect(new Set(entries.map(e=>e.entityId)).size).toBe(1061);
  expect(entries).toHaveLength(1061);
  const result = searchExplorerEntities(entries,"réading");
  expect(result).toMatchObject({total:824,capped:true});
  expect(result.entries).toEqual(entries.slice(0,50));
  expect(searchExplorerEntities(entries,"METEO").entries).toEqual([entries[0]]);
  for (const query of ["e400","Measurement","Group 1","Level 1"])
    expect(searchExplorerEntities(entries,query).total).toBe(0);
});

it("places children before direct members and keeps numeric orphan order", () => {
  const source = convertOntologyExplorer({$contract:"ontology-explorer@1",id:"d",title:"Demo",
    lineage:{lanes:[{id:"l",label:"L"}],links:[],bands:[
      {id:"inner",label:"Inner",laneId:"l",parentBandId:"outer"},
      {id:"outer",label:"Outer",laneId:"l"}]},
    entities:[{id:"10",label:"Ten"},{id:"2",label:"Two"},{id:"a",label:"A",bandId:"outer"},
      {id:"b",label:"B",bandId:"inner"},{id:"c",label:"C",laneId:"l"}]});
  const {nodes,entries} = buildLineageTree(source);
  expect(source.diagnostics.map(d=>d.code)).toEqual(["unknown-lane","unknown-lane"]);
  expect(nodes.map(n=>n.count)).toEqual([3,2]);
  expect(entries.map(e=>e.entityId)).toEqual(["b","a","c","10","2"]);
  expect(entries[0]!.path).toEqual(["L","Outer","Inner"]);
});
