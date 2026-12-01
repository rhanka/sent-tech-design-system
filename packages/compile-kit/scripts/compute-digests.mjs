// Build-time digests (L1b): kitDigest over the framed kit tree, plus the
// full private pack closure digest. kitFiles holds kit.json plus the built
// worker/admission/emission/codec/controller/frame modules as
// package-relative logical paths. dist/digests.js and dist/pack-digest.js are
// excluded: they embed the digests and are generated after hashing.
// runtimePackDigest is H(F(packFiles)) over every file staged under
// dist/pack (stable logical paths, JCS pack.json); ephemeral frame URLs,
// credentials and the pack's own outer digest are excluded.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

const { canonicalJsonBytes, frameFiles } = await import("../dist/codec.js");
const { KIT_JSON } = await import("../dist/kit-identity.js");
const { buildPolicy } = await import("../dist/policy.js");

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const kitJsonBytes = canonicalJsonBytes(KIT_JSON);
writeFileSync(join(dist, "kit.json"), kitJsonBytes);

const entries = [["kit.json", kitJsonBytes]];
for (const file of readdirSync(dist).filter((f) => f.endsWith(".js")).sort()) {
  // Generated digest carriers plus the test-only bootstrap never enter the
  // framed kit tree: the test bootstrap ships only inside the harness.
  if (file === "digests.js" || file === "pack-digest.js" || file === "frame-bootstrap-test.js") continue;
  entries.push([file, readFileSync(join(dist, file))]);
}

const framed = frameFiles(entries);
const kitDigest = sha(framed);
const allowListDigest = sha(canonicalJsonBytes(buildPolicy()));

const packDir = join(dist, "pack");
let runtimePackDigest;
if (existsSync(packDir)) {
  const packEntries = readdirSync(packDir)
    .filter((f) => !f.endsWith(".map"))
    .sort()
    .map((f) => [f, readFileSync(join(packDir, f))]);
  runtimePackDigest = sha(frameFiles(packEntries));
} else {
  const { PACK_JSON } = await import("../dist/kit-identity.js");
  runtimePackDigest = sha(frameFiles([["pack.json", canonicalJsonBytes(PACK_JSON)]]));
}
const typeBundleDigest = sha(new Uint8Array([0, 0, 0, 0]));

writeFileSync(join(dist, "digests.js"), `export const KIT_DIGEST = ${JSON.stringify(kitDigest)};\n`);
writeFileSync(join(dist, "digests.d.ts"), `export declare const KIT_DIGEST: string;\n`);
writeFileSync(join(dist, "pack-digest.js"), `export const RUNTIME_PACK_DIGEST = ${JSON.stringify(runtimePackDigest)};\n`);
writeFileSync(join(dist, "pack-digest.d.ts"), `export declare const RUNTIME_PACK_DIGEST: string;\n`);
writeFileSync(
  join(dist, "kit-digests.json"),
  `${JSON.stringify({ kitDigest, allowListDigest, runtimePackDigest, typeBundleDigest }, null, 2)}\n`,
);
console.log(`kitDigest ${kitDigest} over ${entries.length} files, pack ${runtimePackDigest}`);
