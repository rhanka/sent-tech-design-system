import { it } from "vitest";
import { appendFileSync, readFileSync } from "node:fs";
import { prepareDossierDiagram } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/elements/src/focus-diagrams/diagram-layout.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const eco = JSON.parse(readFileSync("/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/elements/src/focus-diagrams/ecosystem.json", "utf8"));
it("probe8", () => {
  const entry = Object.values<any>(eco.scenes)[0]!;
  for (let w = 0; w <= 400; w += 20) {
    (globalThis as any).__o2 = [];
    let status = "ok";
    try { prepareDossierDiagram("diagram-1", "t", entry.document, { targetWidth: w }); } catch (e) { status = String(e).slice(0, 140); }
    const tr = (globalThis as any).__o2 as any[];
    const f = tr.filter((x) => x.final).at(-1);
    const cnt = (c: string) => (f?.warn ?? []).filter((x: string) => x === c).length;
    log(`w=${w} passes=${f?.passes} fit=${(f?.fit ?? []).join("x")} conf=${cnt("route-spacing-conflict")} cap=${cnt("channel-capacity-exceeded")} unresReq=${f?.requested?.length} slackEx=${cnt("gutter-slack-exceeded")} :: ${status}`);
  }
});
