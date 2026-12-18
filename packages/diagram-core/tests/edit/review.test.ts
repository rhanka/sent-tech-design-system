import { it, expect } from "vitest";
import { acceptance, clone } from "../../src/edit/index.js";
import { fixture, preview, receipt, b } from "./support.js";
it("recovers immutable pending and terminal reviews by exact method and bytes", async () => {
  const f = fixture(),
    batch = f.batch();
  const p = preview(await f.port.propose(batch));
  expect(p.proposalId).not.toBe(batch.opId);
  expect(p.base).toEqual(f.initial.base);
  expect(p).not.toHaveProperty("candidate");
  expect((await f.store.loadProposal(p.proposalId))?.proposal.base).toEqual(p.base);
  expect(acceptance(p).reviewedBase).toBe(p.base.projectDigest);
  expect(await f.open().port.propose(batch)).toEqual(p);
  expect(await f.proposeText("diagram.propose", JSON.stringify(batch, null, 2))).toMatchObject({
    diagnostics: [{ code: "op-id-reused" }],
  });
  const before = clone(f.journal());
  await f.port.reject(p.proposalId);
  const { log, ...rest } = f.journal();
  expect({ ...rest, log: before.log }).toEqual(before);
  expect(await f.open().port.propose(batch)).toMatchObject({
    kind: "refused",
    existing: { entry: { status: "rejected" } },
  });
  expect(await f.port.accept(acceptance(p))).toMatchObject({ kind: "refused" });
});
it("expires on use and supersedes only through a fresh review", async () => {
  const f = fixture(),
    p = preview(await f.port.propose(f.batch()));
  const next = preview(await f.proposeText("diagram.propose", JSON.stringify(f.batch("next")), p.proposalId));
  expect(next.proposalId).not.toBe(p.proposalId);
  expect((await f.port.status("create"))?.entry.status).toBe("superseded");
  f.expire();
  expect(await f.port.accept(acceptance(next))).toMatchObject({ kind: "refused" });
  expect((await f.open().port.status("next"))?.entry.status).toBe("expired");
});
it("checks authority, all changes, validation and heads again inside the writer", async () => {
  const f = fixture(),
    p = preview(await f.port.propose(f.batch()));
  expect(await f.port.accept({ ...acceptance(p), candidateDigest: "altered" })).toMatchObject({ kind: "refused" });
  const other = preview(await f.port.propose(f.batch("second", b)));
  const saved = receipt(await f.port.accept(acceptance(other)));
  expect(await f.open().port.accept(acceptance(other))).toEqual(saved);
  expect(await f.port.accept(acceptance(p))).toMatchObject({ kind: "conflict", currentBase: saved.result });
  expect(f.journal().events).toHaveLength(1);
});
