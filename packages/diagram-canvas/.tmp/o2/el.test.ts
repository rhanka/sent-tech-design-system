import { it } from "vitest";
import { readFileSync, appendFileSync } from "node:fs";
import { prepareDossierDiagram } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/elements/src/focus-diagrams/diagram-layout.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const eco = JSON.parse(readFileSync("/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/elements/src/focus-diagrams/ecosystem.json", "utf8"));
it("trace", () => {
  for (const [name, entry] of Object.entries<any>(eco.scenes)) for (const tw of [undefined, 390, 1440]) {
      (globalThis as any).__o2 = []; (globalThis as any).__o2t = [];
      let status = "ok"; const t = Date.now();
      try { prepareDossierDiagram("diagram-1", "t", entry.document, tw === undefined ? undefined : { targetWidth: tw }); } catch (error) { status = String(error).slice(0, 300); }
      const tr = (globalThis as any).__o2 as any[];
      const f = tr.filter(x => x.final).at(-1);
      const cnt = (c: string) => (f?.warn ?? []).filter((w: string) => w === c).length;
      log(("eco:" + name + "@" + tw).padEnd(40) + " ms=" + String(Date.now() - t).padStart(5) + " rounds=" + tr.filter(x => !x.final).length + " passes=" + f?.passes + " fit=" + (f?.fit ?? []).join("x") + " conf=" + cnt("route-spacing-conflict") + " cap=" + cnt("channel-capacity-exceeded") + " unres=" + (f?.requested.length ?? 0) + " " + ((globalThis as any).__o2t ?? []).join("|") + " slack=" + JSON.stringify((f?.channels ?? []).filter((c: any) => Math.abs(c[1] - c[2]) > 0.5).map((c: any) => [c[0], c[1], c[2]])) + " :: " + status.slice(0, 90));
  }
});
