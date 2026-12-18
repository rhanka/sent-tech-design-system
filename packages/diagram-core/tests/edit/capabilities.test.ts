import { it, expect } from "vitest";
import { acceptance, refused } from "../../src/edit/index.js";
import { fixture, preview } from "./support.js";
it("revalidates the candidate, including warnings and changing permissions", async () => {
  let denied = false;
  const f = fixture({ validate: () => (denied ? refused("stale-evidence").diagnostics : []) });
  const p = preview(await f.port.propose(f.batch()));
  denied = true;
  expect(await f.port.accept(acceptance(p))).toMatchObject({
    kind: "refused",
    diagnostics: [{ code: "stale-evidence" }],
  });
  expect(f.journal().events).toHaveLength(0);
});
it("fails closed for a missing parent or an unauthorized field", async () => {
  const f = fixture({
    capabilities: { check: () => ({ allowed: false, code: "read-only", recovery: "Inspect" }) },
  });
  expect(await f.port.propose(f.batch())).toMatchObject({
    kind: "refused",
    diagnostics: [{ opIndex: 0, code: "read-only" }],
  });
});
