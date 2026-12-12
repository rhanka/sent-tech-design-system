import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { layScene, sceneInput } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/tests/layout/dc2a/scenes.js";
import { hCondInput } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/tests/layout/dc2a/h-cond.js";
import { layoutMeasured } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/layout/measured.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const show = (key: string, out: any) => {
  const cnt = (c: string) => (out.warnings ?? []).filter((w: any) => w.code === c).length;
  const extra = (out.warnings ?? []).filter((w: any) => ["channel-unresolved", "gutter-slack-exceeded"].includes(w.code));
  log(key + " status=" + out.status + " fit=" + Math.round(out.fit?.width ?? 0) + "x" + Math.round(out.fit?.height ?? 0) +
    " conf=" + cnt("route-spacing-conflict") + " cap=" + cnt("channel-capacity-exceeded") + " obs=" + cnt("route-obstructed") + " unpl=" + cnt("label-unplaced") +
    " extra=" + JSON.stringify(extra) +
    " slack=" + JSON.stringify((out.channels ?? []).filter((c: any) => Math.abs(c.gap - c.expected) > 0.5).map((c: any) => [c.id, c.gap, c.expected, c.zone])));
};
it("probe", () => {
  for (const [caseId, view] of [["ajout-preprod", "after"], ["migration-cluster-mesh", "after"], ["vue-globale", "before"]] as const) {
    const input = sceneInput(caseId, view);
    show(caseId + "/" + view, layScene(input, {}, { rootOrder: input.rootOrder }));
  }
  for (const width of [1440, 390]) {
    const inp: any = hCondInput("ontology", false);
    show("ontology-unfolded@" + width, layoutMeasured(inp.document, { ...inp, targetWidth: width }, inp.view));
  }
});
