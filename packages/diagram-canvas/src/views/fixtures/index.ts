export { long as stressGraph } from "./stress.js";
import type { Graph, LayoutId, NotationId } from "../index.js";
import { webApp } from "./examples.js";

export interface ViewFixture {
  readonly id: string;
  readonly title: string;
  readonly layout: LayoutId;
  readonly label: number;
  readonly graph: Graph;
}
export const fixtureNotations: readonly NotationId[] = ["simple", "atlas", "archimate"];
export const viewFixtures: readonly ViewFixture[] = [
  { id: "architecture", title: "Application web", graph: webApp, layout: "architecture", label: 22 },
];
