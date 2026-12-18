import { it, expect } from "vitest";
import { replay } from "../../src/edit/index.js";
import { fixture, show, receipt } from "./support.js";
it("rehashes the checkpoint, material and receipt through reopen", async () => {
  const f = fixture();
  receipt(await f.commitGesture("toolbar", f.batch(), show));
  expect(replay(f.initial, f.journal())).toEqual(f.journal().project);
  f.journal().records[0]!.material.candidate.writeSet.push("hidden");
  expect(() => replay(f.initial, f.journal())).toThrow();
});
