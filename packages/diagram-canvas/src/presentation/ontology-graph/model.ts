import { digestOfPreimage } from "@sentropic/diagram-core";

export type GraphLanguage = "en" | "fr";
type Words = Record<GraphLanguage, string>;
type Term = { id: string; label: Words; detail: Words; kind: "class" | "datatype" };
type Predicate = { id: string; label: Words; kind: "object" | "data" };
type Assertion = { from: string; to: string } & (
  | { kind: "signature"; predicate: string }
  | { kind: "subclass" | "disjoint" | "equivalent" }
);

/** Closed teaching vocabulary. Only explicit named pairs can be grouped in this pilot. */
export interface TeachingOntology {
  namespace: string;
  terms: Term[];
  predicates: Predicate[];
  assertions: Assertion[];
}

export const compareKeys = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function buildOntologyGraphModel(input: TeachingOntology) {
  const inverse = new Map<string, string[]>();
  function key(...parts: string[]) {
    const tuple = ["og1", input.namespace, ...parts];
    const id = "g" + digestOfPreimage(tuple);
    if (inverse.has(id)) throw Error("OG_DUPLICATE");
    inverse.set(id, tuple);
    return id;
  }
  const terms = new Map(input.terms.map(t => [t.id, { ...t, key: key(t.kind, t.id) }]));
  const predicates = new Map(input.predicates.map(p => [p.id, { ...p, key: key("predicate", p.id) }]));
  if (terms.size !== input.terms.length || predicates.size !== input.predicates.length ||
      [...predicates.keys()].some(id => terms.has(id))) throw Error("OG_DUPLICATE");
  const classes = [...terms.values()].filter(t => t.kind === "class");
  const claims = input.assertions.map((a, index) => {
    const from = terms.get(a.from), to = terms.get(a.to);
    if (!from || !to || from.kind !== "class") throw Error("OG_ENDPOINT");
    const predicate = a.kind === "signature" ? predicates.get(a.predicate) : undefined;
    if (a.kind === "signature" && !predicate) throw Error("OG_PREDICATE");
    if (predicate && predicate.kind !== "data" && predicate.kind !== "object") throw Error("OG_PREDICATE");
    if (to.kind !== (predicate?.kind === "data" ? "datatype" : "class")) throw Error("OG_ENDPOINT");
    const symmetric = a.kind === "equivalent" || a.kind === "disjoint";
    const ends = [from.key, to.key];
    const id = predicate ? key("signature", predicate.key, ...ends) : key("claim", a.kind, ...(symmetric ? ends.sort() : ends));
    const axioms = predicate
      ? [[predicate.key, "rdfs:domain", from.key], [predicate.key, "rdfs:range", to.key]]
      : [[from.key, a.kind === "subclass" ? "rdfs:subClassOf" : a.kind === "equivalent" ? "owl:equivalentClass" : "owl:disjointWith", to.key]];
    return { id, index, from, to, predicate, kind: predicate?.kind ?? a.kind, axioms };
  });
  const symbols = classes.map(t => ({ id: t.key, members: [t], use: "" }));
  const occurrence = new Map(classes.map(t => [t.key, t.key]));
  for (const { from, to } of claims.filter(c => c.kind === "equivalent")) {
    if (from === to || [from, to].some(t => occurrence.get(t.key) !== t.key)) throw Error("OG_GROUP");
    const members = [from, to].sort((a,b) => compareKeys(a.id,b.id));
    const id = key("equivalent", ...members.map(m => m.key).sort());
    for (const m of members) {
      occurrence.set(m.key, id);
      symbols.splice(symbols.findIndex(s => s.id === m.key), 1);
    }
    symbols.push({ id, members, use: "" });
  }
  const paths = claims.filter(c => c.kind !== "equivalent").map(claim => {
    const source = occurrence.get(claim.from.key)!;
    let target = occurrence.get(claim.to.key);
    if (claim.kind === "data") {
      target = key("terminal", claim.id, "range", claim.to.key);
      symbols.push({ id: target, members: [claim.to], use: claim.id });
    }
    if (!target || source === target) throw Error("OG_ENDPOINT");
    return { id: key("path", claim.id, source, target), source, target, claim };
  });
  return { classes, claims, symbols, paths, inverse, counts: {
    classes: classes.length,
    object: input.predicates.filter(p => p.kind === "object").length,
    data: input.predicates.filter(p => p.kind === "data").length,
    axioms: claims.reduce((n,c) => n + c.axioms.length, 0)
  }};
}

export type TeachingModel = ReturnType<typeof buildOntologyGraphModel>;

export function makeForceRequest({ symbols, paths }: Pick<TeachingModel, "symbols" | "paths">) {
  const nodes = symbols.map(s => ({ id: s.id })).sort((a,b) => compareKeys(a.id,b.id));
  const pairs = new Map<string, {source: string; target: string}>();
  for (const path of paths) {
    const [source, target] = [path.source, path.target].sort() as [string, string];
    if (source !== target) pairs.set(source + "|" + target, { source, target });
  }
  const springs = [...pairs.values()].sort((a,b) => compareKeys(a.source,b.source) || compareKeys(a.target,b.target));
  return { nodes, springs };
}

export type GraphPosition = { id: string; x: number; y: number };
export function checkedGraphPositions(nodes: { id: string }[], positions: GraphPosition[]) {
  const map = new Map(positions.map(p => [p.id, p]));
  if (map.size !== nodes.length || map.size !== positions.length) throw Error("OG_FRAME");
  const grid = (x: number) => {
    if (!Number.isFinite(x) || Math.abs(x) > 1e6) throw Error("OG_FRAME");
    return Math.round(Math.fround(x) * 64) || 0;
  };
  return nodes.map(({ id }) => {
    const p = map.get(id);
    if (!p) throw Error("OG_FRAME");
    return { id, x: grid(p.x) / 64, y: grid(p.y) / 64 };
  });
}
