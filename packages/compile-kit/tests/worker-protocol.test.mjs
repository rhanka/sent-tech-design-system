import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleMessage, resetWorkerForTests } from "../dist/worker.js";

describe("worker protocol", () => {
  it("echoes IDs and validates the v1 envelope", async () => {
    resetWorkerForTests();
    const ok = await handleMessage({ v: 1, id: 7, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(ok?.v, 1);
    assert.equal(ok?.id, 7);
    assert.equal(ok?.result.status, "ok");

    const unknownVersion = await handleMessage({ v: 2, id: 8, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(unknownVersion?.result.status, "refused");

    assert.equal(await handleMessage(null), null);
    assert.equal(await handleMessage("compile"), null);
    assert.equal(await handleMessage({ v: 2, id: 0, op: "compile", request: {} }), null);
    assert.equal(await handleMessage({ v: 2, op: "compile", request: {} }), null);

    const unknownProfile = await handleMessage({ v: 1, id: 9, op: "compile", request: { source: "export default 1\n", profileId: "nope" } });
    assert.equal(unknownProfile?.id, 9);
    assert.equal(unknownProfile?.result.code, "profile-unknown");
  });

  it("rejects missing and extra fields", async () => {
    resetWorkerForTests();
    const missing = await handleMessage({ v: 1, id: 1, op: "compile", request: { source: "export default 1\n" } });
    assert.equal(missing?.result.code, "invalid-request");

    const extraRequest = await handleMessage({
      v: 1,
      id: 2,
      op: "compile",
      request: { source: "export default 1\n", profileId: "preact-htm.v1", format: "htm" },
    });
    assert.equal(extraRequest?.result.code, "invalid-request");

    const extraEnvelope = await handleMessage({ v: 1, id: 3, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" }, host: "a" });
    assert.equal(extraEnvelope?.result.code, "invalid-request");

    const badId = await handleMessage({ v: 1, id: 0, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(badId, null);

    const missingId = await handleMessage({ v: 1, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(missingId, null);

    const malformed = await handleMessage({ v: 1, id: 4, op: "compile", request: { source: 42, profileId: "preact-htm.v1" } });
    assert.equal(malformed?.result.code, "invalid-request");
  });

  it("invalidates pending delivery on cancel", async () => {
    resetWorkerForTests();
    const cancel = await handleMessage({ v: 1, id: 11, op: "cancel" });
    assert.equal(cancel, null);
    const dropped = await handleMessage({ v: 1, id: 11, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(dropped, null);
    const next = await handleMessage({ v: 1, id: 12, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    assert.equal(next?.id, 12);
    assert.equal(next?.result.status, "ok");
  });
});
