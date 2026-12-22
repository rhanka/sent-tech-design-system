import { compareOutput, type Coverage } from "./diagram-baseline/compare.js";

const ALL = ["open", "folded", "cards-folded"] as const;
const COVERAGE: Coverage = { 1440: ALL, 412: ALL, 390: ALL };

compareOutput("svg", COVERAGE, (scene, width, { collapsed }) => scene.svg(width, collapsed).svg);
