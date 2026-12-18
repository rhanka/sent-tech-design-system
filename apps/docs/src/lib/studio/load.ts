import { base } from "$app/paths";
import manifest from "./manifest.json";
import { decode } from "./decode";

export async function loadPack(signal: AbortSignal) {
  const root = base + "/studio-data/mystery/" + manifest.revision + "/";
  const entries = await Promise.all(manifest.assets.map(async asset => {
    const response = await fetch(root + asset.path, { signal, redirect: "error" });
    if (!response.ok) throw new Error("Missing " + asset.kind);
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hex = Array.from(digest, v => v.toString(16).padStart(2, "0")).join("");
    if (bytes.byteLength !== asset.size || hex !== asset.sha256) throw new Error("Invalid " + asset.kind);
    return [asset.kind, JSON.parse(new TextDecoder().decode(bytes))];
  }));
  return decode(Object.fromEntries(entries), manifest.revision);
}
