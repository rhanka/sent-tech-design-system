/** Opt-in host entry. Use one rendered explorer instance as the root. */
import {
  createAnchorFromElement, decodeAnchor, encodeAnchor, resolveAnchor,
  type OrphanedAnchor, type ResolvedElementAnchor,
} from "@sentropic/design-system-review-core";

function uniqueCitation(root:Element,aid:string|undefined) {
  if (!aid || !/^cite-[a-f0-9]{64}$/.test(aid)) return false;
  let found = false;
  for (const record of root.querySelectorAll("[data-anchor-id]")) {
    if (record.getAttribute("data-anchor-id")!==aid) continue;
    if (found) return false;
    found = true;
  }
  return found;
}

export function captureCitationAnchor(root:Element,target:Element,artifactVersion:string):string|null {
  const record = target.closest(".evidence[data-anchor-id]");
  if (!record || !root.contains(record)) return null;
  const anchor = createAnchorFromElement(root,record,artifactVersion);
  return anchor && uniqueCitation(root,anchor.aid) ? encodeAnchor(anchor) : null;
}

/** Never permit a stale CSS path to select the neighbour of a removed record. */
export function resolveCitationAnchor(root:Element,key:string,artifactVersion:string):ResolvedElementAnchor|OrphanedAnchor {
  const orphan:OrphanedAnchor = {status:"orphan",kind:"element",reason:"not-found",element:null,range:null};
  const anchor = decodeAnchor(key);
  if (anchor?.t!=="element" || !uniqueCitation(root,anchor.aid)) return orphan;
  const result = resolveAnchor(root,anchor,{artifactVersion});
  return result.status==="resolved" && result.kind==="element" && result.strategy==="aid" &&
    result.element.matches(".evidence[data-anchor-id]") ? result : orphan;
}
