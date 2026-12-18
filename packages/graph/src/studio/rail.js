// LeftRail, OntologyClassNode, HierarchyTreeNode and TimeScrub projections.
import * as g from "../scene/index.js";
import { displayedEntityState } from "./visibility.js";
import { cumulativeIndentRem } from "./railIndent.js";
import { action, block, field, row, section, slider, text, translate } from "./widgets.js";

export function timeScrub(m) {
  const { graphView: { range }, state, dispatch, playing } = m;
  if (!range) return null;
  const t = translate(m);
  const { min, max } = range;
  const value = state.options.timeCursor ?? max;
  const date = new Date(value);
  return block("stack",
    slider(Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : String(value),
      value, min, max, (max - min) / 200 || 1, v => dispatch({ type: "time", value: v })),
    row(action(playing ? t("Pause") : t("Play", "Lire"), () => dispatch({ type: "play" })),
      action(t("All dates", "Toutes les dates"), () => dispatch({ type: "time", value: null }))));
}

export function rail(m, ui) {
  const { state, dispatch, tree, communities, types, graph, graphView } = m;
  const t = translate(m);
  const send = (type, value) => () => dispatch({ type, value });
  const { nodes, edges = graphView.scene.links ?? [] } = graphView.scene;
  const windowed = graphView.scene.stats?.windowed === true || m.dataset.scene?.stats?.windowed === true;
  const total = m.dataset.corpusNodeCount;
  const knownTotal = Number.isSafeInteger(total) && total > 0 && total >= nodes.length;
  const count = windowed && knownTotal ? nodes.length + t(" of ", " sur ") + total : nodes.length;
  const scope = windowed ? t("Bounded slice · ", "Vue partielle · ") : "";
  const nodeLabel = nodes.length === 1 && !(windowed && knownTotal) ? t(" node", " nœud") : t(" nodes", " nœuds");
  const linkLabel = edges.length === 1 ? t(" link", " lien") : t(" links", " liens");
  const q = state.query.trim().toLowerCase();
  const entities = graph.nodes.filter(n =>
    g.nodeLabel(n).toLowerCase().includes(q) || String(n.id).toLowerCase().includes(q))
    .sort((a, b) => g.nodeLabel(a).localeCompare(g.nodeLabel(b)));
  function facet(key, label, count, depth, button, children, color, shape) {
    const mode = displayedEntityState(state, key);
    const opened = ui.sections[key] ?? false;
    const toggle = () => { ui.sections[key] = !opened; ui.refresh(); };
    const menu = () => { ui.menu = ui.menu === key ? null : key; ui.refresh(); };
    const values = { normal: t("Normal"), grouped: t("Grouped", "Groupé"),
      hidden: t("Hidden", "Masqué"), solo: t("Show only", "Isoler") };
    const controls = row(children && action(opened ? "−" : "+", toggle, opened, label),
      { ...button, color, shape }, text(count, "count"),
      action(mode === "normal" ? "•••" : values[mode], menu, ui.menu === key, label + " · " + values[mode]));
    controls.indent = cumulativeIndentRem(depth);
    return block("branch", controls, ui.menu === key && row(Object.entries(values).map(([value, title]) =>
      action(title, () => { ui.menu = null; dispatch({ type: "visibility", key, value }); }, mode === value))),
      children && opened && children());
  }
  function leaf({ key, count }, depth = 0) {
    return facet(g.groupKeyForType(key), key, count, depth,
      action(key, send("type", key), state.selection.types.includes(key)), null, null,
      g.shapeForType({ type: key }, m.dataset.profile));
  }
  function forest(f, id, depth, path = new Set()) {
    const node = f.hierarchy.nodes_by_id?.[id];
    if (!node || path.has(id)) return null;
    const key = g.groupKeyForHierarchy(f.key, id);
    const raw = g.expandHierarchyRefs([{ forestKey: f.key, nodeId: id }], m.dataset.forests);
    const ids = graph.nodes.filter(n => raw.has(n.registry_record_id)).map(n => n.id);
    const label = node.label ?? id;
    return facet(key, label, ids.length, depth, action(label, send("entities", ids)),
      node.child_ids?.length && (() => node.child_ids.map(c => forest(f, c, depth + 1, new Set([...path, id])))));
  }
  function branch(n, depth = 0) {
    const key = g.groupKeyForOntology(n.id);
    const gather = b => [...b.types.map(r => r.key), ...b.subs.flatMap(gather)];
    const members = new Set(gather(n));
    const ids = graph.nodes.filter(node => members.has(g.nodeType(node))).map(node => node.id);
    return facet(key, n.label, n.count, depth, action(n.label, send("entities", ids)), () => [
      ...n.subs.map(c => branch(c, depth + 1)), ...n.types.map(c => leaf(c, depth + 1)),
      ...n.forests.flatMap(f => f.rootIds.map(id => forest(f, id, depth + 1))),
    ]);
  }
  const limit = ui.limit ?? 50;
  return block("stack",
    field(t("Filter entities", "Filtrer les entités"), state.query, value => dispatch({ type: "query", value })),
    text(scope + count + nodeLabel + " · " + edges.length + linkLabel, "muted"),
    timeScrub(m),
    section(ui, "taxonomy", t("Ontology", "Ontologie"), () => [
      row(tree && action(t("Domain", "Domaine"), send("level", 0)),
        tree && action(t("Subdomain", "Sous-domaine"), send("level", 1)),
        action(t("Type"), send("level", 2)), action(t("Expand", "Déplier"), send("level", -1))),
      ...(tree ? tree.map(n => branch(n)) : types.map(n => leaf(n))),
    ], true),
    section(ui, "groups", t("Communities", "Communautés") + " · " + communities.length, () => [
      action(t("Toggle all groups", "Basculer tous les groupes"), send("communities")),
      ...communities.map(c => facet(g.groupKeyForCommunity(c.key), c.key, c.count, 0,
        action(c.key, send("community", c.key), state.selection.communities.includes(c.key)),
        null, g.colorForGroup(c.groupKey, ui.palette))),
    ], !q),
    section(ui, q ? "matches" : "entities", t("Entities", "Entités") + " · " + entities.length, () => [
      ...entities.slice(0, limit).map(n => action(g.nodeLabel(n), send("entity", n.id),
        state.selection.entities.includes(n.id), g.nodeLabel(n) + " · " + (g.nodeType(n) ?? n.id))),
      limit < entities.length && action(t("Show more", "Voir plus"), () => { ui.limit = limit + 50; ui.refresh(); }),
    ], !!q),
    section(ui, "options", t("Options"), () => [
      action(t("Weak links", "Liens faibles"), send("weak"), state.options.showWeakLinks),
      action(t("Reset visibility", "Réinitialiser la visibilité"), send("reset")),
    ], true));
}
