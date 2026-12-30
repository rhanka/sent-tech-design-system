import type {
  Count, Link, LinkGroup, NavigatorIntent, ObjectHead, ObjectRecord, Page, Passage, Row, SearchQuery,
  Start, StudioCan, StudioConfig, StudioDataSource, StudioEditor, TableQuery,
} from "./contract.js";
import { StudioDataError } from "./errors.js";
import { evidenceWords, passageKey, previewKey, type OpenPassage } from "./evidence.js";
import { groupChoice, groupPreview, groupQuestion, groupSentence, pageSize, preview, type ObjectPlace } from "./groups.js";
import { createCache, createRequests, systemClock, type NavigatorClock } from "./requests.js";
import {
  back, go, initialState, objectPlace, tablePlace, type NavigatorAction, type NavigatorPlace,
  type NavigatorState, type PassageRef,
} from "./state.js";
import { stateMark } from "./states.js";
import { buildNavigatorView, groupSlot, sourceSlot, type GroupPage, type NavigatorContent, type NavigatorWidget } from "./view.js";
import { navigatorWords, type NavigatorLabels, type NavigatorLocale } from "./words.js";

export interface StudioNavigatorProps<Capability = unknown> {
  dataSource: StudioDataSource;
  config: StudioConfig;
  state?: NavigatorState;
  locale?: NavigatorLocale;
  labels?: NavigatorLabels;
  can?: StudioCan;
  editor?: StudioEditor<Capability>;
  onIntent?(event: NavigatorIntent, next: NavigatorState): void;
  onStateChange?(next: NavigatorState): void;
  renderSource?(passage: Passage): unknown;
  clock?: NavigatorClock;
}

export interface NavigatorSnapshot {
  state: NavigatorState;
  widgets: NavigatorWidget[];
  focus?: { target: "title"; sequence: number; scroll: number };
  clipboard?: { text: string; sequence: number };
}

export interface StudioNavigator<Capability = unknown> {
  /** Attach from the client. Snapshot construction alone performs no reads. */
  start(): void;
  snapshot(): NavigatorSnapshot;
  dispatch(action: NavigatorAction): void;
  subscribe(listener: (snapshot: NavigatorSnapshot) => void): () => void;
  update(props: Partial<StudioNavigatorProps<Capability>>): void;
  destroy(): void;
}

export function createStudioNavigator<Capability>(initial: StudioNavigatorProps<Capability>): StudioNavigator<Capability> {
  let props = initial;
  let state = structuredClone(props.state ?? initialState(props.config));
  let words = navigatorWords(props.locale ?? "fr", props.labels);
  let revision: Start | undefined;
  let content: NavigatorContent | undefined;
  let contentPath: NavigatorPlace[] = [];
  let mounted = false;
  let destroyed = false;
  let changed = false;
  let sequence = 0;
  let focus: NavigatorSnapshot["focus"];
  let clipboard: NavigatorSnapshot["clipboard"];
  let pendingFocus = state.place.scroll > 0;
  let focusReady = false;
  const restoringGroups = new Set<string>();
  let pendingObjectIntent: string | undefined;
  let pageIndex = 0;
  const listeners = new Set<(snapshot: NavigatorSnapshot) => void>();
  const groups = new Map<string, GroupPage>();
  const evidence = new Map<string, OpenPassage>();
  const review = new Map<number, Count>();
  const groupRequests = new Set<string>();
  const evidenceRequests = new Set<string>();
  const records = createCache<ObjectRecord>(100);
  const pages = createCache<Page<ObjectHead> | Page<Row> | Page<Link>>(200);

  const requests = createRequests({ after: (delay, callback) => (props.clock ?? systemClock).after(delay, callback) }, notify, () => {
    changed = true;
    requests.clear();
    notify();
  });

  function snapshot(): NavigatorSnapshot {
    return {
      state: structuredClone(state), focus, clipboard,
      widgets: buildNavigatorView({
        start: revision, state, path: contentPath, content, config: props.config, words, status: requests.statuses,
        resultPending: (state.place.screen === "table" || state.place.screen === "search")
          && state.place.screen === content?.screen && !displayedPlace(),
        changed, review, pageIndex, groups, evidence, can: props.can, sourceSlot: props.renderSource !== undefined,
        objectName: id => records.peek(id)?.head.name,
      }),
    };
  }

  function notify() {
    if (pendingFocus && focusReady && !changed && [...restoringGroups].every(slot => !requests.busy(slot))) {
      focus = { target: "title", sequence: ++sequence, scroll: state.place.scroll };
      pendingFocus = false;
      restoringGroups.clear();
    }
    if (destroyed || !listeners.size) return;
    const frame = snapshot();
    for (const listener of listeners) listener(frame);
  }

  function publishState() {
    props.onStateChange?.(structuredClone(state));
  }

  function replacePlace(place: NavigatorPlace) {
    state = { ...state, place };
    if (place.screen === "object" && content?.screen === "object" && place.id === content.record.head.id) {
      content = { ...content, place };
    }
    publishState();
  }

  function emit(event: NavigatorIntent) {
    props.onIntent?.(event, structuredClone(state));
  }

  function displayedPlace() {
    const place = state.place;
    if (content?.screen !== place.screen) return false;
    if (content.screen === "entry") return true;
    if (content.screen === "object") return place.screen === "object" && content.record.head.id === place.id;
    if (content.screen === "table" && place.screen === "table") {
      return JSON.stringify(tableQuery(content.place)) === JSON.stringify(tableQuery(place));
    }
    return content.screen === "search" && place.screen === "search"
      && JSON.stringify(searchQuery(content.place)) === JSON.stringify(searchQuery(place));
  }

  function currentRecord() {
    return content?.screen === "object" && state.place.screen === "object" && content.record.head.id === state.place.id
      ? { place: state.place, record: content.record } : undefined;
  }

  function sameVersion<T extends { version: string }>(value: T, version: string): T {
    if (value.version !== version) throw new StudioDataError("version-changed");
    return value;
  }

  function open() {
    const source = props.dataSource;
    requests.run("open", async signal => {
      const start = await source.open(signal);
      if (!/^studio-data\/0(?:\.\d+)?$/u.test(start.schema)) throw new StudioDataError("invalid");
      return start;
    }, start => {
      if (changed || (revision && revision.version !== start.version)) {
        records.clear();
        pages.clear();
        review.clear();
        pageIndex = 0;
        cancelDetails();
        content = undefined;
        contentPath = [];
        groups.clear();
        evidence.clear();
        pendingFocus = true;
        focusReady = false;
        if (state.place.screen === "table" || state.place.screen === "search") {
          state = { ...state, place: { ...state.place, pagination: undefined } };
        }
      }
      changed = false;
      revision = start;
      records.useVersion(start.version);
      pages.useVersion(start.version);
      loadScreen();
      notify();
    });
  }

  function cancelDetails() {
    restoringGroups.clear();
    for (const slot of groupRequests) requests.cancel(slot);
    for (const slot of evidenceRequests) requests.cancel(slot);
    requests.cancel("copy");
    groupRequests.clear();
    evidenceRequests.clear();
  }

  function navigate(next: NavigatorState, objectIntent?: string, focusTitle = true) {
    if (next === state) return;
    cancelDetails();
    if (state.place.screen !== "entry") requests.cancel(state.place.screen);
    else for (const index of (props.config.toReview ?? []).keys()) {
      requests.cancel(JSON.stringify(["review", index]));
    }
    state = next;
    pendingFocus = focusTitle;
    focusReady = false;
    pendingObjectIntent = objectIntent;
    pageIndex = 0;
    publishState();
    if (!changed) loadScreen();
    notify();
  }

  function accept(next: NavigatorContent) {
    const wasObject = content?.screen === "object";
    content = next;
    contentPath = state.path;
    focusReady = true;
    if (next.screen === "object") {
      groups.clear();
      evidence.clear();
      if (pendingObjectIntent === next.record.head.id) {
        pendingObjectIntent = undefined;
        emit({ type: "open-object", object: next.record.head.id, version: next.record.version });
      }
      for (const group of next.record.groups) {
        const choice = groupChoice(next.place, group);
        if (!choice.open) continue;
        if (pendingFocus && next.place.scroll > 0) {
          restoringGroups.add(groupSlot(group.id));
          if (next.place.rejected && group.hidden) restoringGroups.add(groupSlot(group.id, true));
        }
        loadGroup(next.place, next.record, group, undefined, false, choice.shown ?? 0);
        loadGroup(next.place, next.record, group, true, false, choice.rejectedShown ?? 0);
      }
      for (const ref of next.place.passages) if (ref.group === undefined) loadEvidence(ref);
    } else if (wasObject) {
      groups.clear();
      evidence.clear();
    }
    if (next.screen === "entry") {
      // Publish the entry before asking for the review totals.
      notify();
      loadReviews();
    }
  }

  function searchQuery(place: Extract<NavigatorPlace, { screen: "search" }>): SearchQuery {
    const reviewItem = place.review === undefined ? undefined : props.config.toReview?.[place.review];
    return {
      text: place.text, types: reviewItem?.type ? [reviewItem.type] : undefined,
      states: reviewItem?.states, filters: reviewItem?.filters,
    };
  }

  function tableQuery(place: Extract<NavigatorPlace, { screen: "table" }>): TableQuery {
    const type = Object.hasOwn(props.config.types, place.type) ? props.config.types[place.type] : undefined;
    const filters = place.text.trim() ? [...place.filters, { by: "name", in: [place.text] }] : place.filters;
    return { type: place.type, columns: type?.columns ?? [], sort: place.sort, filters };
  }

  function loadScreen(page?: { index: number; after: string[] }) {
    if (!mounted || !revision || changed) return;
    const place = state.place;
    const version = revision.version;
    const source = props.dataSource;
    if (place.screen === "entry") {
      accept({ screen: "entry" });
      return;
    }
    if (place.screen === "object") {
      const cached = records.get(place.id);
      if (cached) {
        accept({ screen: "object", place, record: cached });
        return;
      }
      requests.run("object", async signal => {
        const record = sameVersion(await source.read(place.id, signal), version);
        if (record.head.id !== place.id || record.groups.some(group => group.first.length > groupPreview)) {
          throw new StudioDataError("invalid");
        }
        return record;
      }, record => {
        records.set(place.id, record);
        accept({ screen: "object", place, record });
      });
      return;
    }
    const afters = page?.after ?? (place.pagination?.version === version ? place.pagination.after : []);
    const index = page?.index ?? afters.length;
    const after = index > 0 ? afters[index - 1] : undefined;
    const query = place.screen === "search" ? searchQuery(place) : tableQuery(place);
    const key = JSON.stringify([place.screen, query, after, pageSize]);
    const cached = pages.get(key) as Page<ObjectHead> | Page<Row> | undefined;
    const pagePlace = place;
    function show(page: Page<ObjectHead> | Page<Row>) {
      pageIndex = index;
      const pagination = index ? { version, after: afters.slice(0, index) } : undefined;
      const prior = state.place;
      const nextPlace = { ...pagePlace, pagination, scroll: prior.scroll };
      state = { ...state, place: nextPlace };
      if (nextPlace.screen === "search") accept({ screen: "search", place: nextPlace, page: page as Page<ObjectHead> });
      else accept({ screen: "table", place: nextPlace, page: page as Page<Row> });
      if (pagePlace.pagination?.after.length !== pagination?.after.length) publishState();
    }
    if (cached) {
      requests.cancel(place.screen);
      show(cached);
      return;
    }
    requests.run(place.screen, async signal => {
      const request = { size: pageSize, after, version };
      const page = place.screen === "search"
        ? await source.search(query as SearchQuery, request, signal)
        : await source.table(query as TableQuery, request, signal);
      if (page.items.length > pageSize || (after !== undefined && page.next === after)) throw new StudioDataError("invalid");
      return sameVersion(page, version);
    }, page => {
      pages.set(key, page);
      show(page);
    });
  }

  function reviewPlace(index: number): NavigatorPlace | undefined {
    const item = props.config.toReview?.[index];
    if (!item) return undefined;
    if (item.type && !item.states?.length) return tablePlace(item.type, index, item.filters);
    return { screen: "search", text: "", review: index, scroll: 0 };
  }

  function loadReviews() {
    if (!revision || changed || content?.screen !== "entry") return;
    const source = props.dataSource;
    const version = revision.version;
    for (const [index, item] of (props.config.toReview ?? []).entries()) {
      if (review.has(index) || (item.type && !Object.hasOwn(revision.types, item.type))) continue;
      const place = reviewPlace(index);
      if (place?.screen !== "table" && place?.screen !== "search") continue;
      requests.run(JSON.stringify(["review", index]), async signal => {
        const request = { size: 1, version };
        const page = place.screen === "table" ? await source.table(tableQuery(place), request, signal)
          : await source.search(searchQuery(place), request, signal);
        return sameVersion(page, version).total;
      }, total => review.set(index, total));
    }
  }

  function loadGroup(place: ObjectPlace, record: ObjectRecord, group: LinkGroup, hidden?: true, more = false, restore = 0) {
    if (changed || !groupChoice(place, group).open || (hidden && (!place.rejected || !group.hidden))) return;
    const query = groupQuestion(place, group.id, hidden);
    const key = JSON.stringify(query);
    const slot = groupSlot(group.id, hidden);
    const current = groups.get(slot);
    if (current?.key === key && !more) {
      syncGroupPassages(group);
      return;
    }
    const unfiltered = !query.hidden && !query.state && !query.text;
    const first = unfiltered ? preview(record, group) : undefined;
    if (!more && first) {
      requests.cancel(slot);
      groups.set(slot, { key, page: first });
      syncGroupPassages(group);
      if (first.next && first.items.length < restore) loadGroup(place, record, group, hidden, true, restore);
      return;
    }
    const previous = current?.key === key ? current.page : first;
    const after = more ? previous?.next : undefined;
    if (more && (!after || (!restore && requests.busy(slot)))) return;

    const size = more ? pageSize : groupPreview;
    const cacheKey = JSON.stringify(["group", key, after, size]);
    const cached = pages.get(cacheKey) as Page<Link> | undefined;
    function show(page: Page<Link>) {
      const items = more ? [...(previous?.items ?? []), ...page.items] : page.items;
      groups.set(slot, { key, page: { ...page, items } });
      syncGroupPassages(group);
      if (restore && items.length < restore && page.next) {
        loadGroup(place, record, group, hidden, true, restore);
      } else if (more && !restore && state.place.screen === "object") {
        const choice = { ...groupChoice(state.place, group), [hidden ? "rejectedShown" : "shown"]: items.length };
        replacePlace({ ...state.place, groups: [...state.place.groups.filter(item => item.id !== group.id), choice] });
      }
    }
    if (cached) {
      requests.cancel(slot);
      show(cached);
      return;
    }
    groupRequests.add(slot);
    const source = props.dataSource;
    requests.run(slot, async signal => {
      const page = await source.neighbours(query, { size, after, version: record.version }, signal);
      if (page.items.length > size || (after !== undefined && page.next === after)) throw new StudioDataError("invalid");
      return sameVersion(page, record.version);
    }, page => {
      pages.set(cacheKey, page);
      show(page);
    });
  }

  function syncGroupPassages(group: LinkGroup) {
    const current = currentRecord();
    if (!current) return;
    const { place } = current;
    const refs = place.passages.filter(ref => ref.group === group.id);
    if (!refs.length) return;
    const query = groupQuestion(place, group.id);
    const active = groups.get(groupSlot(group.id));
    const visible = active?.key === JSON.stringify(query) ? active.page.items : query.state || query.text ? [] : group.first;
    const hiddenPage = groups.get(groupSlot(group.id, true));
    const hidden = place.rejected && hiddenPage?.key === JSON.stringify(groupQuestion(place, group.id, true))
      ? hiddenPage.page.items : [];
    const open = groupChoice(place, group).open;
    for (const ref of refs) {
      if (open && [...visible, ...hidden].some(link => link.id === ref.link)) loadEvidence(ref);
      else closePassage(ref);
    }
  }

  function loadEvidence(ref: PassageRef) {
    if (changed) return;
    const slot = passageKey(ref);
    if (evidence.has(slot) || requests.busy(slot)) return;
    evidenceRequests.add(slot);
    const source = props.dataSource;
    requests.run(slot, async signal => {
      const items = await source.evidence([ref.id], signal);
      const item = items[0];
      if (items.length !== 1 || item?.id !== ref.id) throw new StudioDataError("invalid");
      return item;
    }, item => {
      evidence.set(slot, { evidence: item });
      if (item.excerpt !== "from-host") return;
      const key = previewKey(ref);
      evidenceRequests.add(key);
      requests.run(key, signal => source.passage(ref.id, signal), preview => {
        const current = evidence.get(slot);
        if (current) evidence.set(slot, { ...current, preview: { citation: preview.citation } });
      });
    });
  }

  function closePassage(ref: PassageRef) {
    const slot = passageKey(ref);
    for (const key of [slot, previewKey(ref), sourceSlot(ref)]) {
      requests.cancel(key);
      evidenceRequests.delete(key);
    }
    evidence.delete(slot);
  }

  function togglePassage(place: ObjectPlace, ref: PassageRef) {
    const slot = passageKey(ref);
    const open = place.passages.some(item => passageKey(item) === slot);
    replacePlace({ ...place, passages: open
      ? place.passages.filter(item => passageKey(item) !== slot) : [...place.passages, ref] });
    if (open) closePassage(ref);
    else loadEvidence(ref);
  }

  function openSource(place: ObjectPlace, record: ObjectRecord, ref: PassageRef) {
    const slot = passageKey(ref);
    const loaded = evidence.get(slot);
    if (changed || props.can?.("open-source", place.id) !== "allowed"
      || !loaded || loaded.evidence.excerpt === "withheld" || !place.passages.some(item => passageKey(item) === slot)) return;
    const source = props.dataSource;
    const sourceRequest = sourceSlot(ref);
    evidenceRequests.add(sourceRequest);
    emit({ type: "open-source", object: place.id, link: ref.link, evidence: ref.id, version: record.version });
    requests.run(sourceRequest, signal => source.passage(ref.id, signal), passage => {
      const current = evidence.get(slot);
      if (current && props.can?.("open-source", place.id) === "allowed") {
        evidence.set(slot, { ...current, source: passage });
      }
    });
  }

  function copy(place: ObjectPlace, record: ObjectRecord, group: LinkGroup, link: Link) {
    const collect = (value: Link | NonNullable<Link["others"]>[number]): string[] =>
      [...value.evidence, ...(value.others?.flatMap(collect) ?? [])];
    const ids = [...new Set(collect(link))];
    const sentence = groupSentence(group, props.config, words);
    const label = stateMark(link.state, props.config, words).label;
    const target = link.value ? [link.value.name] : link.others?.flatMap(other => other.value ? [other.value.name] : []) ?? [];
    const source = props.dataSource;
    requests.run("copy", async signal => {
      const items = ids.length ? await source.evidence(ids, signal) : [];
      const returned = new Set(items.map(item => item.id));
      if (items.length !== ids.length || ids.some(id => !returned.has(id))) throw new StudioDataError("invalid");
      return items;
    }, passages => {
      const places = passages.length ? [...new Set(passages.map(item => evidenceWords({ evidence: item }, words).place))]
        : [words.word("noPlace")];
      clipboard = { text: [[record.head.name, sentence, ...target].join(" "), label, ...places].join(" · "), sequence: ++sequence };
    });
  }

  function objectAction(action: NavigatorAction) {
    const current = currentRecord();
    if (!current) return;
    const { place, record } = current;
    switch (action.type) {
      case "tab":
        if (place.tab === action.tab) return;
        replacePlace({ ...place, tab: action.tab });
        emit({ type: "change-view", view: action.tab, object: place.id, version: record.version });
        return;
      case "fold": replacePlace({ ...place, folds: place.folds.includes(action.key)
        ? place.folds.filter(key => key !== action.key) : [...place.folds, action.key] }); return;
      case "passage": togglePassage(place, action.ref); return;
      case "source": openSource(place, record, action.ref); return;
      case "state-filter":
      case "rejected": {
        const next = action.type === "state-filter" ? {
          ...place, state: action.state, groups: action.state === place.state ? place.groups
            : place.groups.map(({ id, open, text }) => ({ id, open, text })),
        } : { ...place, rejected: !place.rejected };
        replacePlace(next);
        for (const group of record.groups) {
          if (!next.rejected) requests.cancel(groupSlot(group.id, true));
          if (action.type === "state-filter" && next.state !== place.state) {
            requests.cancel(groupSlot(group.id));
            requests.cancel(groupSlot(group.id, true));
            loadGroup(next, record, group);
          }
          if (next.rejected) loadGroup(next, record, group, true);
          else syncGroupPassages(group);
        }
        return;
      }
      case "copy":
      case "group":
      case "group-more":
      case "group-text": {
        const group = record.groups.find(group => group.id === (action.type === "copy" ? action.group : action.id));
        if (!group) return;
        if (action.type === "group-more") { loadGroup(place, record, group, action.rejected, true); return; }
        if (action.type === "copy") {
          if (action.object !== place.id || action.version !== record.version) return;
          const visible = groups.get(groupSlot(group.id))?.page.items ?? group.first;
          const rejected = place.rejected ? groups.get(groupSlot(group.id, true))?.page.items ?? [] : [];
          const line = [...visible, ...rejected].find(link => link.id === action.link);
          if (line) copy(place, record, group, line);
          return;
        }
        const choice = groupChoice(place, group);
        if (action.type === "group-text" && (choice.text ?? "") === action.text) return;
        const detail = action.type === "group" ? { ...choice, open: !choice.open }
          : { id: choice.id, open: choice.open, text: action.text };
        const next = { ...place, groups: [...place.groups.filter(existing => existing.id !== group.id), detail] };
        replacePlace(next);
        if (action.type === "group-text" && choice.text !== action.text) {
          requests.cancel(groupSlot(group.id));
          requests.cancel(groupSlot(group.id, true));
        }
        if (!detail.open) {
          requests.cancel(groupSlot(group.id));
          requests.cancel(groupSlot(group.id, true));
          syncGroupPassages(group);
          return;
        }
        if (action.type === "group") emit({ type: "open-group", object: place.id, group: group.id, version: record.version });
        loadGroup(next, record, group, undefined, false, detail.shown);
        loadGroup(next, record, group, true, false, detail.rejectedShown);
        return;
      }
    }
  }

  function dispatch(action: NavigatorAction) {
    if (destroyed) return;
    const place = state.place;
    switch (action.type) {
      case "home": navigate(go(state, { screen: "entry", scroll: 0 })); return;
      case "table": navigate(go(state, tablePlace(action.objectType))); return;
      case "object":
        if (place.screen !== "object" || place.id !== action.id) navigate(go(state, objectPlace(action.id)), action.id);
        return;
      case "back": navigate(back(state, action.index)); return;
      case "review": {
        const target = reviewPlace(action.index);
        if (target) navigate(go(state, target));
        return;
      }
      case "search": {
        const next = { screen: "search" as const, text: action.text, scroll: 0 };
        if (place.screen !== "search" || place.review !== undefined) navigate(go(state, next), undefined, false);
        else {
          replacePlace(next);
          pageIndex = 0;
          loadScreen();
          notify();
        }
        return;
      }
      case "scroll":
        if (pendingFocus || !displayedPlace()) return;
        if (Number.isFinite(action.position) && action.position >= 0 && place.scroll !== action.position) {
          replacePlace({ ...place, scroll: action.position });
          notify();
        }
        return;
      case "table-text":
      case "table-sort":
      case "table-filters":
        if (place.screen !== "table") return;
        if (action.type === "table-text") replacePlace({ ...place, text: action.text, scroll: 0, pagination: undefined });
        if (action.type === "table-sort") replacePlace({
          ...place, sort: { by: action.by, down: place.sort?.by === action.by && !place.sort.down }, scroll: 0, pagination: undefined,
        });
        if (action.type === "table-filters") replacePlace({
          ...place, filters: structuredClone(action.filters), scroll: 0, pagination: undefined, review: undefined,
        });
        pageIndex = 0;
        loadScreen();
        break;
      case "page":
        if ((place.screen !== "table" && place.screen !== "search") || content?.screen !== place.screen || requests.busy(place.screen)) return;
        if (JSON.stringify(content.place) !== JSON.stringify(place) &&
          (place.screen === "table" && content.screen === "table"
            ? JSON.stringify(tableQuery(place)) !== JSON.stringify(tableQuery(content.place))
            : place.screen === "search" && content.screen === "search"
              && JSON.stringify(searchQuery(place)) !== JSON.stringify(searchQuery(content.place)))) return;
        if (action.direction === "next" && content.page.next) {
          loadScreen({ index: pageIndex + 1, after: [...(place.pagination?.after ?? []), content.page.next] });
        }
        if (action.direction === "previous" && pageIndex > 0) {
          loadScreen({ index: pageIndex - 1, after: place.pagination?.after ?? [] });
        }
        break;
      case "retry": {
        const status = requests.statuses.get(action.slot);
        if (status && "retry" in status) status.retry?.();
        break;
      }
      case "reload":
        if (changed && !requests.busy("open")) open();
        break;
      default:
        if (!changed) objectAction(action);
    }
    notify();
  }

  return {
    start() {
      if (mounted || destroyed) return;
      mounted = true;
      open();
    },
    snapshot, dispatch,
    subscribe(listener) {
      if (destroyed) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(next) {
      if (destroyed) return;
      const sourceChanged = next.dataSource !== undefined && props.dataSource !== next.dataSource;
      const configChanged = next.config !== undefined && props.config !== next.config;
      const rightsChanged = Object.hasOwn(next, "can") && props.can !== next.can;
      props = { ...props, ...next };
      words = navigatorWords(props.locale ?? "fr", props.labels);
      const stateChanged = next.state !== undefined && JSON.stringify(state) !== JSON.stringify(next.state);
      if (rightsChanged) {
        if (state.place.screen === "object") {
          for (const ref of state.place.passages) requests.cancel(sourceSlot(ref));
        }
        for (const [slot, opened] of evidence) {
          if (opened.source) evidence.set(slot, { ...opened, source: undefined });
        }
      }
      if (sourceChanged) {
        requests.clear();
        cancelDetails();
        records.clear();
        pages.clear();
        revision = content = focus = clipboard = undefined;
        contentPath = [];
        groups.clear();
        evidence.clear();
        review.clear();
        changed = false;
        pageIndex = 0;
        pendingFocus = true;
        focusReady = false;
        pendingObjectIntent = undefined;
        state = structuredClone(next.state ?? initialState(props.config));
        if (mounted) open();
      } else if (configChanged) {
        requests.clear();
        cancelDetails();
        pages.clear();
        if (revision) pages.useVersion(revision.version);
        review.clear();
        content = undefined;
        contentPath = [];
        pageIndex = 0;
        focusReady = false;
        if (stateChanged) {
          state = structuredClone(next.state!);
          pendingFocus = true;
          pendingObjectIntent = undefined;
        }
        if (state.place.screen === "table" || state.place.screen === "search") {
          state = { ...state, place: { ...state.place, pagination: undefined } };
        }
        if (mounted && !revision) open();
        else loadScreen();
      } else if (stateChanged) {
        navigate(structuredClone(next.state!));
        return;
      }
      notify();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      requests.destroy();
      records.clear();
      pages.clear();
      groups.clear();
      evidence.clear();
      review.clear();
      listeners.clear();
    },
  };
}
