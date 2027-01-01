import * as g from "../scene/index.js";
import * as select from "./select.js";
import * as group from "./groups.js";
import { normalizeViewerState } from "./state.js";
import { setEntityState, resetVisibility } from "./visibility.js";
import { graphProjection } from "./projection.js";
import { createDownload } from "./download.js";
import { reviewProjection } from "./review.js";

/** @param {import('./types').StudioProps} props */
export function createStudio(props) {
  const { dataset } = props;
  const graph = dataset.graph ?? dataset.scene ?? { nodes: [] };
  const index = g.indexNodes(graph);
  const project = graphProjection(dataset, graph);
  const review = reviewProjection(dataset, graph, index);
  const types = g.groupCounts(graph, g.nodeType, dataset.typeCounts);
  const tree = g.buildOntologyTree(types, dataset.taxonomy, g.buildForestList(dataset.forests), dataset.profile?.rootOrder);
  const communities = g.communityStats(graph).live;
  const listeners = new Set();
  const initial = { question: "", reviewQuery: "", checked: [], active: null, source: null };
  let state = normalizeViewerState({ ...initial, ...props.state });
  let answer, request, timer, metrics, disposed = false;
  const download = createDownload(props.download, publish);
  let model;
  let reviewHost = props.review;
  let decisionRequest, decisionError;
  let stale = !!dataset.queue?.stale;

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
    model = { downloadControls: download.controls, decision, state, graphView, comparison, answer, playing: !!timer, tree, types, communities, index,
      graph, dataset, dispatch, onInspectFinding: props.onInspectFinding,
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
    if (!query || !dataset.search) { answer = null; return; }
    request = new AbortController();
    const { signal } = request;
    answer = { pending: true };
    try {
      const result = await dataset.search(query, signal);
      if (!signal.aborted) answer = result;
    } catch {
      if (!signal.aborted) answer = { error: true };
    }
    if (!signal.aborted) publish();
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
      case "open":
        if (!index.has(value)) {
          const members = [...model.graphView.anchors].filter(([, parent]) => parent === value).map(([id]) => id);
          if (members.length) state = select.toggleEntitySet(state, members);
          break;
        }
        state = type === "open"
          ? select.setActiveView(select.focusEntity(state, value), "workspace") : select.toggleEntity(state, value);
        break;
      case "view": stop(); state = { ...select.setActiveView(state, value), source: null }; break;
      case "time": stop(); state = select.setTimeCursor(state, value); break;
      case "play": play(); break;
      case "weak": state = select.setShowWeakLinks(state, !state.options.showWeakLinks); break;
      case "visibility": state = setEntityState(state, intent.key, value); break;
      case "level":
        state = value < 0 ? group.clearOntologyGrouping(state) : group.groupOntologyLevel(state, value,
          g.classIdsAtLevel(dataset.taxonomy, value), types.map(t => t.key));
        break;
      case "focus": state = select.setFocus(state, value); break;
      case "clearCommunities": state = group.clearCommunityGrouping(state); break;
      case "communities":
        state = group.hasCommunityGrouping(state) ? group.clearCommunityGrouping(state)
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
    if ((type !== "source" && before.focusId !== state.focusId) || type === "clear" || type === "open") state = { ...state, source: null };
    props.onIntent?.(intent, state);
    publish();
  }
  publish();
  return {
    dispatch,
    get model() { return model; },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    update(next) {
      if (next.review?.authorized !== reviewHost?.authorized || typeof next.review?.decide !== "function") {
        decisionRequest?.abort();
        decisionRequest = decisionError = undefined;
      }
      const previousState = props.state;
      download.update(next.download);
      reviewHost = next.review;
      props = next;
      if (next.state && next.state !== previousState) state = normalizeViewerState({ ...state, ...next.state });
      publish();
    },
    measure(next) { metrics = next; publish(); },
    destroy() {
      disposed = true;
      stop();
      request?.abort();
      decisionRequest?.abort();
      download.update(undefined);
      listeners.clear();
    },
  };
}
