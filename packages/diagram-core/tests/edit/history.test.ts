import { it, expect } from "vitest";
import { acceptance } from "../../src/edit/index.js";
import { fixture, preview, receipt, scope, show } from "./support.js";
it("requires review for public undo/redo and binds cursors to the stream", async () => {
  const f = fixture(),
    saved = receipt(await f.commitGesture("submit", f.batch(), show));
  for (const action of ["undo", "redo"] as const) {
    const count = f.journal().events.length;
    const p = preview(
      await f.port[action]({ opId: action, eventId: saved.eventId, base: f.journal().project.base }),
    );
    expect(f.journal().events).toHaveLength(count);
    const r = receipt(await f.open().port.accept(acceptance(p)));
    expect(r.result.revision).toBe(count + 1);
  }
  const q = { ...scope, limit: 1 };
  const first = await f.port.history(q);
  const cursor = first.nextCursor!;
  expect((await f.port.history({ ...q, cursor })).events[0]?.sequence).toBe(2);
  await expect(f.store.proposalLog({ limit: 1, cursor })).rejects.toThrow();
});
it("holds source requests and never moves heads on transport acknowledgement", async () => {
  const f = fixture({ sourceRequest: () => ({ evidence: ["s"] }) });
  const p = preview(await f.commitGesture("submit", f.batch(), show));
  expect(p.kind).toBe("needs-source-review");
  const r = receipt(await f.port.accept(acceptance(p)));
  expect(r.outcome).toBe("Proposed");
  const delivery = { status: "sent" as const, attempt: 1, evidenceRef: "verified" };
  const item = await f.store.transitionOutbox(r.outboxId!, 0, delivery);
  expect(await f.store.transitionOutbox(r.outboxId!, 0, delivery)).toEqual(item);
  expect(f.journal().project).toEqual(f.initial);
});
it("requires a checked withdrawal and prevents transport from applying a held request", async () => {
  const f = fixture({ sourceRequest: () => ({ evidence: ["s"] }) });
  const p = preview(await f.port.propose(f.batch()));
  const r = receipt(await f.port.accept(acceptance(p)));
  const undo = preview(
    await f.commitGesture("undo", { opId: "withdraw", base: r.result, eventId: r.eventId }, show),
  );
  expect((await f.store.outbox(r.outboxId!))?.status).toBe("Proposed");
  receipt(await f.port.accept(acceptance(undo)));
  expect((await f.store.outbox(r.outboxId!))?.status).toBe("withdrawn");
  expect(f.journal().undo).toHaveLength(0);
  expect(f.journal().project).toEqual(f.initial);
});
it("incorporates only the verified original result with an independent operation and one undo step", async () => {
  const f = fixture({ sourceRequest: () => ({ evidence: ["s"] }) });
  const p = preview(await f.port.propose(f.batch()));
  const r = receipt(await f.port.accept(acceptance(p)));
  await f.store.transitionOutbox(r.outboxId!, 0, { status: "approved", attempt: 1, evidenceRef: "verified" });
  expect(f.journal().project).toEqual(f.initial);
  expect(await f.incorporate(r, "apply", 1, "proof")).toMatchObject({ kind: "refused" });
  Object.assign(f.host, { verifySource: (proof: string) => proof === "proof" });
  const applied = receipt(await f.incorporate(r, "apply", 1, "proof"));
  expect(await f.open().incorporate(r, "apply", 1, "proof")).toEqual(applied);
  expect((await f.port.status("create"))?.receipt).toEqual(r);
  expect(f.journal().events).toHaveLength(2);
  expect(f.journal().log).toHaveLength(2);
  expect(f.journal().undo).toHaveLength(1);
  expect(f.journal().project.base.revision).toBe(1);
});
