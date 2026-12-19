import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const goldens = {
  "entropic.dark": "d9ea34379b732e17a41158399e70c7e9ed4f6b6d267af372bb52a9461253952a",
  "entropic.light": "b359c48d6dab9154eaacd4e46082971cc8f74383b4d1022ad60abedacf7d21c1",
  "forge.dark": "1d88cbbcad347e0773f5616b511aa489baa990874995f518f0c52ebdc784feb4",
  "forge.light": "070963602d63cc6d93d05ab3cbf340277b0d4acc1939524898eddda54992a2b1",
  "sent-tech.dark": "e5864ef0cd73273f851e2ab757ab942a12e25eaf0338a84f1e5f3018d8db676e",
  "sent-tech.light": "3313df86a0f55fd814b5727114c6054d7dc4c2c1354f8974361a0168754062e0"
};

type Pin = { id: string; version: string; contentDigest: string };
type Entry = {
  pin: Pin;
  body: {
    id: string;
    version: string;
    notationPin: Pin;
    source: { theme: string; mode: string; themes: string; tokens: string };
    colours: Record<string, string>;
    layers: Record<string, string>;
    fonts: Record<string, string>;
    rgb: Record<string, string>;
    faces: Record<string, string>;
  };
};

const bytes = readFileSync("office/v1/registry.json", "utf8");
const entries: Entry[] = JSON.parse(bytes);
// The packed JSON already has canonical key order. Preserve it when substituting
// the peer's test identity, including the nested notation digest.
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

describe("Office registry v1", () => {
  it("ships exactly the six approved bodies in canonical order", () => {
    expect(bytes).toBe(JSON.stringify(entries));
    expect(entries.map(({ body }) => body.id)).toEqual(Object.keys(goldens));
    expect(hash(bytes)).toBe("aa23378d53b77cff46e1f28623e5705f52b87e89fca2f68602a5fb2af68a3848");
  });

  it.each(Object.entries(goldens))("resolves %s to the approved pin", (id, contentDigest) => {
    const { body, pin } = entries.find((entry) => entry.body.id === id)!;
    const [theme, mode] = id.split(".");
    expect(body.source).toEqual({ theme, mode, themes: "0.23.0", tokens: "0.23.0" });
    expect(body.version).toBe("1.0.1");
    expect(pin).toEqual({ id, version: body.version, contentDigest });
    expect(hash(JSON.stringify(body))).toBe(contentDigest);
    expect(Object.keys(body.colours)).toHaveLength(12);
    expect(Object.keys(body.layers)).toHaveLength(10);
    expect(Object.keys(body.fonts)).toHaveLength(2);
    const colours = [...Object.values(body.colours), ...Object.values(body.layers)];
    expect(colours.sort()).toEqual(Object.keys(body.rgb));
    expect(Object.values(body.fonts).sort()).toEqual(Object.keys(body.faces));
    expect(new Set([...colours, ...Object.values(body.fonts)]).size).toBe(24);
    for (const value of Object.values(body.rgb)) expect(value).toMatch(/^[0-9A-F]{6}$/);
    expect(body.faces).toEqual({ "--st-font-display": "Inter", "--st-font-sans": "Inter" });
    expect(body.rgb[body.colours.dk1]).toBe(mode === "dark" ? "EFF2F5" : "0F172A");
    expect(body.rgb[body.colours.lt1]).toBe(mode === "dark" ? "080C10" : "FFFFFF");
    expect(body.rgb[body.layers.business]).toBe(mode === "dark" ? "3F3616" : "FEF4B9");
  });

  function replay(version: string) {
    const fixtures = structuredClone(entries);
    for (const { body, pin } of fixtures) {
      body.version = pin.version = version;
      body.source.themes = "0.23.0";
      body.source.tokens = "0.22.0";
      pin.contentDigest = hash(JSON.stringify(body));
    }
    return fixtures;
  }

  it("replays the original G-DS-4 registry with Tokens 0.22.0", () => {
    expect(hash(JSON.stringify(replay("1.0.0"))))
      .toBe("8f990eb8540265ab81b744852a4e43465b5478875e8edfc328242ade74cd78ce");
  });

  it("reproduces Engram #972's Sent Tech light vector and the six reconstructed test entries", () => {
    const fixtures = replay("0.1.0");
    expect(fixtures.find(({ body }) => body.id === "sent-tech.light")?.pin.contentDigest)
      .toBe("2763f4b3d25623cfbd4c3e7b597c5cbde9832d4f7c9b01b30340dcbfdab13f86");
    const json = JSON.stringify(fixtures);
    expect(Buffer.byteLength(json)).toBe(16162);
    expect(hash(json)).toBe("6f96cf3c56127288a735540ac7706906b6af76957f56ec47288ea24c97d1afeb");
  });
});
