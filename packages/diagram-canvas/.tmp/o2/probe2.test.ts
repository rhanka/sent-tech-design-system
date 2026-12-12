import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { hCondInput } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/tests/layout/dc2a/h-cond.js";
import { layoutMeasured } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/layout/measured.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
it("probe2", () => {
  for (const width of [1440, 390]) {
    (globalThis as any).__o2 = [];
    const inp: any = hCondInput("ontology", false);
    const out: any = layoutMeasured(inp.document, { ...inp, targetWidth: width }, inp.view);
    log("=== ontology@" + width + " fit=" + Math.round(out.fit.width) + "x" + Math.round(out.fit.height));
    for (const e of (globalThis as any).__o2) {
      log(JSON.stringify({ final: e.final, round: e.round, passes: e.passes, requested: e.requested, channels: e.channels, warn: (e.warn ?? []).filter((w: string) => w !== "card-overflow") }));
    }
  }
});
