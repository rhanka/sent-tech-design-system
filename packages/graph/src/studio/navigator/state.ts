import type { Cursor, DataVersion, EvidenceId, Filter, GroupId, LinkId, ObjectId, Sort, State, StudioConfig, TypeId } from "./contract.js";

export type NavigatorTab = "record" | "neighbours";
export interface PassageRef { anchor: string; id: EvidenceId; link?: LinkId; group?: GroupId }
export interface GroupChoice {
  id: GroupId;
  open?: boolean;
  text?: string;
  shown?: number;
  rejectedShown?: number;
}

interface Pagination { version: DataVersion; after: Cursor[] }

export type NavigatorPlace = (
  | { screen: "entry" }
  | { screen: "search"; text: string; review?: number; pagination?: Pagination }
  | { screen: "table"; type: TypeId; text: string; sort?: Sort; filters: Filter[]; review?: number; pagination?: Pagination }
  | {
    screen: "object"; id: ObjectId; tab: NavigatorTab;
    groups: GroupChoice[]; state?: State; rejected?: boolean; passages: PassageRef[]; folds: string[];
  }
) & { scroll: number };

export interface NavigatorState {
  place: NavigatorPlace;
  path: NavigatorPlace[];
}

export function initialState(config: StudioConfig): NavigatorState {
  if (config.entry === "table" && config.entryRef && Object.hasOwn(config.types, config.entryRef)) {
    return { place: tablePlace(config.entryRef), path: [] };
  }
  return { place: { screen: "entry", scroll: 0 }, path: [] };
}

export function tablePlace(type: TypeId, review?: number, filters: Filter[] = []): NavigatorPlace {
  return { screen: "table", type, text: "", filters, review, scroll: 0 };
}

export function objectPlace(id: ObjectId): NavigatorPlace {
  return { screen: "object", id, tab: "neighbours", groups: [], passages: [], folds: [], scroll: 0 };
}

export function go(state: NavigatorState, place: NavigatorPlace): NavigatorState {
  return { place, path: [...state.path, state.place] };
}

export function back(state: NavigatorState, index = state.path.length - 1): NavigatorState {
  const place = state.path[index];
  return place ? { place, path: state.path.slice(0, index) } : state;
}

export type NavigatorAction =
  | { type: "home" }
  | { type: "search"; text: string }
  | { type: "table"; objectType: TypeId }
  | { type: "review"; index: number }
  | { type: "object"; id: ObjectId }
  | { type: "back"; index?: number }
  | { type: "scroll"; position: number }
  | { type: "tab"; tab: NavigatorTab }
  | { type: "table-text"; text: string }
  | { type: "table-sort"; by: string }
  | { type: "table-filters"; filters: Filter[] }
  | { type: "page"; direction: "previous" | "next" }
  | { type: "group"; id: GroupId }
  | { type: "group-more"; id: GroupId; rejected?: true }
  | { type: "group-text"; id: GroupId; text: string }
  | { type: "state-filter"; state?: State }
  | { type: "rejected" }
  | { type: "fold"; key: string }
  | { type: "passage"; ref: PassageRef }
  | { type: "source"; ref: PassageRef }
  | { type: "copy"; object: ObjectId; version: string; group: GroupId; link: LinkId }
  | { type: "retry"; slot: string }
  | { type: "reload" };
