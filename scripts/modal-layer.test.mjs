import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

test("all modal adapters ship the shared document stack", () => {
  const script = fileURLToPath(new URL("./sync-modal-layer.mjs", import.meta.url));
  assert.doesNotThrow(() => execFileSync(process.execPath, [script, "--check"]));
});
