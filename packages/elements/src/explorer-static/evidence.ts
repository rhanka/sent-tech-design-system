import {
  guardCitations, guardSources, type CitationAnchor, type ResolvedCitation, type SourceArtifact,
} from "@sentropic/design-system-citation-core";
import {
  digestOfPreimage, readExplorerSource, type ExplorerConversion, type NormalizedExplorerEntity,
} from "@sentropic/diagram-canvas/explorer-bridge";
import { evidenceShape, type CitationOwner, type ExplorerEvidence } from "./evidenceShape.js";

type Binding = ExplorerEvidence["bindings"][number];
type Sources = Pick<NormalizedExplorerEntity,Binding["section"]>;
export interface Reference {
  label:string;
  anchor?:string;
  detail?:string;
  locator?:string;
  href?:string;
  section:Binding["section"];
  index:number;
  path:string;
}
export const ownerKey = ({view,kind,id}:CitationOwner) => JSON.stringify([view,kind,id]);

/** The converter may have dropped earlier owners or references. Never bind
 * against the compacted array, or use a locator as a substitute for identity. */
export function referenceIndex(source:ExplorerConversion) {
  const doc = source.document;
  const index = new Map<string,Reference[]>();
  function add(owner:CitationOwner,row:Sources,base:string) {
    const rows = (["provenance","slideRefs","workbookRefs"] as const).flatMap(section =>
      (row[section] ?? []).map((ref,i)=>{
        const path = source.sourcePaths[base+"/"+section+"/"+i]!;
        return {...ref,section,index:Number(path.slice(path.lastIndexOf("/")+1)),path};
      }));
    index.set(ownerKey(owner),rows);
  }
  const entities = new Map(doc?.entities.map((e,i)=>[e.id,{e,i}]));
  for (const {e,i} of entities.values()) add({view:"lineage",kind:"entity",id:e.id},e,"/entities/"+i);
  doc?.lineage?.links.forEach((link,i)=>add({view:"lineage",kind:"link",id:link.id},link,"/lineage/links/"+i));
  doc?.erd?.views.forEach((view,i)=>{
    if (view.id==="lineage") return;
    for (const id of view.entityIds) {
      const entity = entities.get(id);
      if (entity) add({view:view.id,kind:"entity",id},entity.e,"/entities/"+entity.i);
    }
    view.relationships?.forEach((r,j)=>add({view:view.id,kind:"relationship",id:r.id},r,
      "/erd/views/"+i+"/relationships/"+j));
  });
  return index;
}

// Only the generator's own callouts become links. Producer fragments have
// no target namespace in an export, even when they resemble a generated ID.
export function validAddress(value:string) {
  if (!/^https?:\/\/[^/@?#]+(?:[/?#].*)?$/.test(value) || /[\s\\\p{Cc}]|%(?![a-f\d]{2})/iu.test(value)) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password;
}

interface Artifacts {
  cited:SourceArtifact;
  display:SourceArtifact;
}
export interface BoundCitation {
  citation:ResolvedCitation;
  artifacts?:Artifacts;
}
function compatible(anchor:CitationAnchor | null | undefined,artifact:SourceArtifact) {
  if (!anchor) return true;
  if (anchor.kind!==artifact.kind) return false;
  if ("span" in anchor && anchor.span && artifact.sha256 && anchor.span.projection.artifactSha256!==artifact.sha256)
    return false;
  if (anchor.kind==="html" && anchor.jsonLd && anchor.jsonLd.end<anchor.jsonLd.start) return false;
  if (anchor.kind==="pdf" && anchor.bbox) {
    const [x,y,right,bottom] = anchor.bbox;
    if (x>right || y>bottom) return false;
  }
  return true;
}
const failure = (path:string,message:string) => ({ok:false as const,path:"/evidence"+path,message});

export function bindEvidence(source:ExplorerConversion,refs:Map<string,Reference[]>,input:unknown) {
  // Reject non-JSON values (including accessors) before a schema or guard
  // reads any field. Bind the resulting digest to the component, not the SVG.
  let sha256:string;
  try { sha256 = digestOfPreimage(input); }
  catch { return failure("","Supply plain JSON evidence."); }
  if (!evidenceShape(input)) return failure(evidenceShape.errors?.[0]?.instancePath ?? "","Check the evidence format and field sizes.");
  const sources = guardSources(input.sources);
  const citations = guardCitations(input.citations);
  if (!sources.ok) return failure("/sources","Check source artifacts and relative locators.");
  if (!citations.ok) return failure("/citations","Check citation IDs and spans.");

  const blocked:string[] = [];
  const files = new Map<string,Artifacts>();
  for (const [i,s] of sources.value.entries()) {
    const path = "/sources/"+i;
    if (files.has(s.sourceId)) return failure(path+"/sourceId","Supply unique source IDs.");
    const chain = new Map(s.chain.map(a=>[a.artifactId,a]));
    const cited = chain.get(s.citedArtifactId), display = chain.get(s.displayArtifactId);
    if (chain.size!==s.chain.length || !cited || !display?.available ||
        s.chain.some(a=>a.linkKind==="url" && (a.kind!==null || a.mediaType!==null || a.available || a.locator!==null)))
      return failure(path+"/chain","Check artifact membership and display availability.");
    // guardSources returns fresh artifacts with unavailable and HTML opens
    // removed. Keep valid excerpts when an additional address is refused.
    s.chain.forEach((artifact,j)=>{
      if (artifact.openHref && !validAddress(artifact.openHref)) {
        blocked.push("/evidence"+path+"/chain/"+j+"/openHref");
        artifact.openHref = null;
      }
    });
    files.set(s.sourceId,{cited,display});
  }
  const resolved = new Map<string,BoundCitation>();
  for (const [i,c] of citations.value.entries()) {
    const path = "/citations/"+i;
    if (c.sourceId===null) {
      if (c.citedAnchor || c.displayAnchor) return failure(path,"An ungrounded citation cannot carry an anchor.");
      resolved.set(c.citationId,{citation:c});
    } else {
      const pair = files.get(c.sourceId);
      if (!pair || !compatible(c.citedAnchor,pair.cited) || !compatible(c.displayAnchor,pair.display))
        return failure(path,"Check the citation source and artifact anchors.");
      resolved.set(c.citationId,{citation:c,artifacts:pair});
    }
  }

  const ambiguous = source.diagnostics.some(d=>d.code==="duplicate-id" &&
        /^\/(?:entities\/\d+|lineage\/links\/\d+|erd\/views\/\d+(?:\/relationships\/\d+)?)$/.test(d.path));
  const bound = new Map<Reference,BoundCitation[]>();
  const positions = new Map<string,Map<string,Reference>>();
  for (const [i,b] of input.bindings.entries()) {
    const path = "/bindings/"+i;
    const key = ownerKey(b.owner);
    const rows = refs.get(key);
    if (!rows || ambiguous)
      return failure(path+"/owner","Choose an existing, unambiguous owner in this view.");
    if (!positions.has(key)) positions.set(key,new Map(rows.map(r=>[r.section+"/"+r.index,r])));
    const row = positions.get(key)!.get(b.section+"/"+b.index);
    if (!row || bound.has(row)) return failure(path,"Bind each original reference at most once.");
    const values:BoundCitation[] = [];
    for (const id of b.citationIds) {
      const value = resolved.get(id);
      if (!value) return failure(path+"/citationIds","Choose an existing citation.");
      values.push(value);
    }
    bound.set(row,values);
  }
  return {ok:true as const,sha256,bound,blocked,value:{...input,sources:sources.value,citations:citations.value}};
}

/** Strict component boundary. Static rendering instead preserves plain text
 * and reports a warning if any part of the optional attachment is invalid. */
export function validateExplorerEvidence(document:unknown,input:unknown) {
  const {source} = readExplorerSource(document);
  const result = bindEvidence(source,referenceIndex(source),input);
  if (!result.ok) return result;
  if (result.blocked.length) return {ok:false as const,path:result.blocked[0]!,message:"Link blocked. Supply a valid source address."};
  return {ok:true as const,value:result.value,sha256:result.sha256};
}
