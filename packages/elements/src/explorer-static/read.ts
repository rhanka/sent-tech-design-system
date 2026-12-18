import {
  looksLikeExplorerId, trimHoverPayload, validateHoverPayload,
  type EntityCardBadge, type EntityCardInputRow, type HoverPayload,
} from "@sentropic/diagram-canvas";
import * as explorer from "@sentropic/diagram-canvas/explorer-bridge";
import { lineageCoverage, lineageLinkPaint, type DirectLink, type LineageColumn } from "@sentropic/diagram-canvas/diagram-render";

type Row = Record<string, unknown>;
const object = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const valid = (v: unknown): v is string => typeof v === "string" && !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(v);
const text = (v: unknown) => valid(v) ? v : "";
const closed = (v: Row, keys: string) => Object.keys(v).every(k => keys.split(" ").includes(k));

export type ExplorerManifest = ReturnType<typeof explorer.readExplorerSource>["revision"] & { format: string; evidenceSha256?:string };
export type Warning = explorer.ExplorerDiagnostic;
type Warn = (path: string, message: string) => void;

export function readHover(v: unknown, warn: Warn, path = "/hover"): HoverPayload | undefined {
  if (v === undefined || (object(v) && v.described === false && closed(v, "described"))) return;
  function display(s: unknown): s is string {
    return valid(s) && !looksLikeExplorerId(s) && !/<(?:[a-z!/?][^>]*>)/iu.test(s);
  }
  if (object(v) && closed(v, "described title excerpt properties provenance truncated") &&
      v.described === true && typeof v.truncated === "boolean" && display(v.title) && v.title.trim() &&
      (v.excerpt === undefined || display(v.excerpt)) && (v.provenance === undefined || display(v.provenance)) &&
      Array.isArray(v.properties) && v.properties.length <= 12 &&
      v.properties.every(p => object(p) && closed(p, "label value") && display(p.label) && display(p.value))) {
    const trimmed = trimHoverPayload({ title: v.title, properties: v.properties,
      ...(v.excerpt === undefined ? {} : { excerpt: v.excerpt }),
      ...(v.provenance === undefined ? {} : { provenance: v.provenance }) });
    if (trimmed.truncated) warn(path, "Description exceeds 2048 bytes. Shorten the supplied text.");
    const payload = { ...trimmed, truncated: v.truncated || trimmed.truncated };
    if (validateHoverPayload(payload)) return payload;
  }
  warn(path, "Description omitted. Supply valid display text and up to 12 properties.");
}

type WarnAt = (code: explorer.ExplorerCode, path: string, message: string) => void;
type Sources = Pick<explorer.NormalizedExplorerEntity,"provenance"|"slideRefs"|"workbookRefs">;
function sources(v: Sources, warn: WarnAt, path: string, original: (path:string) => string) {
  return (["provenance","slideRefs","workbookRefs"] as const).flatMap(key => (v[key] ?? []).map((ref,i) => {
    const href = ref.href;
    if (href && !href.startsWith("#")) {
      const url = URL.canParse(href) ? new URL(href) : null;
      if (!url || url.username || url.password)
        warn("link-blocked",original(path+"/"+key+"/"+i)+"/href","Link blocked. Supply a valid source address.");
    }
    return [ref.label, "locator" in ref && ref.locator, "anchor" in ref && ref.anchor,
      "detail" in ref && ref.detail].filter(Boolean).join(" · ");
  }));
}

interface Field {
  id: string; name: string; type: string; detail: string; rawDetail:string; mandatory:boolean; badges: EntityCardBadge[];
  group: boolean; depth: number; count: number;
}
function fields(input: explorer.NormalizedExplorerAttribute[], warn: WarnAt, path: string, original: (path:string) => string) {
  const rows: Field[] = [];
  function walk(items: explorer.NormalizedExplorerAttribute[], base: string, depth: number) {
    items.forEach((v,i) => {
      const here = base + "/" + i;
      const group = v.kind === "group";
      if ((group && depth) || (!group && v.attributes !== undefined))
        warn("group-depth",original(here), "Nested fields are flattened. See the complete table.");
      const badges: EntityCardBadge[] = [];
      if (v.pk === true) badges.push("PK");
      if (object(v.fk)) badges.push("FK");
      if (v.uk === true) badges.push("UK");
      if (v.nullable === false) badges.push("NN");
      const field = { id: v.id, rawDetail:text(v.detail), mandatory:v.mandatory === true, name: text(v.name), type: text(v.dataType), badges, group, depth,
        detail: [text(v.detail), v.mandatory === true ? "Mandatory" : ""].filter(Boolean).join(" · "), count: 0 };
      rows.push(field);
      const start = rows.length;
      if (v.attributes !== undefined) walk(v.attributes, here + "/attributes", depth + 1);
      field.count = rows.length - start;
    });
  }
  walk(input, path + "/attributes", 0);
  return rows;
}

function cardRows(fields: Field[]): EntityCardInputRow[] {
  const rows: EntityCardInputRow[] = [];
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]!;
    if (f.group) {
      const children = fields.slice(i+1, i+1+f.count);
      if (!children.some(c => c.group)) {
        rows.push({ id: "g"+i, label: f.name, rows: children.map((c,j) =>
          ({ id: "f"+(i+j+1), name: c.name, type: c.type, badges: c.badges })) });
        i += f.count;
        continue;
      }
    }
    rows.push({ id: "f"+i, name: f.name, type: f.type, badges: f.badges, indent: Math.min(f.depth, 2) });
  }
  return rows;
}

/** Keep the full ledger and source mapping alongside the legacy flat columns. */
export function readLineage(input: unknown, gaps?: unknown, standalone = false, gapManifest?: unknown, format?: "m1"|"m3") {
  // The M1 in-memory attachment is never a fallback for a rejected stored pair.
  const legacy = gapManifest === undefined && object(gaps) && Object.hasOwn(gaps,"items") && closed(gaps,"version items");
  const { source, document:doc, diagnostics:warnings, sourcePaths, inspector, joined, revision } =
    explorer.readExplorerSource(input, legacy ? undefined : gaps, gapManifest);
  const original = (path: string) => sourcePaths[path] ?? path;
  const warn: WarnAt = (code,path,message) => warnings.push({code,path,message,severity:"warning",source:"presentation"});
  const lineage: explorer.NormalizedExplorerLineage = doc?.lineage ?? {lanes:[],bands:[],links:[]};
  if (!standalone && !doc?.lineage) warn("missing-lineage","/lineage","Supply levels, bands and links for a lineage drawing.");
  if (doc?.erd?.views.some(v => v.geometry))
    warn("unsupported-layout","/erd/views","Custom geometry is unsupported. Read the expanded records below.");

  if (joined) warnings.push(...joined.diagnostics);
  const m3 = !!doc?.lineage && (format === "m3" || (!format && (lineage.lanes.some(l=>l.optional || l.levelId !== undefined) ||
    lineage.bands.some(b=>b.parentBandId || b.defaultCollapsed) || doc.entities.some(e=>e.parentId))));
  const manifest: ExplorerManifest = { format:m3 ? "m3" : "m1", ...revision };
  const lanes = lineage.lanes.map(v => ({key:v.id,label:v.label}));
  const ranks = new Map(lanes.map((l,i) => [l.key,i]));
  const bands = lineage.bands.map((v,i) => {
    if (!m3 && (v.parentBandId !== undefined || v.defaultCollapsed))
      warn("unsupported-band",original("/lineage/bands/"+i),"Only expanded flat bands are supported. Check level ownership.");
    return { key:v.id, label:v.label, rank:ranks.get(v.laneId) };
  });
  const byBand = new Map(bands.map(b => [b.key,b]));
  const records = inspector.map(({entity:v,laneId},i) => {
    const base = "/entities/"+i;
    const band = v.bandId ? byBand.get(v.bandId) : undefined;
    const rank = laneId ? ranks.get(laneId) : undefined;
    if (!m3 && v.parentId) warn("unsupported-layout",original(base),"Nested entities are unsupported. See the flat record.");
    const rows = fields(v.attributes,warn,base,original);
    const target = "lineage:entity:"+v.id;
    const declarations = joined?.entities[v.id] ?? [];
    return { id:v.id, key:"e"+i, label:v.label, rank, level:lanes[rank ?? -1]?.label ?? "Ungrouped", band,
      detail:v.detail ?? "", fields:rows, kind:v.kindLabel ?? "", sources:sources(v,warn,base,original),
      properties:v.properties ?? [], declarations, coverage:lineageCoverage(declarations,"entity"),
      hover:readHover(doc?.hover?.[target], (path,message) =>
        warn(message.startsWith("Description exceeds") ? "hover-trimmed" : "hover-invalid",path,message),"/hover/"+target),
      input:{title:v.label,kindLabel:v.kindLabel ?? "",rows:cardRows(rows)} };
  });
  const byId = new Map(records.map(e => [e.id,e]));
  const columns: LineageColumn[] = lanes.map(({ label },rank) => {
    const groups = bands.filter(b => b.rank === rank).map(b =>
      ({ label: b.label, cards: records.filter(e => e.rank === rank && e.band === b) }));
    const cards = records.filter(e => e.rank === rank && !e.band);
    if (cards.length || !groups.length) groups.push({ label: "Ungrouped", cards });
    return { label, groups };
  });
  const links = lineage.links.map((v,i) => {
    const base = "/lineage/links/"+i;
    const here = original(base);
    const from = byId.get(v.fromId), to = byId.get(v.toId);
    const resolved = from?.rank !== undefined && to?.rank !== undefined;
    if (from && to && !resolved) warn("dangling-end",here,"Unresolved link. Check both entities and levels.");
    const distance = resolved ? Math.abs(from.rank! - to.rank!) : 0;
    const declarations = joined?.links[v.id] ?? [];
    const direct: DirectLink = {from:from?.key ?? "",to:to?.key ?? "",flow:v.family === "flow",
      remove:v.toRemove,match:v.match,gaps:[],coverage:lineageCoverage(declarations)};
    const paint = lineageLinkPaint(distance,direct.match);
    const status = !resolved ? "Unresolved" : from === to ? "self" : paint.distance +
      (distance > 1 ? " ("+(distance-1)+" intervening)" : "");
    function field(e: typeof from, ref: unknown) {
      if (ref === undefined) return "";
      if (!m3) warn("field-dock",here,"Field links use card endpoints. Check the field in the record.");
      return e?.fields.find(f => f.id === ref)?.name ?? "Unresolved field";
    }
    return { here, key:v.id, label:v.label ?? "", direct, from, to, status, paint, declarations, family:v.family ?? "family unspecified",
      fromField: field(from,v.fromAttributeId), toField: field(to,v.toAttributeId),
      sources: sources(v,warn,base,original), omissions: new Map<number,string>() };
  });
  if (legacy) {
    if (gaps.version !== "1.0" || !Array.isArray(gaps.items))
      warn("bad-gap","/gaps","Supply a version 1.0 gap list.");
    else list(gaps.items).forEach((item,i) => {
      const path = "/gaps/items/"+i;
      const link = links.find(l => object(item) && l.key === item.linkId);
      const a = link?.from?.rank, b = link?.to?.rank;
      if (!object(item) || !closed(item,"linkId laneIds label") || !link || a === undefined || b === undefined ||
          !text(item.label).trim() || !list(item.laneIds).length) {
        warn("bad-gap",path,"Check the gap label, link and levels."); return;
      }
      for (const lane of list(item.laneIds)) {
        const rank = ranks.get(text(lane));
        if (rank === undefined || rank <= Math.min(a,b) || rank >= Math.max(a,b) || link.omissions.has(rank))
          warn("bad-gap",path,"Declare each intermediate level only once.");
        else link.omissions.set(rank,text(item.label));
      }
      link.direct.gaps = [...link.omissions.keys()].sort((x,y) => (x-y)*Math.sign(b-a));
    });
  }
  const inputSource: {source:explorer.ExplorerConversion;joined:explorer.ExplorerGapJoin|undefined} = {source,joined};
  const optional = lineage.lanes.flatMap((lane,i)=>lane.optional ? [{level:lane.levelId ?? i+1,label:lane.label}] : []);
  return { inputSource, optional, title: doc?.title || "Unreadable lineage", manifest, warnings, lanes, records, columns, links };
}
export type Reader = ReturnType<typeof readLineage>;
