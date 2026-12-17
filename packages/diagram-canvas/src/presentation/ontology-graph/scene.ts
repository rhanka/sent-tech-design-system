import { measureEntityCard, ENTITY_CARD_GEOMETRY } from "../entityCard.js";
import type { LineMeasurer } from "../../layout/measure.js";
import { candidates, crosses, overlaps, round, route, separate, type Box, type Point } from "./geometry.js";
import { checkedGraphPositions, compareKeys, makeForceRequest, type GraphLanguage, type GraphPosition, type TeachingModel } from "./model.js";

// Conservative advances for the fixture's sans-serif face. Never measure against the host DOM.
const advances = Object.freeze({ narrow: .32, normal: .59, capital: .72, wide: .96 });
function advance(text: string, size: number) {
  return Math.ceil(Array.from(text).reduce((sum, ch) => sum + size * (
    /[ .:iltIj]/.test(ch) ? advances.narrow : /[mwMWŒ]/.test(ch) ? advances.wide :
    /[A-ZÉ]/.test(ch) ? advances.capital : advances.normal
  ), 0));
}
const measure: LineMeasurer = Object.freeze(({ text }: Parameters<LineMeasurer>[0]) => ({
  width: advance(text, ENTITY_CARD_GEOMETRY.fontSize), height: ENTITY_CARD_GEOMETRY.rowHeight,
  lines: [text], overflow: false
}));

type Claim = TeachingModel["claims"][number];
type Connection = {
  id: string; kind: Claim["kind"]; owner: string; source: string; target: string;
  points: Point[]; head: Point[]; label: string; plate: Box; leader: Point[];
};
const statement = (c: Claim, lang: GraphLanguage) => c.predicate?.label[lang] ??
  (c.kind === "subclass" ? (lang === "fr" ? "sous-classe de" : "subclass of") :
   c.kind === "equivalent" ? (lang === "fr" ? "équivaut à" : "equivalent to") :
   (lang === "fr" ? "disjoint" : "disjoint"));

function records(model: TeachingModel, lang: GraphLanguage) {
  const fr = lang === "fr";
  const classLabel = fr ? "Classe" : "Class";
  const entities = Object.fromEntries(model.classes.map(t => [t.key, {
    id: t.key, label: t.label[lang], kindLabel: classLabel, detail: t.detail[lang], searchTerms: Object.values(t.label)
  }]));
  type Action = { label: string; target: string; showLabel?: boolean };
  function record(id: string, hit: string, context: string, title: string, kind: string,
                  rows: string[], actions: Action[], description: string) {
    const card = measureEntityCard({
      // The shell already supplies the class heading and kind in the inspector.
      title: context === id ? (fr ? "Relations" : "Relationships") : title,
      kindLabel: context === id ? "" : kind, variant: "lineage", width: 364,
      rows: rows.map((name,i) => ({ id: "r" + i, name })), expandedOverflow: true
    }, measure);
    if (card.hiddenRowCount) throw Error("OG_FOLDED_CARD");
    return { id, hit, context, title, kind, card, actions, description };
  }
  const items = model.classes.map(t => {
    const symbol = model.symbols.find(s => s.members.includes(t))!;
    const rows: string[] = [], actions: Action[] = [];
    for (const c of model.claims) {
      if (c.from !== t && c.to !== t) continue;
      const out = c.from === t;
      const other = out ? c.to : c.from;
      const verb = c.kind === "equivalent" ? (fr ? "Équivaut à" : "Equivalent to") :
        c.kind === "disjoint" ? (fr ? "Disjoint de" : "Disjoint with") :
        c.kind === "subclass" ? (out ? (fr ? "Sous-classe de" : "Subclass of") : (fr ? "Superclasse de" : "Superclass of")) :
        out ? statement(c,lang) : c.predicate?.id === "holds" ? (fr ? "Conservé par" : "Held by") : (fr ? "Écrit par" : "Written by");
      const target = other.label[lang];
      rows.push(fr && verb.endsWith(" de") && /^[ŒE]/.test(target)
        ? verb.slice(0,-1) + "’" + target : verb + " " + target);
      // Incoming rows use a passive verb. Show the predicate name beside that row.
      actions.push(c.predicate
        ? { label: statement(c,lang), target: c.id, showLabel: !out }
        : { label: other.label[lang], target: other.key });
    }
    return record(t.key,symbol.id,t.key,t.label[lang],classLabel,rows,actions,t.detail[lang]);
  });
  for (const c of model.claims) {
    const path = model.paths.find(p => p.claim === c);
    const hit = path?.id ?? model.symbols.find(s => s.members.includes(c.from))!.id;
    const from = c.from.label[lang], to = c.to.label[lang], title = statement(c,lang);
    const kind = c.kind === "object" ? (fr ? "Propriété d’objet" : "Object property") :
      c.kind === "data" ? (fr ? "Propriété de données" : "Datatype property") : (fr ? "Axiome" : "Axiom");
    const rows = c.predicate
      ? [(fr ? "Domaine · " : "Domain · ") + from, (fr ? "Portée · " : "Range · ") + to]
      : [from, to];
    const target = c.kind === "data" ? path!.target : c.to.key;
    const description = [from, title, to].join(" · ");
    items.push(record(c.id,hit,c.from.key,title,kind,rows,[
      { label: from, target: c.from.key }, { label: to, target }
    ],description));
    if (c.kind === "data") {
      items.push(record(target,target,c.from.key,to,fr ? "Type de données" : "Datatype",
        [(fr ? "Portée de " : "Range of ") + title, (fr ? "Domaine · " : "Domain · ") + from],
        [{ label: title, target: c.id }, { label: from, target: c.from.key }], description));
    }
  }
  return { items, source: { entities, lineage: [], erd: [] } };
}

/** Produce serializable drawing instructions and hit owners once, before hydration. */
export function prepareOntologyGraph(model: TeachingModel, positions: GraphPosition[], lang: GraphLanguage) {
  const frame = checkedGraphPositions(makeForceRequest(model).nodes, positions);
  const { boxes: symbols, conflicts } = separate(model.symbols.map(s => {
    const p = frame.find(p => p.id === s.id)!;
    const lines = s.members.map((m,i) => i ? "[" + m.label[lang] + "]" : m.label[lang]);
    const width = Math.max(...lines.map(line => advance(line,16)));
    const inset = lines.length === 2 ? 5 : 0;
    const radius = s.use ? 0 : Math.max(52, inset + Math.ceil(Math.hypot(width/2+4, lines.length*10)));
    return { id: s.id, owners: s.use ? [s.id] : s.members.map(m => m.key), lines,
      x: round(p.y*11/16), y: round(-p.x*11/16), radius,
      w: radius ? radius*2 : Math.max(112,width+24), h: radius ? radius*2 : 36 };
  }));
  const byId = new Map(symbols.map(s => [s.id,s]));
  const ordered = [...model.paths].sort((a,b) => compareKeys(a.claim.kind,b.claim.kind) || compareKeys(a.claim.id,b.claim.id));
  const routes = ordered.map(p => {
    const a = byId.get(p.source)!, b = byId.get(p.target)!;
    const path = route(a,b,symbols,p.claim.kind !== "disjoint");
    // The teaching scene is a strict build. No numbered or missing statement is publishable.
    if (!path) throw Error("OG_ROUTE " + p.claim.index);
    return { ...path, id: p.id, source: a.id, target: b.id, kind: p.claim.kind,
      owner: p.claim.id, label: statement(p.claim,lang) };
  });
  const occupied: Box[] = [...symbols];
  const edges: Connection[] = [];
  for (const edge of routes) {
    // Plain subclass labels need only the four-unit text inset on each side.
    // Keep the taller system-font line box clear of the hollow arrowhead.
    const padding = edge.kind === "subclass" ? 8 : 16;
    const w = Math.max(64,advance(edge.label,14)+padding+(edge.kind === "disjoint" ? 36 : 0));
    const clear = (plate: Box, leader: Point[]) =>
      !occupied.some(b => overlaps(plate,b,6) || crosses(leader,b)) &&
      !routes.some(r => crosses(r.head,plate) || (r !== edge && crosses(r.points,plate))) &&
      !edges.some(e => crosses(e.leader,plate));
    let placed = false;
    for (const {x,y,leader} of candidates(edge.points)) {
      const plate = {x,y,w,h:30};
      if (!clear(plate,leader)) continue;
      occupied.push(plate);
      edges.push({...edge,plate,leader});
      placed = true;
      break;
    }
    if (!placed) throw Error("OG_LABEL " + edge.label);
  }
  for (const e of edges) {
    if (symbols.some(s => overlaps(s,e.plate)) || edges.some(other =>
      crosses(other.head,e.plate) || (other !== e && (overlaps(e.plate,other.plate) ||
        crosses(other.points,e.plate) || crosses(other.leader,e.plate))))) throw Error("OG_CLEARANCE");
  }
  const ink: Box[] = [...occupied];
  for (const e of edges) for (const p of [...e.points,...e.head,...e.leader]) ink.push({...p, w:0, h:0});
  const x = Math.floor(Math.min(...ink.map(b => b.x-b.w/2)))-34;
  const y = Math.floor(Math.min(...ink.map(b => b.y-b.h/2)))-34;
  const width = Math.ceil(Math.max(...ink.map(b => b.x+b.w/2)))+34-x;
  const height = Math.ceil(Math.max(...ink.map(b => b.y+b.h/2)))+34-y;
  const index = records(model,lang);
  return { ...index, symbols, edges, conflicts, x, y, width, height, counts: model.counts,
    initial: model.classes.find(t => t.id === "Book")!.key,
    statements: model.claims.map(c => ({ id: c.id, kind: c.kind })) };
}

export type TeachingScene = ReturnType<typeof prepareOntologyGraph>;
