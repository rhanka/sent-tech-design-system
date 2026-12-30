import type { GroupId, Link, LinkGroup, NeighboursQuery, ObjectRecord, Page, State, StudioConfig } from "./contract.js";
import type { GroupChoice, NavigatorPlace } from "./state.js";
import type { NavigatorWords } from "./words.js";

export const groupPreview = 10;
export const pageSize = 50;
export type ObjectPlace = Extract<NavigatorPlace, { screen: "object" }>;

export function groupChoice(place: ObjectPlace, group: LinkGroup): GroupChoice & { open: boolean } {
  const choice = place.groups.find(choice => choice.id === group.id);
  return { ...choice, id: group.id, open: choice?.open ?? group.count <= 6 };
}

export function groupQuestion(place: ObjectPlace, group: GroupId, hidden?: true): NeighboursQuery {
  const text = place.groups.find(choice => choice.id === group)?.text?.trim();
  return { id: place.id, group, ...(place.state && { state: place.state }), ...(text && { text }), ...(hidden && { hidden }) };
}

export function groupSentence(group: LinkGroup, config: StudioConfig, words: NavigatorWords) {
  const specification = Object.hasOwn(config.links, group.kind) ? config.links[group.kind] : undefined;
  const sentence = specification?.[group.direction];
  return sentence === undefined ? group.kind : words.text(sentence);
}

export function groupTotals(record: ObjectRecord) {
  const byState: Partial<Record<State, number>> = {};
  let count = 0;
  let rejected = 0;
  for (const group of record.groups) {
    count += group.count;
    rejected += group.hidden;
    for (const [state, total] of Object.entries(group.byState)) {
      const key = state as State;
      byState[key] = (byState[key] ?? 0) + total;
    }
  }
  return { byState, count, rejected };
}

export function preview(record: ObjectRecord, group: LinkGroup): Page<Link> {
  return { version: record.version, items: group.first.slice(0, groupPreview), total: { value: group.count, exact: true }, next: group.next };
}
