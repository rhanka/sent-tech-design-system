// @vitest-environment jsdom
import { compareOutput } from "./diagram-baseline/compare.js";
import { drawLive } from "./diagram-baseline/live.js";

compareOutput("vue-numbered", { 1440: ["open", "folded"] }, drawLive("vue-numbered"));
