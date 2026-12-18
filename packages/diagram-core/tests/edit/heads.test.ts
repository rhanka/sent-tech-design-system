import { it, expect } from "vitest";
import { digest, projectHead, verifyProject } from "../../src/edit/index.js";
import { fixture, scope, show, receipt } from "./support.js";
it("binds a scene without creating a retained view, and advances only changed heads", async () => {
  const f = fixture();
  receipt(await f.commitGesture("submit", f.batch(), show));
  const p = f.journal().project;
  expect(p.model.views).toEqual({});
  expect(p.placement).toEqual({});
  expect(p.heads[scope.viewId]?.sequence).toBe(1);
  expect(p.base.viewHeads[scope.viewId]).toEqual(digest(p.heads[scope.viewId]));
  const changed = projectHead({ ...p, companions: { decision: "yes" } }, p.manifest, p);
  expect(changed.base.viewHeads).toEqual(p.base.viewHeads);
  expect(changed.base.projectDigest).not.toBe(p.base.projectDigest);
  changed.base.projectDigest = "wrong";
  expect(() => verifyProject(changed)).toThrow();
});
