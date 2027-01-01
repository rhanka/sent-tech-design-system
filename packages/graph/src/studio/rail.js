// LeftRail, OntologyClassNode, HierarchyTreeNode and TimeScrub projections.
import * as g from "../scene/index.js";
import { displayedEntityState, soloActive, hasAnyVisibilityOverride } from "./visibility.js";
import { hasOntologyGrouping, hasCommunityGrouping } from "./groups.js";
import { cumulativeIndentRem } from "./railIndent.js";
import { entitiesByType, levelStateFor, allCommunitiesGrouped } from "./facets.js";
import { action, block, field, row, section, slider, text, translate } from "./widgets.js";

export function timeScrub(m) {
  const { graphView: { range }, state, dispatch, playing } = m;
  if (!range) return null;
  const t = translate(m);
  const { min, max } = range;
  const cursor = state.options.timeCursor ?? null;
  const value = cursor ?? max;
  const fmt = ms => {
    const date = new Date(ms);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : String(ms);
  };
  const off = action(t("Off", "Désactivé"),
    () => { if (cursor != null) dispatch({ type: "time", value: null }); },
    false, t("Off", "Désactivé"));
  off.disabled = cursor == null;
  return block("stack",
    text(t("Time scrub", "Exploration temporelle"), "heading"),
    text(cursor == null ? t("All dates", "Toutes les dates") : fmt(cursor), "muted"),
    slider(t("Time cursor", "Curseur temporel"),
      value, min, max, (max - min) / 200 || 1, v => dispatch({ type: "time", value: v })),
    row(action(playing ? t("Pause") : t("Play", "Lire"), () => dispatch({ type: "play" }), playing),
      off),
    row(text(fmt(min), "muted"), text(fmt(max), "muted")));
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
  const grouped = entitiesByType(graph.nodes, q);
  const matched = grouped.reduce((n, grp) => n + grp.count, 0);
  const communityInfo = g.communityStats(graph);
  const split = g.splitGroupedKeys(state.options.groupBy.grouped);
  const absorption = g.ontologyAbsorption(m.dataset.taxonomy, new Set(split.ontologyClassIds));
  const rawToLabel = new Map();
  for (const n of graph.nodes) {
    const raw = n.registry_record_id;
    if (typeof raw === "string" && raw && !rawToLabel.has(raw)) rawToLabel.set(raw, g.nodeLabel(n));
  }
  function facet(key, label, count, depth, button, children, color, shape, absorbedBy = null) {
    const mode = displayedEntityState(state, key);
    const opened = ui.sections[key] ?? false;
    const disabled = absorbedBy != null;
    const values = { normal: t("Normal"), grouped: t("Grouped", "Groupé"),
      hidden: t("Hidden", "Masqué"), solo: t("Show only", "Isoler") };
    const stateTitle = disabled
      ? t(`grouped by parent ${absorbedBy}`, `groupé par le parent ${absorbedBy}`)
      : label + " · " + values[mode];
    const stateButton = action(mode === "normal" ? "•••" : values[mode], () => {
      if (disabled) return;
      ui.menu = ui.menu === key ? null : key;
      ui.refresh();
    }, ui.menu === key, stateTitle);
    stateButton.disabled = disabled;
    stateButton.visibilityKey = key;
    stateButton.mode = mode;
    stateButton.dim = soloActive(state) && mode !== "solo";
    stateButton.reveal = () => {
      if (disabled || ui.menu === key) return;
      ui.menu = key;
      ui.refresh();
    };
    stateButton.dismiss = () => {
      if (ui.menu !== key) return;
      ui.menu = null;
      ui.refresh();
    };
    stateButton.choose = value => {
      if (disabled || !Object.hasOwn(values, value)) return;
      ui.menu = null;
      dispatch({ type: "visibility", key, value });
    };
    const controls = row(children && action(opened ? "−" : "+", () => {
      ui.sections[key] = !opened;
      ui.refresh();
    }, opened, label),
      { ...button, color, shape }, text(count, "count"), stateButton);
    controls.indent = cumulativeIndentRem(depth);
    const branchWidget = block("branch", controls,
      ui.menu === key && !disabled && row(Object.entries(values).map(([value, title]) =>
        action(title, () => stateButton.choose(value), mode === value))),
      children && opened && children());
    branchWidget.visibilityKey = key;
    branchWidget.mode = mode;
    branchWidget.dim = stateButton.dim;
    branchWidget.reveal = stateButton.reveal;
    branchWidget.dismiss = stateButton.dismiss;
    branchWidget.choose = stateButton.choose;
    branchWidget.indent = cumulativeIndentRem(depth);
    return branchWidget;
  }
  function leaf({ key, count }, depth = 0, absorbedBy = null) {
    const shape = g.shapeForType({ type: key }, m.dataset.profile);
    const button = action(key, send("type", key), state.selection.types.includes(key), key);
    button.variant = g.variantForType({ type: key }, m.dataset.profile);
    button.isBox = g.isBoxShape(shape);
    return facet(g.groupKeyForType(key), key, count, depth, button, null, null, shape, absorbedBy);
  }
  function orphanNote(f) {
    const orphans = f.orphanCount || 0;
    const dangling = f.danglingCount || 0;
    if (!orphans && !dangling) return [];
    return [text(t(`${orphans} orphan${orphans === 1 ? "" : "s"} · ${dangling} unjoined arc${dangling === 1 ? "" : "s"}`,
      `${orphans} orphelin${orphans === 1 ? "" : "s"} · ${dangling} arc${dangling === 1 ? "" : "s"} non joint${dangling === 1 ? "" : "s"}`), "muted")];
  }
  function forest(f, id, depth, path = new Set(), absorbedBy = null) {
    const node = f.hierarchy.nodes_by_id?.[id];
    if (!node || path.has(id)) return null;
    const key = g.groupKeyForHierarchy(f.key, id);
    const raw = g.expandHierarchyRefs([{ forestKey: f.key, nodeId: id }], m.dataset.forests);
    const ids = graph.nodes.filter(n => raw.has(n.registry_record_id)).map(n => n.id);
    const entryLabel = typeof node.label === "string" && node.label ? node.label : null;
    const label = entryLabel ?? rawToLabel.get(id) ?? id;
    const rowTitle = label === String(id) ? label : `${id} ${label}`;
    const childAbsorbedBy = absorbedBy
      ?? (displayedEntityState(state, key) === "grouped" ? rowTitle : null);
    return facet(key, rowTitle, ids.length, depth, action(rowTitle, send("entities", ids), undefined, rowTitle),
      node.child_ids?.length && (() => node.child_ids.map(c =>
        forest(f, c, depth + 1, new Set([...path, id]), childAbsorbedBy))),
      null, null, absorbedBy);
  }
  function forestChildren(n, depth, absorbedBy) {
    if (n.forests.length === 1) {
      const f = n.forests[0];
      return [...f.rootIds.map(id => forest(f, id, depth, new Set(), absorbedBy)), ...orphanNote(f)];
    }
    return n.forests.flatMap(f => [
      section(ui, `forest:${n.id}:${f.key}`, `${f.label} · ${f.nodeCount}`, () => [
        ...f.rootIds.map(id => forest(f, id, depth + 1, new Set(), absorbedBy)),
        ...orphanNote(f),
      ]),
    ]);
  }
  function branch(n, depth = 0, absorbedBy = null) {
    const key = g.groupKeyForOntology(n.id);
    const abs = absorption.get(n.id);
    const ownAbsorbedBy = absorbedBy ?? (abs?.absorbed ? abs.byLabel : null);
    const childAbsorbedBy = ownAbsorbedBy ?? (split.ontologyClassIds.includes(n.id) ? n.label : null);
    const gather = b => [...b.types.map(r => r.key), ...b.subs.flatMap(gather)];
    const members = new Set(gather(n));
    const ids = graph.nodes.filter(node => members.has(g.nodeType(node))).map(node => node.id);
    return facet(key, n.label, n.count, depth, action(n.label, send("entities", ids)), () => [
      ...forestChildren(n, depth + 1, childAbsorbedBy),
      ...n.subs.map(c => branch(c, depth + 1, childAbsorbedBy)),
      ...n.types.map(c => leaf(c, depth + 1, childAbsorbedBy)),
    ], null, null, ownAbsorbedBy);
  }
  const levelButton = (level, en, fr) => {
    const ls = levelStateFor(state, m.dataset.taxonomy, level);
    const view = g.levelButtonView(ls);
    const label = view.showBadge ? `${t(en, fr)} ${view.badge}` : t(en, fr);
    const title = view.showBadge
      ? t(`Group all to ${en} (${ls.done} of ${ls.total} grouped)`, `Grouper tout par ${fr} (${ls.done} sur ${ls.total} groupés)`)
      : t(`Group all to ${en}`, `Grouper tout par ${fr}`);
    return action(label, send("level", level), view.ariaPressed === "true", title);
  };
  const limit = ui.limit ?? 50;
  const ungroupOntology = action(t("Ungroup all", "Tout dégrouper"), send("level", -1), false,
    t("Ungroup all ontology", "Tout dégrouper (ontologie)"));
  ungroupOntology.disabled = !hasOntologyGrouping(state);
  const groupAllCommunities = allCommunitiesGrouped(state, communities.map(c => c.key));
  const ungroupCommunities = action(t("Ungroup all", "Tout dégrouper"), send("clearCommunities"), false,
    t("Ungroup all communities", "Tout dégrouper (communautés)"));
  ungroupCommunities.disabled = !hasCommunityGrouping(state);
  const resetVisibilityButton = action(t("Reset visibility", "Réinitialiser la visibilité"), send("reset"));
  resetVisibilityButton.disabled = !hasAnyVisibilityOverride(state);
  return block("stack",
    field(t("Filter entities", "Filtrer les entités"), state.query, value => dispatch({ type: "query", value })),
    text(scope + count + nodeLabel + " · " + edges.length + linkLabel, "muted"),
    q && text(t(`${matched} of ${graph.nodes.length} nodes`, `${matched} sur ${graph.nodes.length} nœuds`), "muted"),
    text(communities.length === 1 ? t("1 group", "1 groupe")
      : t(`${communities.length} groups`, `${communities.length} groupes`), "muted"),
    communityInfo.isolatedCount > 0 && text(t(
      `Isolated · ${communityInfo.isolatedCount} · degree-0, excluded from the count`,
      `Isolés · ${communityInfo.isolatedCount} · degré 0, exclus du compte`), "muted"),
    timeScrub(m),
    section(ui, "taxonomy", t("Ontology", "Ontologie"), () => [
      tree && row(levelButton(0, "Domain", "Domaine"), levelButton(1, "Sub-domain", "Sous-domaine"),
        levelButton(2, "Type", "Type"), action(t("Expand", "Déplier"), send("level", -1))),
      tree && row(ungroupOntology),
      ...(tree ? tree.map(n => branch(n))
        : types.length ? types.map(n => leaf(n))
        : [text(t("No types.", "Aucun type."), "muted")]),
    ], true),
    section(ui, "groups", t("Communities", "Communautés") + " · " + communities.length, () =>
      communities.length ? [
        action(t("Group all communities", "Grouper toutes les communautés"), send("communities"),
          groupAllCommunities, t("Group all communities", "Grouper toutes les communautés")),
        ungroupCommunities,
        ...communities.map(c => facet(g.groupKeyForCommunity(c.key), c.key, c.count, 0,
          action(c.key, send("community", c.key), state.selection.communities.includes(c.key), c.key),
          null, g.colorForGroup(c.groupKey, ui.palette))),
      ] : [text(t("No communities.", "Aucune communauté."), "muted")], !q && communities.length > 0),
    section(ui, q ? "matches" : "entities", t("Entities", "Entités") + " · " + matched, () =>
      matched ? grouped.map(grp => section(ui, `entity-type:${grp.type}`, `${grp.type} · ${grp.count}`, () => [
        ...grp.items.slice(0, limit).map(item => action(item.label, send("entity", item.id),
          state.selection.entities.includes(item.id), item.label + " · " + (g.nodeType(item.node) ?? item.id))),
        limit < grp.items.length && action(t("Show more", "Voir plus"), () => { ui.limit = limit + 50; ui.refresh(); }),
      ], !!q))
        : [text(t("No matching entities.", "Aucune entité correspondante."), "muted")], !!q),
    section(ui, "options", t("Options"), () => [
      action(t("Weak links", "Liens faibles"), send("weak"), state.options.showWeakLinks),
      resetVisibilityButton,
    ], true));
}
