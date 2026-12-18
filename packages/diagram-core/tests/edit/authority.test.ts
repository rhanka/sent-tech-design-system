import { expect, it } from "vitest";
import { acceptance } from "../../src/edit/index.js";
import { fixture, show, preview, receipt } from "./support.js";
it.each(["submit", "toolbar"] as const)("commits one exact %s and recovers its receipt", async (kind) => {
  const f = fixture(),
    batch = f.batch();
  expect("commitGesture" in f.port).toBe(false);
  const saved = receipt(
    await f.commitGesture(kind, batch, async (p) => {
      expect(f.journal().log).toEqual([]);
      return p;
    }),
  );
  expect(await f.open().commitGesture(kind, batch, show)).toEqual(saved);
  expect(f.journal().log.map((x) => x.status)).toEqual(["pending", "accepted"]);
  expect(f.journal().events).toMatchObject([
    { authorityKind: "user-gesture", gesture: { kind, shownDigest: expect.any(String) } },
  ]);
  expect(f.journal().undo).toHaveLength(1);
  expect(saved).toMatchObject({
    key: { principal: "alice" },
    eventId: expect.any(String),
    result: { revision: 1 },
  });
});
it("does not save changed ghosts, cancelled input or delegated gestures", async () => {
  const f = fixture();
  expect(await f.commitGesture("submit", f.batch(), async () => null)).toMatchObject({ kind: "refused" });
  const p = preview(
    await f.commitGesture("submit", f.batch(), async (p) => ({ ...p, changes: { ...p.changes, model: [] } })),
  );
  expect(f.journal().events).toEqual([]);
  expect(await f.port.accept({ ...acceptance(p), approved: true } as ReturnType<typeof acceptance>)).toMatchObject(
    { kind: "refused" },
  );
  Object.assign(f.host, { delegatedAgent: "agent" });
  expect(await f.commitGesture("toolbar", f.batch("forged"), show)).toMatchObject({ kind: "refused" });
  expect(f.journal().events).toEqual([]);
});
it("does not expose a pending interval or partial save on failure", async () => {
  const f = fixture();
  expect(
    await f.commitGesture("submit", f.batch(), async (p) => {
      f.interrupt(true);
      return p;
    }),
  ).toMatchObject({ kind: "refused" });
  expect(f.journal()).toMatchObject({ log: [], receipts: [], events: [], undo: [], project: f.initial });
});
