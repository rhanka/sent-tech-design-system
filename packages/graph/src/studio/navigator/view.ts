import type {
  Assertion, Count, EvidenceId, Field, FieldValue, Filter, Link, LinkGroup, ObjectHead, ObjectRecord, Page, Passage,
  Row, Start, StudioCan, StudioConfig,
} from "./contract.js";
import { unknownCopyDate } from "./dataset.js";
import { evidenceWords, passageKey, previewKey, type OpenPassage } from "./evidence.js";
import { groupChoice, groupQuestion, groupSentence, groupTotals, type ObjectPlace } from "./groups.js";
import type { RequestStatus } from "./requests.js";
import type { NavigatorAction, NavigatorPlace, NavigatorState, NavigatorTab, PassageRef } from "./state.js";
import { stateMark, states, type StateMark } from "./states.js";
import type { NavigatorWords } from "./words.js";

type Button = {
  kind: "button"; label: string; action: NavigatorAction; spoken?: string; pressed?: boolean; disabled?: boolean;
  sign?: string; count?: string;
};
type SearchControl = {
  kind: "search"; label: string; value: string; clearLabel: string;
  action: { type: "search" | "table-text" } | { type: "group-text"; id: string };
};
type Heading = { kind: "heading"; level: 1 | 2 | 3; text: string; target?: "title" };
type Status = { kind: "status"; text: string; busy?: true; button?: Button };
type Fold = { kind: "fold"; label: string; expanded: boolean; action: NavigatorAction; children: NavigatorWidget[] };
type Quote = {
  kind: "quote"; excerpt: string; place: string; precision: string; source?: Button; reason?: string;
};
type Group = {
  kind: "group"; label: string; direction: "out" | "in"; directionLabel: string;
  count: string; otherType?: string; otherTypeSign?: string; objects?: string; rejected?: string;
  states: { mark: StateMark; count: string }[]; expanded: boolean; action: NavigatorAction; children: NavigatorWidget[];
};
type Line = {
  kind: "line"; sentence: string; rejected: boolean; children: NavigatorWidget[];
};
type Table = {
  kind: "table"; label: string; columns: { label: string; sort?: Button; order?: "ascending" | "descending" }[];
  rows: { cells: NavigatorWidget[][] }[];
};

export type NavigatorWidget =
  | Heading | Status | Fold | Quote | Group | Line | Table | Button | SearchControl
  | { kind: "text"; text: string }
  | { kind: "type"; label: string; sign?: string }
  | { kind: "state"; mark: StateMark }
  | { kind: "actions"; children: Button[] }
  | { kind: "catalogue"; children: NavigatorWidget[] }
  | { kind: "path"; label: string; steps: Button[]; current: string }
  | { kind: "tabs"; label: string; selected: NavigatorTab; tabs: { tab: NavigatorTab; button: Button }[] }
  | {
    kind: "layout"; rail: NavigatorWidget[]; centre: NavigatorWidget[]; detail: NavigatorWidget[];
    path: NavigatorWidget[]; tabs: Extract<NavigatorWidget, { kind: "tabs" }>;
  }
  | { kind: "fields"; entries: { label: string; content: NavigatorWidget[]; inherited?: true }[] }
  | { kind: "slot"; name: "source"; passage: Passage; evidence: EvidenceId }
  | {
    kind: "filters"; label: string; all: string; clearLabel: string; value: Extract<NavigatorPlace, { screen: "table" }>["filters"];
    fields: { id: string; label: string; options?: { label: string; value: Filter["in"][number] }[] }[];
    action: { type: "table-filters" };
  };

export type NavigatorContent =
  | { screen: "entry" }
  | { screen: "search"; place: Extract<NavigatorPlace, { screen: "search" }>; page: Page<ObjectHead> }
  | { screen: "table"; place: Extract<NavigatorPlace, { screen: "table" }>; page: Page<Row> }
  | { screen: "object"; place: ObjectPlace; record: ObjectRecord };

export interface GroupPage { key: string; page: Page<Link> }
export interface ViewModel {
  start?: Start;
  state: NavigatorState;
  path: NavigatorPlace[];
  content?: NavigatorContent;
  config: StudioConfig;
  words: NavigatorWords;
  status: ReadonlyMap<string, RequestStatus>;
  changed: boolean;
  resultPending?: boolean;
  review: ReadonlyMap<number, Count>;
  pageIndex: number;
  groups: ReadonlyMap<string, GroupPage>;
  evidence: ReadonlyMap<string, OpenPassage>;
  can?: StudioCan;
  sourceSlot: boolean;
  objectName(id: string): string | undefined;
}

export function groupSlot(id: string, hidden?: true) {
  return JSON.stringify(["group", id, hidden === true]);
}
export function sourceSlot(ref: PassageRef) {
  return JSON.stringify(["source", passageKey(ref)]);
}

export function buildNavigatorView(model: ViewModel): NavigatorWidget[] {
  const { config, words, state, start } = model;
  const { word, text, count } = words;
  const button = (label: string, action: NavigatorAction, extra?: Omit<Button, "kind" | "label" | "action">): Button =>
    ({ kind: "button", label, action, ...extra });
  const prose = (text: string): NavigatorWidget => ({ kind: "text", text });
  const title = (text: string): Heading => ({ kind: "heading", level: 1, target: "title", text });
  const heading = (text: string, level: 2 | 3 = 2): Heading => ({ kind: "heading", level, text });
  const mark = (state: ObjectHead["state"]) => stateMark(state, config, words);
  const badge = (state: ObjectHead["state"]): NavigatorWidget => ({ kind: "state", mark: mark(state) });
  const typeConfig = (id: string) => Object.hasOwn(config.types, id) ? config.types[id] : undefined;
  const typeLabel = (id: string) => text(typeConfig(id)?.label ?? id);
  const fieldLabel = (id: string) => text((Object.hasOwn(config.fields, id) && config.fields[id]?.label) || id);
  const itemCount = (total: Count | number, noun: "object" | "link") =>
    `${count(total)} ${word((typeof total === "number" ? total : total.value) === 1 ? noun : noun === "object" ? "objects" : "links")}`;
  const open = (head: ObjectHead) => button(head.name, { type: "object", id: head.id });
  const identities = (head: ObjectHead): NavigatorWidget[] => [
    ...head.types.map(id => ({ kind: "type" as const, label: typeLabel(id), sign: typeConfig(id)?.sign })),
    ...(head.hint ? [prose(text(head.hint))] : []),
  ];

  function requestStatus(slot: string, missingLabel?: string): Status[] {
    const status = model.status.get(slot);
    if (!status) return [];
    if ("loading" in status) return [{ kind: "status", text: word("loading"), busy: true }];
    return [{
      kind: "status", text: status.error === "not-found" && missingLabel ? missingLabel : word(status.error),
      ...(status.retry && { button: button(word("retry"), { type: "retry", slot }) }),
    }];
  }

  function typeList(): NavigatorWidget[] {
    if (!start) return [];
    const listed = new Set<string>();
    function entries(ids: string[]) {
      return ids.flatMap(id => {
        if (listed.has(id) || !Object.hasOwn(start!.types, id) || typeConfig(id)?.offByDefault) return [];
        listed.add(id);
        const label = text(typeConfig(id)?.plural ?? id);
        const total = start!.types[id]!;
        return [button(label, { type: "table", objectType: id },
          { sign: typeConfig(id)?.sign, count: count(total), spoken: `${label}, ${itemCount(total, "object")}` })];
      });
    }
    const configured = config.families?.flatMap(family => {
      const children = entries(family.types);
      return children.length ? [heading(text(family.label), 3), ...children] : [];
    }) ?? [];
    return [...configured, ...entries(Object.keys(start.types))];
  }

  function cards(): NavigatorWidget[] {
    const reviews = (config.toReview ?? []).flatMap((review, index) => {
      if (review.type && (!start || !Object.hasOwn(start.types, review.type))) return [];
      const label = text(review.label);
      const total = model.review.get(index);
      return [button(label, { type: "review", index },
        total ? { count: count(total), spoken: `${label}, ${itemCount(total, "object")}` } : undefined)];
    });
    return [title(word("studio")), heading(word("types")), { kind: "catalogue", children: typeList() },
      ...(reviews.length ? [heading(word("review")), { kind: "actions" as const, children: reviews }] : [])];
  }

  function placeLabel(place: NavigatorPlace): string {
    switch (place.screen) {
      case "entry": return word("home");
      case "search": return word("results");
      case "table": return text(typeConfig(place.type)?.plural ?? place.type);
      case "object": return model.objectName(place.id) ?? word("record");
    }
  }

  function path(current: string): NavigatorWidget[] {
    return [
      ...(model.path.length ? [button(word("back"), { type: "back" })] : []),
      {
        kind: "path", label: word("path"), current,
        steps: model.path.map((place, index) => button(placeLabel(place), { type: "back", index })),
      },
    ];
  }

  function pages(page: Page<unknown>): NavigatorWidget[] {
    return [
      ...(model.pageIndex > 0 ? [button(word("previous"), { type: "page", direction: "previous" })] : []),
      ...(page.next ? [button(word("next"), { type: "page", direction: "next" })] : []),
    ];
  }

  function resultCount(page: Page<unknown>): NavigatorWidget[] {
    return [prose(itemCount(page.total, "object")), ...(page.items.length ? [] : [prose(word("empty"))])];
  }

  function searchResults(content: Extract<NavigatorContent, { screen: "search" }>): NavigatorWidget[] {
    const review = content.place.review === undefined ? undefined : config.toReview?.[content.place.review];
    const label = review ? text(review.label) : word("results");
    const results: NavigatorWidget[] = [...resultCount(content.page), {
      kind: "table", label, columns: [{ label: word("name") }, { label: word("type") }],
      rows: content.page.items.map(head => ({ cells: [[open(head)], identities(head)] })),
    }, ...pages(content.page)];
    return [title(label), ...path(label), ...(model.resultPending ? [] : results)];
  }

  function fieldValue(value: FieldValue | null): NavigatorWidget[] {
    if (value === null) return [];
    if (typeof value === "boolean") return [prose(value ? word("yes") : word("no"))];
    if (typeof value === "number") return [prose(count(value))];
    if (typeof value === "string") return [prose(value)];
    return "object" in value ? [open(value.object)] : [prose(`${count(value.value)} ${value.unit}`)];
  }

  function fieldCell(field?: Field): NavigatorWidget[] {
    if (!field) return [];
    if (!field.assertion) return fieldValue(field.value);
    return [badge(field.assertion.state), ...fieldValue(field.assertion.value),
      ...(field.assertion.others?.flatMap(other => fieldValue(other.value)) ?? [])];
  }

  function table(content: Extract<NavigatorContent, { screen: "table" }>): NavigatorWidget[] {
    const place = state.place.screen === "table" && state.place.type === content.place.type ? state.place : content.place;
    const columns = typeConfig(content.place.type)?.columns ?? [];
    const review = content.place.review === undefined ? undefined : config.toReview?.[content.place.review];
    const label = review ? text(review.label) : placeLabel(content.place);
    const makeColumn = (key: string, label: string) => {
      const order = place.sort?.by === key ? (place.sort.down ? "descending" : "ascending") : undefined;
      return { label, order, sort: button(label, { type: "table-sort", by: key }, {
        spoken: order === undefined ? label : `${label}, ${word(order === "ascending" ? "sortAscending" : "sortDescending")}`,
      }) } as const;
    };
    return [title(label), ...path(label),
      { kind: "search", clearLabel: word("clearSearch"), label: word("nameFilter"), value: place.text, action: { type: "table-text" } },
      {
        kind: "filters", all: word("all"), clearLabel: word("clearSearch"), label: word("filter"), value: place.filters, action: { type: "table-filters" },
        fields: [{ id: "state", label: word("state"), options: states.map(value => ({ value, label: mark(value).label })) },
          ...columns.filter(id => id !== "state" && id !== "name" && start?.can.filters.includes(id))
            .map(id => ({
              id, label: fieldLabel(id),
              options: Object.hasOwn(config.fields, id) ? config.fields[id]?.filterOptions?.map(option => ({
                value: option.value, label: text(option.label),
              })) : undefined,
            }))],
      },
      ...(model.resultPending ? [] : [...resultCount(content.page), {
        kind: "table" as const, label, columns: [
          makeColumn("name", word("name")), ...columns.map(id => makeColumn(id, id === "state" ? word("state") : fieldLabel(id))),
        ],
        rows: content.page.items.map(row => ({
          cells: [[open(row.head), ...(row.head.hint ? [prose(text(row.head.hint))] : [])],
            ...columns.map(id => id === "state" ? [badge(row.head.state)] : fieldCell(row.cells[id]))],
        })),
      }, ...pages(content.page)]),
    ];
  }

  function passages(
    place: ObjectPlace, ids: EvidenceId[], anchor: string, target?: Pick<PassageRef, "group" | "link">,
  ): NavigatorWidget[] {
    return [...new Set(ids)].map((id, index, all) => {
      const ref: PassageRef = { anchor, id, ...target };
      const key = passageKey(ref);
      const expanded = place.passages.some(item => passageKey(item) === key);
      const loaded = model.evidence.get(key);
      const children: NavigatorWidget[] = [];
      if (expanded && loaded) {
        const right = model.can?.("open-source", place.id) ?? { refused: word("refused") };
        const available = loaded.evidence.excerpt !== "withheld";
        const source = available && right !== "hidden" ? button(word("source"), { type: "source", ref },
          { disabled: right !== "allowed" }) : undefined;
        children.push({
          kind: "quote", ...evidenceWords(loaded, words),
          source, reason: available && typeof right === "object" ? text(right.refused) : undefined,
        });
        const opened = loaded.source;
        if (opened && right === "allowed") {
          if ("code" in opened.source) children.push(prose(word("missingSource")));
          else if (model.sourceSlot) children.push({ kind: "slot", name: "source", passage: opened, evidence: id });
        }
        children.push(...requestStatus(previewKey(ref), word("missingSource")));
        children.push(...requestStatus(sourceSlot(ref), word("missingSource")));
      }
      if (expanded) children.push(...requestStatus(key, word("missingSource")));
      return {
        kind: "fold", label: all.length === 1 ? word("passage") : `${word("passage")} ${count(index + 1)}`,
        action: { type: "passage", ref }, expanded, children,
      };
    });
  }

  function technical(place: ObjectPlace, anchor: string, rawState?: string, ids: string[] = []): Fold {
    const expanded = place.folds.includes(anchor);
    return {
      kind: "fold", label: word("technical"), action: { type: "fold", key: anchor }, expanded,
      children: expanded ? [
        ...(rawState === undefined ? [] : [prose(`${word("rawState")}: ${rawState}`)]),
        ...ids.map(id => prose(`${word("identifier")}: ${id}`)),
      ] : [],
    };
  }

  function assertion<T>(
    place: ObjectPlace, value: Assertion<T>, anchor: string, paintValue: (value: T) => NavigatorWidget[],
    target?: Pick<PassageRef, "group" | "link">,
  ): NavigatorWidget[] {
    const { state, rawState, gap, why, outOfDate, reality, computed, decision } = value;
    const realityLabel = config.reality?.values.find(item => item.id === reality);
    const whyKey = JSON.stringify([anchor, "why"]);
    const reason = gap?.reason === "not-found" ? "notFoundGap" : gap?.reason === "not-searched" ? "notSearched" : "notSupplied";
    return [
      badge(state), ...(value.value === null ? [] : paintValue(value.value)),
      ...(state === "unknown" ? [
        prose(word(reason)), ...(gap?.question ? [prose(`${word("question")}: ${gap.question}`)] : []),
        ...(gap?.to ? [prose(`${word("ask")}: ${gap.to}`)] : []),
      ] : []),
      ...(why === undefined ? [] : [{
        kind: "fold" as const, label: word("reason"), action: { type: "fold" as const, key: whyKey },
        expanded: place.folds.includes(whyKey), children: place.folds.includes(whyKey) ? [prose(text(why))] : [],
      }]),
      ...(outOfDate === undefined ? [] : [prose(`${word("stale")}: ${text(outOfDate)}`)]),
      ...(realityLabel ? [prose(`${text(config.reality!.label)}: ${text(realityLabel.label)}`)] : []),
      ...(computed ? [prose(`${word("formula")}: ${computed.formula}`)] : []),
      ...(decision ? [prose([word("decision"), word(decision.action === "rejected" ? "rejectedDecision" : decision.action),
        decision.at, decision.reason, decision.by].filter(Boolean).join(" · "))] : []),
      ...passages(place, value.evidence, anchor, target),
      ...(value.others?.flatMap((other, index) => assertion(place, other, JSON.stringify([anchor, index]), paintValue, target)) ?? []),
      ...(rawState !== undefined || computed?.inputs.length
        ? [technical(place, JSON.stringify([anchor, "technical"]), rawState, computed?.inputs)] : []),
    ];
  }

  function recordWidgets(place: ObjectPlace, record: ObjectRecord): NavigatorWidget[] {
    const { head, fields } = record;
    const definitions = head.types.map(typeConfig).filter(definition => definition !== undefined);
    const order = [...new Set(definitions.flatMap(type => type.record))];
    const folded = new Set(definitions.flatMap(type => type.folded ?? []));
    const ordered = [...new Set([...order, ...Object.keys(fields)])].filter(id => Object.hasOwn(fields, id));
    function entry(id: string) {
      const field = fields[id]!;
      return field.assertion
        ? { label: fieldLabel(id), content: assertion(place, field.assertion, JSON.stringify(["field", id]), fieldValue) }
        : { label: fieldLabel(id), inherited: true as const, content: fieldValue(field.value) };
    }
    const key = "record-versions";
    const expanded = place.folds.includes(key);
    const extra = ordered.filter(id => folded.has(id));
    const folds: NavigatorWidget[] = extra.map(id => {
      const key = JSON.stringify(["field-fold", id]);
      const expanded = place.folds.includes(key);
      return { kind: "fold", label: fieldLabel(id), expanded, action: { type: "fold", key },
        children: expanded ? [{ kind: "fields", entries: [entry(id)] }] : [] };
    });
    return [
      heading(word("record")), ...identities(head), badge(head.state),
      ...(record.evidence?.length ? [prose(word("coverage")), ...passages(place, record.evidence, "object")] : []),
      { kind: "fields", entries: ordered.filter(id => !folded.has(id)).map(entry) }, ...folds,
      {
        kind: "fold", label: word("versions"), expanded, action: { type: "fold", key },
        children: expanded ? [prose(`${word("version")}: ${record.version}`)] : [],
      },
      technical(place, "record-technical", head.rawState, [head.id]),
    ];
  }

  function lineWidgets(place: ObjectPlace, record: ObjectRecord, group: LinkGroup, lines: Link[], rejected: boolean): Line[] {
    const sentence = groupSentence(group, config, words);
    return lines.map(link => ({
      kind: "line", sentence, rejected,
      children: [...assertion(place, link, JSON.stringify(["link", group.id, link.id]), head => [open(head)],
        { link: link.id, group: group.id }),
        button(word("copy"), { type: "copy", object: place.id, version: record.version, group: group.id, link: link.id })],
    }));
  }

  function groupWidgets(place: ObjectPlace, record: ObjectRecord, group: LinkGroup): Group {
    const choice = groupChoice(place, group);
    const slot = groupSlot(group.id);
    const hiddenSlot = groupSlot(group.id, true);
    const asked = groupQuestion(place, group.id);
    const visible = model.groups.get(slot);
    const hidden = model.groups.get(hiddenSlot);
    const filtered = asked.state !== undefined || asked.text !== undefined;
    const activePage = visible?.key === JSON.stringify(asked) ? visible.page : undefined;
    const shown = activePage?.items ?? (filtered ? [] : group.first);
    const total = activePage?.total ?? (asked.text ? undefined : asked.state ? group.byState[asked.state] ?? 0 : group.count);
    const children: NavigatorWidget[] = [];
    if (choice.open) {
      if (group.count > 50) children.push({
        kind: "search", clearLabel: word("clearSearch"), label: word("nameFilter"), value: choice.text ?? "", action: { type: "group-text", id: group.id },
      });
      children.push(...lineWidgets(place, record, group, shown, false), ...requestStatus(slot));
      if (activePage?.items.length === 0) children.push(prose(word("empty")));
      if (activePage?.next || (!activePage && !filtered && group.next)) {
        children.push(button(word("more"), { type: "group-more", id: group.id }));
      }
      if (place.rejected && group.hidden) {
        const currentHidden = hidden?.key === JSON.stringify(groupQuestion(place, group.id, true)) ? hidden.page : undefined;
        children.push(...lineWidgets(place, record, group, currentHidden?.items ?? [], true), ...requestStatus(hiddenSlot));
        if (currentHidden?.next) children.push(button(word("more"), { type: "group-more", id: group.id, rejected: true }));
      }
    }
    return {
      kind: "group", label: groupSentence(group, config, words), direction: group.direction,
      directionLabel: word(group.direction === "out" ? "outgoing" : "incoming"),
      otherType: group.otherType ? typeLabel(group.otherType) : undefined,
      otherTypeSign: group.otherType ? typeConfig(group.otherType)?.sign : undefined,
      count: total === undefined ? word("unknown") : itemCount(total, "link"), objects: group.objects === undefined
        ? undefined : `${filtered ? `${word("all")}: ` : ""}${itemCount(group.objects, "object")}`,
      rejected: group.hidden ? `${count(group.hidden)} ${word("rejected")}` : undefined,
      states: states.map(state => ({ mark: mark(state), count: count(group.byState[state] ?? 0) })),
      expanded: choice.open, action: { type: "group", id: group.id }, children,
    };
  }

  function object(content: Extract<NavigatorContent, { screen: "object" }>): NavigatorWidget[] {
    const { record } = content;
    const place = state.place.screen === "object" && state.place.id === record.head.id ? state.place : content.place;
    const totals = groupTotals(record);
    return [
      title(record.head.name),
      {
        kind: "layout", path: path(record.head.name), rail: [heading(word("types")), ...typeList()],
        tabs: {
          kind: "tabs", label: record.head.name, selected: place.tab,
          tabs: (["record", "neighbours"] as const).map(tab => ({ tab, button: button(word(tab), { type: "tab", tab }) })),
        },
        centre: [
          heading(word("neighbours")), prose(itemCount(totals.count, "link")),
          { kind: "actions", children: [
          button(word("all"), { type: "state-filter" }, { pressed: place.state === undefined, count: count(totals.count),
            spoken: `${word("all")}, ${itemCount(totals.count, "link")}` }),
          ...states.filter(state => totals.byState[state] !== undefined).map(state => button(
            mark(state).label, { type: "state-filter", state }, { pressed: place.state === state, sign: mark(state).sign,
              count: count(totals.byState[state]!), spoken: `${mark(state).label}, ${itemCount(totals.byState[state]!, "link")}` },
          )),
          ...(totals.rejected ? [button(word(place.rejected ? "hideRejected" : "showRejected"),
            { type: "rejected" }, { pressed: !!place.rejected, count: count(totals.rejected),
              spoken: `${word(place.rejected ? "hideRejected" : "showRejected")}, ${itemCount(totals.rejected, "link")} ${word("rejected")}` })] : []),
          ] },
          ...record.groups.map(group => groupWidgets(place, record, group)),
          ...(record.groups.length ? [] : [prose(word("noNeighbours"))]),
        ],
        detail: recordWidgets(place, record),
      },
    ];
  }

  const content = model.content;
  const expression = state.place.screen === "search" ? state.place.text : "";
  const widgets: NavigatorWidget[] = [
    ...(state.place.screen !== "entry" ? [button(word("home"), { type: "home" })] : []),
    { kind: "search", clearLabel: word("clearSearch"), label: word("searchLabel"), value: expression, action: { type: "search" } },
  ];
  if (content?.screen === "object") widgets.push(...object(content));
  else if (content?.screen === "table") widgets.push(...table(content));
  else if (content?.screen === "search") widgets.push(...searchResults(content));
  else if (content?.screen === "entry") widgets.push(...cards());
  else widgets.push(title(word("studio")));

  if (!content && !model.status.size && !model.changed) widgets.push({ kind: "status", text: word("loading"), busy: true });
  if (model.changed) widgets.push({
    kind: "status", text: word("version-changed"), button: button(word("reload"), { type: "reload" }),
  });
  widgets.push(...requestStatus("open"), ...requestStatus("search"), ...requestStatus("table"),
    ...requestStatus("object"), ...requestStatus("copy", word("missingSource")));
  if (start && content?.screen === "entry") {
    widgets.push(prose(`${word("audience")}: ${text(start.audience)}`));
    if (start.kind === "local") {
      const date = new Date(start.made);
      widgets.push(prose(start.made === unknownCopyDate || Number.isNaN(date.getTime())
        ? word("unknownDate") : `${word("localCopy")} · ${new Intl.DateTimeFormat(words.locale, { dateStyle: "medium", timeZone: "UTC" }).format(date)}`));
    }
    widgets.push(...start.leftOut.map(omission => prose(text(omission))));
  }
  return widgets;
}
