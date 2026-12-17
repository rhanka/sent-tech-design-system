import {
  looksLikeExplorerId, trimHoverPayload, validateHoverPayload,
  type EntityCardBadge, type EntityCardInputRow, type HoverPayload,
} from "@sentropic/diagram-canvas";
import { lineageLinkPaint, type DirectLink, type LineageColumn } from "@sentropic/diagram-canvas/diagram-render";

type Row = Record<string, unknown>;
const object = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const valid = (v: unknown): v is string => typeof v === "string" && !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(v);
const text = (v: unknown) => valid(v) ? v : "";
const id = (v: unknown) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(text(v)) ? text(v) : "";
const closed = (v: Row, keys: string) => Object.keys(v).every(k => keys.split(" ").includes(k));

export interface Warning { path: string; message: string }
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

function sources(v: Row, warn: Warn, path: string) {
  return ["provenance","slideRefs","workbookRefs"].flatMap(key => list(v[key]).flatMap((ref,i) => {
    const here = path + "/" + key + "/" + i;
    if (!object(ref) || !text(ref.label)) { warn(here, "Supply a source label."); return []; }
    if (ref.href !== undefined) {
      const href = text(ref.href);
      const url = /^https?:\/\/[^/]/.test(href) && !/[\s\\\p{Cc}]/u.test(href) && URL.canParse(href) ? new URL(href) : null;
      if (!url || url.username || url.password) warn(here + "/href", "Link blocked. Supply a valid source address.");
    }
    // The offline reader never emits source URLs, even for allowed schemes.
    return [[ref.label,ref.locator,ref.anchor,ref.detail].map(text).filter(Boolean).join(" · ")];
  }));
}

interface Field {
  id: string; name: string; type: string; detail: string; badges: EntityCardBadge[];
  group: boolean; depth: number; count: number;
}
function fields(input: unknown, warn: Warn, path: string) {
  const rows: Field[] = [];
  const seen = new Set<string>();
  function walk(items: unknown, base: string, depth: number) {
    list(items).forEach((v,i) => {
      const here = base + "/" + i;
      if (!object(v) || !id(v.id) || seen.has(id(v.id)) || !text(v.name)) {
        warn(here, "Field omitted. Supply a unique field and name."); return;
      }
      seen.add(id(v.id));
      const group = v.kind === "group";
      if ((group && depth) || (!group && v.attributes !== undefined))
        warn(here, "Nested fields are flattened. See the complete table.");
      const badges: EntityCardBadge[] = [];
      if (v.pk === true) badges.push("PK");
      if (object(v.fk)) badges.push("FK");
      if (v.uk === true) badges.push("UK");
      if (v.nullable === false) badges.push("NN");
      const field = { id: id(v.id), name: text(v.name), type: text(v.dataType), badges, group, depth,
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

/** M1 only reads the expanded flat lineage subset of section 4.6. Never accept input geometry. */
export function readLineage(input: unknown, gaps?: unknown, standalone = false) {
  const warnings: Warning[] = [];
  const warn: Warn = (path, message) => { warnings.push({ path, message }); };
  const ok = object(input) && input.$contract === "ontology-explorer@1" && id(input.id) &&
    text(input.title) && Array.isArray(input.entities);
  const doc: Row = ok ? input : {};
  if (!ok) warn("/", "Cannot read document. Supply ontology-explorer@1, an ID, title and entities.");
  const lineage = object(doc.lineage) ? doc.lineage : {};
  if ((!standalone || doc.lineage !== undefined) &&
      (!list(lineage.lanes).length || !Array.isArray(lineage.bands) || !Array.isArray(lineage.links)))
    warn("/lineage", "Supply levels, bands and links for a lineage drawing.");
  if (!closed(lineage,"lanes bands links") || doc.geometry || list(object(doc.erd) && doc.erd.views).some(v => object(v) && v.geometry))
    warn("/lineage", "Custom geometry is unsupported. Read the expanded records below.");

  function unique(items: unknown, path: string, label = true) {
    const seen = new Set<string>();
    return list(items).flatMap((v,i) => {
      const here = path + "/" + i;
      if (!object(v) || !id(v.id) || seen.has(id(v.id)) || (label && !text(v.label).trim())) {
        warn(here, "Row omitted. Supply a unique identifier and required label."); return [];
      }
      seen.add(id(v.id));
      return [{ v, here, key: id(v.id), label: text(v.label) }];
    });
  }
  const lanes = unique(lineage.lanes,"/lineage/lanes");
  const ranks = new Map(lanes.map((l,i) => [l.key,i]));
  const bands = unique(lineage.bands,"/lineage/bands").map(b => {
    const rank = ranks.get(id(b.v.laneId));
    if (rank === undefined || b.v.parentBandId !== undefined || b.v.defaultCollapsed)
      warn(b.here, "Only expanded flat bands are supported. Check level ownership.");
    return { ...b, rank };
  });
  const byBand = new Map(bands.map(b => [b.key,b]));
  const hover = object(doc.hover) ? doc.hover : {};
  const records = unique(doc.entities,"/entities").map(({ v, here, key, label },i) => {
    const band = byBand.get(id(v.bandId));
    const lane = ranks.get(id(v.laneId));
    const rank = v.bandId === undefined ? lane : v.laneId === undefined || lane === band?.rank ? band?.rank : undefined;
    if (rank === undefined && doc.lineage) warn(here, "Ungrouped entity. Check the level and band.");
    if (v.parentId || v.geometry || v.x !== undefined || v.y !== undefined)
      warn(here, "Nested entities and coordinates are unsupported. See the flat record.");
    const rows = fields(v.attributes, warn, here);
    return { id: key, key: "e"+i, label, rank, level: lanes[rank ?? -1]?.label ?? "Ungrouped", band,
      detail: text(v.detail), fields: rows, kind: text(v.kindLabel), sources: sources(v,warn,here),
      properties: list(v.properties).filter(object).map(p => ({ label: text(p.label), value: text(p.value) })),
      hover: readHover(hover["lineage:entity:"+key], warn, here+"/description"),
      input: { title: label, kindLabel: text(v.kindLabel), rows: cardRows(rows) } };
  });
  const byId = new Map(records.map(e => [e.id,e]));
  const columns: LineageColumn[] = lanes.map(({ label },rank) => {
    const groups = bands.filter(b => b.rank === rank).map(b =>
      ({ label: b.label, cards: records.filter(e => e.rank === rank && e.band === b) }));
    const cards = records.filter(e => e.rank === rank && !e.band);
    if (cards.length || !groups.length) groups.push({ label: "Ungrouped", cards });
    return { label, groups };
  });
  const links = unique(lineage.links,"/lineage/links",false).map(({ v,here,key,label }) => {
    const from = byId.get(id(v.fromId)), to = byId.get(id(v.toId));
    const resolved = from?.rank !== undefined && to?.rank !== undefined;
    if (!resolved) warn(here,"Unresolved link. Check both entities and levels.");
    const distance = resolved ? Math.abs(from.rank! - to.rank!) : 0;
    const match = text(v.match ?? "unclassified");
    const family = text(v.family);
    const validMatch = ["partial","candidate","conditional","interpreted","exact","unclassified"].includes(match);
    const validFamily = ["attribute","concept","data-model","flow","same-as"].includes(family);
    if (!validMatch || (v.family !== undefined && !validFamily) || (v.toRemove !== undefined && typeof v.toRemove !== "boolean"))
      warn(here,"Check the link family, match and review flag.");
    const direct: DirectLink = { from: from?.key ?? "", to: to?.key ?? "", flow: family === "flow",
      remove: v.toRemove === true, match: validMatch ? match as DirectLink["match"] : "unclassified", gaps: [] };
    const paint = lineageLinkPaint(distance,direct.match);
    const status = !resolved ? "Unresolved" : from === to ? "self" : paint.distance +
      (distance > 1 ? " ("+(distance-1)+" intervening)" : "");
    function field(e: typeof from, ref: unknown) {
      if (ref === undefined) return "";
      warn(here,"Field links use card endpoints. Check the field in the record.");
      return e?.fields.find(f => f.id === ref)?.name ?? "Unresolved field";
    }
    return { here, key, label, direct, from, to, status, paint, family: validFamily ? family : "family unspecified",
      fromField: field(from,v.fromAttributeId), toField: field(to,v.toAttributeId),
      sources: sources(v,warn,here), omissions: new Map<number,string>() };
  });
  if (gaps !== undefined) {
    if (!object(gaps) || !closed(gaps,"version items") || gaps.version !== "1.0" || !Array.isArray(gaps.items))
      warn("/gaps","Supply a version 1.0 gap list.");
    else list(gaps.items).forEach((item,i) => {
      const path = "/gaps/items/"+i;
      const link = links.find(l => object(item) && l.key === item.linkId);
      const a = link?.from?.rank, b = link?.to?.rank;
      if (!object(item) || !closed(item,"linkId laneIds label") || !link || a === undefined || b === undefined ||
          !text(item.label).trim() || !list(item.laneIds).length) {
        warn(path,"Check the gap label, link and levels."); return;
      }
      for (const lane of list(item.laneIds)) {
        const rank = ranks.get(id(lane));
        if (rank === undefined || rank <= Math.min(a,b) || rank >= Math.max(a,b) || link.omissions.has(rank))
          warn(path,"Declare each intermediate level only once.");
        else link.omissions.set(rank,text(item.label));
      }
      link.direct.gaps = [...link.omissions.keys()].sort((x,y) => (x-y)*Math.sign(b-a));
    });
  }
  return { title: text(doc.title) || "Unreadable lineage", warnings, lanes, records, columns, links };
}
export type Reader = ReturnType<typeof readLineage>;
