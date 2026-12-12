import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { layScene, sceneInput, CASE_IDS, viewNamesOf } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/tests/layout/dc2a/scenes.js";
import { hCondInput } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/tests/layout/dc2a/h-cond.js";
import { layoutMeasured } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/layout/measured.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const report = (key: string, t: number, status: string) => {
  const tr = (globalThis as any).__o2 as any[];
  const f = tr.filter(x => x.final).at(-1);
  const rounds = tr.filter(x => !x.final);
  const cnt = (c: string) => (f?.warn ?? []).filter((w: string) => w === c).length;
  log(key.padEnd(40) + " ms=" + String(Date.now() - t).padStart(5) + " rounds=" + String(rounds.length).padStart(2) + " passes=" + String(f?.passes).padStart(2) + " fit=" + (f?.fit ?? []).join("x") + " conf=" + cnt("route-spacing-conflict") + " cap=" + cnt("channel-capacity-exceeded") + " obs=" + cnt("route-obstructed") + " unpl=" + cnt("label-unplaced") + " unres=" + (f?.requested.length ?? 0) + " " + ((globalThis as any).__o2t ?? []).join("|") + " slack=" + JSON.stringify((f?.channels ?? []).filter((c: any) => Math.abs(c[1] - c[2]) > 0.5).map((c: any) => [c[0].replace("occurrence:", ""), c[1], c[2]])));
};
it("trace", () => {
  for (const name of ["architecture", "ontology"] as const) for (const folded of [false, true]) for (const width of [1440, 390]) {
    (globalThis as any).__o2 = []; (globalThis as any).__o2t = [];
    const t = Date.now();
    const out: any = layoutMeasured((hCondInput(name, folded) as any).document, { ...hCondInput(name, folded), targetWidth: width } as any, (hCondInput(name, folded) as any).view);
    report("h-cond/" + name + (folded ? "-folded" : "-unfolded") + "@" + width, t, out.status + " " + (out.warnings ?? []).map((w: any) => w.code).filter((c: string) => c !== "card-overflow").join(","));
  }
  if (!process.env.O2_DC2A) return;
  for (const caseId of CASE_IDS) for (const viewName of viewNamesOf(caseId)) {
    (globalThis as any).__o2 = []; (globalThis as any).__o2t = [];
    const input = sceneInput(caseId, viewName);
    const t = Date.now();
    layScene(input, {}, { rootOrder: input.rootOrder });
    report(caseId + "/" + viewName, t, "");
  }
});
