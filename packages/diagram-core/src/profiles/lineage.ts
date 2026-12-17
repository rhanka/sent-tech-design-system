import type { Profile, RelationRoleDeclaration, RelationTypeDeclaration } from "../profile.js";

export const LINEAGE_PROFILE_ID = "lineage@1";
const role = (role: string, ...entityTypes: string[]): RelationRoleDeclaration =>
  ({role,entityTypes,targets:["entity"],cardinality:{min:1,max:1}});
function tree(id: string, parents: string[], children: string[]): RelationTypeDeclaration {
  return {id,label:id,direction:"directed",roles:[role("parent",...parents),role("child",...children)],
    hierarchy:{id,shape:"tree",parentRole:"parent",childRole:"child"}};
}

function declareLineage(): Profile {
  return {
    id:LINEAGE_PROFILE_ID, name:"lineage", version:1, completeness:"complete",
    entityTypes:["lane","band","node"].map(id => ({
      id,label:id,container:true,attributes:[{name:"name",kind:"text",required:true}],
    })),
    portTypes:[],
    relationTypes:[
      tree("contains",["lane","band"],["band","node"]),
      tree("refines",["node"],["node"]),
      {id:"lineage-link",label:"Lineage link",direction:"directed",
        roles:[role("source","node"),role("target","node")],
        attributes:[
          {name:"family",kind:"enum",values:["attribute","concept","data-model","flow","same-as"]},
          {name:"match",kind:"enum",required:true,values:["exact","partial","interpreted","candidate","conditional","unclassified"]},
          {name:"toRemove",kind:"boolean",required:true},
          {name:"label",kind:"text"},{name:"fromAttributeId",kind:"text"},{name:"toAttributeId",kind:"text"},
        ]},
    ],
    constraints:["contains","refines"].flatMap(hierarchyId => [
      {kind:"hierarchy" as const,relationType:hierarchyId,hierarchyId,parentRole:"parent",childRole:"child"},
      {kind:"acyclic-hierarchy" as const,hierarchyId},
    ]),
    limits:{maxEndpointsPerRelation:2},
    notes:["Display membership and refinement are independent trees. Source records retain evidence and field ownership."],
  };
}

export const lineageProfile = /* @__PURE__ */ declareLineage();
