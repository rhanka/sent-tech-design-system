// Build-time kitDigest: H(F(kitFiles)) over the framed kit tree.
// kitFiles holds kit.json plus every closure byte: the built worker/admission/
// emission/codec modules and the vendored parser bytes dist/acorn.mjs as
// package-relative logical paths. dist/digests.js is excluded: it embeds the
// digest and is generated after hashing.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

const { canonicalJsonBytes, frameFiles } = await import("../dist/codec.js");
const { KIT_JSON, PACK_JSON } = await import("../dist/kit-identity.js");
const { buildPolicy } = await import("../dist/policy.js");

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const kitJsonBytes = canonicalJsonBytes(KIT_JSON);
writeFileSync(join(dist, "kit.json"), kitJsonBytes);

const entries = [["kit.json", kitJsonBytes]];
for (const file of readdirSync(dist).filter((f) => f.endsWith(".js") || f.endsWith(".mjs")).sort()) {
  if (file === "digests.js") continue;
  entries.push([file, readFileSync(join(dist, file))]);
}

const framed = frameFiles(entries);
const kitDigest = sha(framed);
const allowListDigest = sha(canonicalJsonBytes(buildPolicy()));
const runtimePackDigest = sha(frameFiles([["pack.json", canonicalJsonBytes(PACK_JSON)]]));
const typeBundleDigest = sha(new Uint8Array([0, 0, 0, 0]));

writeFileSync(join(dist, "digests.js"), `export const KIT_DIGEST = ${JSON.stringify(kitDigest)};\n`);
writeFileSync(join(dist, "digests.d.ts"), `export declare const KIT_DIGEST: string;\n`);
writeFileSync(
  join(dist, "kit-digests.json"),
  `${JSON.stringify({ kitDigest, allowListDigest, runtimePackDigest, typeBundleDigest }, null, 2)}\n`,
);
console.log(`kitDigest ${kitDigest} over ${entries.length} files`);
