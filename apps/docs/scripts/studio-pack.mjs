import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import manifest from "../src/lib/studio/manifest.json" with { type: "json" };

const { revision, tag, repository, assets } = manifest;
const paths = new Map(["graph", "scene", "entities", "class-hierarchies", "reconciliation-candidates", "citations"]
  .map(kind => [kind, kind === "citations" ? "ontology/citations.json" : kind + ".json"]));

// The tag may be recreated on a new commit with the same files. It must not move during staging.
export function checkTag(ref, commit) {
  if (ref !== commit) throw new Error("Studio release moved during staging for " + tag);
}

function inspectTag() {
  const ref = execFileSync("git", ["ls-remote", "--exit-code", "--refs",
    "https://github.com/" + repository + ".git", "refs/tags/" + tag], { encoding: "utf8", timeout: 30000 });
  return ref.trim().split(/\s+/)[0];
}

export function verifyAsset(asset, bytes) {
  if (!paths.has(asset.kind) || paths.get(asset.kind) !== asset.path ||
      bytes.byteLength !== asset.size || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
    throw new Error("Invalid Studio asset " + asset.kind);
  }
}

async function load(asset, commit) {
  if (paths.get(asset.kind) !== asset.path) throw new Error("Unknown Studio asset");
  const url = "https://raw.githubusercontent.com/" + repository + "/" + commit + "/.engram/studio/" + asset.path;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error("Studio asset unavailable " + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  verifyAsset(asset, data);
  return data;
}

export async function stage() {
  const commit = inspectTag();
  if (commit !== revision) console.warn("Studio tag", tag, "moved from", revision, "to", commit);
  if (new Set(assets.map(a => a.kind)).size !== paths.size || assets.length !== paths.size) {
    throw new Error("Incomplete Studio manifest");
  }
  const buffers = await Promise.all(assets.map(asset => load(asset, commit)));
  checkTag(inspectTag(), commit);
  const directory = new URL("../static/studio-data/mystery/" + revision + "/", import.meta.url);
  await mkdir(new URL("ontology/", directory), { recursive: true });
  for (const [i, asset] of assets.entries()) await writeFile(new URL(asset.path, directory), buffers[i]);
  console.log("Verified", assets.length, "Studio assets at", commit);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await stage();
