import * as g from "../scene/index.js";
import * as select from "./select.js";
import * as group from "./groups.js";
import { normalizeViewerState } from "./state.js";
import { setEntityState, resetVisibility } from "./visibility.js";
import { graphProjection } from "./projection.js";
import { createDownload } from "./download.js";
import { reviewProjection } from "./review.js";
import { createReviewActions } from "./reviewActions.js";
import { isSyntheticNode, syntheticGroupKey, levelStateFor, allCommunitiesGrouped } from "./facets.js";

/** @param {import('./types').StudioProps} props */
export function createStudio(props) {
  const { dataset } = props;
  let graph, index, project, review, types, tree, communities, stale;
  let currentDataset = dataset, localQueue = null, mergePlayer = null;
  const listeners = new Set();
  const initial = { question: "", reviewQuery: "", checked: [], active: null, source: null };
  let state = normalizeViewerState({ ...initial, ...props.state });
  let answer, request, timer, metrics, disposed = false;
  let askedQuestion = "";
  function loadDataset(ds) {
    currentDataset = ds;
    localQueue = null;
    graph = ds.graph ?? ds.scene ?? { nodes: [] };
    index = g.indexNodes(graph);
    project = graphProjection(ds, graph);
    review = reviewProjection(ds, graph, index);
    types = g.groupCounts(graph, g.nodeType, ds.typeCounts);
    tree = g.buildOntologyTree(types, ds.taxonomy, g.buildForestList(ds.forests), ds.profile?.rootOrder);
    communities = g.communityStats(graph).live;
    stale = !!ds.queue?.stale;
  }
  loadDataset(dataset);
  const download = createDownload(props.download, publish);
  const patchActions = createReviewActions({
    getPatch: () => props.patch,
    isDisposed: () => disposed,
    isStale: () => stale || !!(localQueue ?? currentDataset?.queue)?.stale,
    setStale: value => { stale = value; },
    hasSide: id => index.has(id),
    getPlayer: () => mergePlayer,
    publish,
    snapshotRows: bulk => {
      const comparison = model?.comparison;
      if (!comparison) return [];
      if (bulk) return comparison.entities.filter(r => state.checked.includes(r.rowId));
      return comparison.active ? [comparison.active] : [];
    },
    onApply: successfulIds => {
      const queue = localQueue ?? currentDataset?.queue;
      if (!queue) return;
      const done = new Set(successfulIds);
      const items = queue.items.filter(r => !done.has(r.rowId));
      localQueue = { ...queue, items, total: Math.max(0, (queue.total ?? queue.items.length) - successfulIds.length) };
      review = reviewProjection({ ...currentDataset, queue: localQueue }, graph, index);
      // Resolved active (projection may pick first row while state.active is null).
      let active = state.active ?? model?.comparison?.active?.rowId ?? null;
      if (active && !items.some(r => r.rowId === active)) active = items[0]?.rowId ?? null;
      else if (!active && done.size) active = items[0]?.rowId ?? null;
      state = { ...state, checked: state.checked.filter(id => !done.has(id)), active };
    },
  });
  let model;
  let reviewHost = props.review;
  let decisionRequest, decisionError;

  function canDecide() {
    return reviewHost?.authorized && typeof reviewHost.decide === "function" && !stale && !decisionRequest;
  }

  async function decide(row, verdict) {
    if (disposed || !canDecide() || !row || row !== model.comparison?.active) return;
    const { leftId, rightId } = row;
    decisionRequest = new AbortController();
    const { signal } = decisionRequest;
    decisionError = undefined;
    const host = reviewHost;
    publish();
    try {
      const result = await host.decide({ leftId, rightId, verdict }, signal);
      if (signal.aborted) return;
      stale = result.stale;
      decisionError = result.refusal;
    } catch {
      if (signal.aborted) return;
      decisionError = true;
    }
    decisionRequest = undefined;
    publish();
  }

  function publish() {
    if (disposed) return;
    const graphView = project(state);
    const comparison = state.activeView === "reconciliation" ? review(state, metrics) : null;
    const decision = { stale, pending: !!decisionRequest, error: decisionError,
      submit: canDecide() && comparison?.active && comparison.active.ambiguousGroup == null
        ? verdict => decide(comparison.active, verdict) : null };
    const patchActionsModel = { enabled: patchActions.enabled, available: patchActions.available,
      pending: patchActions.pending, report: patchActions.report, run: patchActions.run };
    model = { downloadControls: download.controls, decision, patchActions: patchActionsModel,
      queue: localQueue ?? currentDataset?.queue, state, graphView, comparison, answer, playing: !!timer, tree, types, communities, index,
      graph, dataset: currentDataset, dispatch, onInspectFinding: props.onInspectFinding,
      details: props.details, indexSize: props.indexSize, queueStatus: props.queueStatus,
      canOpen: !!props.renderSource, labels: props.labels, locale: props.locale };
    for (const listener of listeners) listener(model);
  }
  function stop() {
    clearInterval(timer);
    timer = undefined;
  }
  function play() {
    const range = model.graphView.range;
    if (timer || !range) return stop();
    const { min, max } = range;
    if ((state.options.timeCursor ?? max) >= max) state = select.setTimeCursor(state, min);
    timer = setInterval(() => {
      const value = Math.min(max, (state.options.timeCursor ?? min) + ((max - min) / 60 || 1));
      if (value >= max) stop();
      state = select.setTimeCursor(state, value);
      props.onIntent?.({ type: "time", value }, state);
      publish();
    }, 200);
  }
  async function search() {
    request?.abort();
    const query = state.question.trim();
    if (query) askedQuestion = query;
    const ds = currentDataset;
    if (!query || !ds?.search) { answer = null; return; }
    request = new AbortController();
    const { signal } = request;
    // The dataset OBJECT is the signal: a new object (even with the same
    // id+revision) supersedes this search, whose callback is the old
    // object's. Identity, never id/revision alone.
    const live = () => !signal.aborted && !disposed && currentDataset === ds;
    answer = { pending: true };
    try {
      const result = await ds.search(query, signal);
      if (live()) answer = result;
    } catch {
      if (live()) answer = { error: true };
    }
    if (live()) publish();
  }
  /** @param {import('./types').StudioIntent} intent */
  function dispatch(intent) {
    if (disposed) return;
    const { type, value } = intent;
    const before = state;
    const actions = {
      type: select.toggleType, community: select.toggleCommunity, entities: select.toggleEntitySet,
      clear: select.clearSelection, query: select.setQuery, reset: resetVisibility,
    };
    if (Object.hasOwn(actions, type)) state = actions[type](state, value);
    else switch (type) {
      case "entity":
      case "open": {
        // A synthetic fold node toggles its group BEFORE any entity lookup:
        // fabricated ids (class/community/type folds) are never selected.
        const displayed = model.graphView.scene.nodes.find(n => n.id === value);
        if (displayed && isSyntheticNode(displayed)) {
          const key = syntheticGroupKey(displayed);
          if (key) state = group.toggleGroupItem(state, key);
          break;
        }
        if (!index.has(value)) {
          const members = [...model.graphView.anchors].filter(([, parent]) => parent === value).map(([id]) => id);
          if (members.length) state = select.toggleEntitySet(state, members);
          break;
        }
        state = type === "open"
          ? select.setActiveView(select.focusEntity(state, value), "workspace") : select.toggleEntity(state, value);
        break;
      }
      case "view": stop(); state = { ...select.setActiveView(state, value), source: null }; break;
      case "time": stop(); state = select.setTimeCursor(state, value); break;
      case "play": play(); break;
      case "weak": state = select.setShowWeakLinks(state, !state.options.showWeakLinks); break;
      case "visibility": state = setEntityState(state, intent.key, value); break;
      case "level": {
        if (value < 0) { state = group.clearOntologyGrouping(state); break; }
        // Tri-state bulk: repeated "all" clears the ontology scope; none and
        // partial both group the whole level (taxonomy members at type level).
        if (levelStateFor(state, currentDataset?.taxonomy, value).state === "all") {
          state = group.clearOntologyGrouping(state);
          break;
        }
        const members = value === 2
          ? (g.typeNamesInTaxonomy(currentDataset?.taxonomy).length ? g.typeNamesInTaxonomy(currentDataset?.taxonomy) : types.map(t => t.key))
          : g.classIdsAtLevel(currentDataset?.taxonomy, value);
        state = group.groupOntologyLevel(state, value, value === 2 ? [] : members, value === 2 ? members : []);
        break;
      }
      case "focus": {
        const displayed = value ? model.graphView.scene.nodes.find(n => n.id === value) : null;
        if (displayed && isSyntheticNode(displayed)) {
          const key = syntheticGroupKey(displayed);
          if (key) state = group.toggleGroupItem(state, key);
        } else state = select.setFocus(state, value);
        break;
      }
      case "clearCommunities": state = group.clearCommunityGrouping(state); break;
      case "communities":
        state = allCommunitiesGrouped(state, communities.map(c => c.key)) ? group.clearCommunityGrouping(state)
          : group.groupAllCommunities(state, communities.map(c => c.key));
        break;
      case "check": state = { ...state, checked: select.toggleIn(state.checked, value) }; break;
      case "selectAll": {
        const ids = model.comparison.entities.map(row => row.rowId);
        const checked = new Set(state.checked);
        const clear = ids.every(id => checked.has(id));
        for (const id of ids) clear ? checked.delete(id) : checked.add(id);
        state = { ...state, checked: [...checked] };
        break;
      }
      case "search": search(); break;
      case "source":
        if (value && !state.selection.entities.includes(value.owner)) return;
        state = { ...state, focusId: value?.owner ?? state.focusId, source: value };
        break;
      case "active": case "question": case "reviewQuery":
        state = { ...state, [type]: value }; break;
    }
    // Inspecting another selected entity keeps the open source; it closes
    // only when its owner leaves the selection, on clear, on a view change
    // (the view case nulls it, and open from another view does too) or on an
    // explicit source close.
    if (state.source && before.source && !state.selection.entities.includes(state.source.owner)) {
      state = { ...state, source: null };
    }
    if (type === "open" && before.activeView !== "workspace" && state.source) state = { ...state, source: null };
    props.onIntent?.(intent, state);
    publish();
  }
  publish();
  return {
    dispatch,
    get model() { return model; },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setMergePlayer(player) { mergePlayer = typeof player === "function" ? player : null; },
    update(next) {
      if (next.review?.authorized !== reviewHost?.authorized || typeof next.review?.decide !== "function") {
        decisionRequest?.abort();
        decisionRequest = decisionError = undefined;
      }
      if (!next.patch?.authorized || typeof next.patch?.run !== "function") patchActions.abort();
      const previousState = props.state;
      const previousDataset = props.dataset;
      download.update(next.download);
      reviewHost = next.review;
      props = next;
      // A replaced dataset (e.g. a window hydrated to the full graph) rebuilds
      // the projection in place; state carried in props survives below and the
      // canvas camera lives outside the controller, so both are kept.
      let rerunAskedSearch = false;
      if (next.dataset && next.dataset !== previousDataset) {
        stop();
        patchActions.reset();
        // Any new dataset object supersedes in-flight search/decide work
        // started against the previous object — even when id+revision are
        // unchanged (window and full scene of one load may share both).
        request?.abort();
        request = undefined;
        decisionRequest?.abort();
        decisionRequest = decisionError = undefined;
        answer = undefined;
        loadDataset(next.dataset);
        // A search already asked for the still-current question must show
        // its answer on the new dataset, not vanish with the old answer:
        // re-ask it below once any carried state has been merged.
        rerunAskedSearch = !!askedQuestion;
      }
      if (next.state && next.state !== previousState) state = normalizeViewerState({ ...state, ...next.state });
      if (rerunAskedSearch && state.question.trim() === askedQuestion) search();
      publish();
    },
    measure(next) { metrics = next; publish(); },
    destroy() {
      disposed = true;
      stop();
      request?.abort();
      patchActions.abort();
      decisionRequest?.abort();
      download.update(undefined);
      listeners.clear();
    },
  };
}
