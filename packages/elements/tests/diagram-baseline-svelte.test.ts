// @vitest-environment jsdom
import { compareOutput } from "./diagram-baseline/compare.js";
import { drawLive } from "./diagram-baseline/live.js";

compareOutput("svelte", { 1440: ["open", "folded", "cards-folded"], 412: ["open"] }, drawLive("svelte"));
