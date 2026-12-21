import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const goldens = {
  "entropic.dark": "b335a8a3cd36bd54609ee5fdf6f135a68c7bdee9995a374bd14298b7396143ea",
  "entropic.light": "453e19e2c5fe6ba113e49474857309536a45385eb39d5bd0a6899ba383d84717",
  "forge.dark": "d405f48976a47743bf24c5848eb7f1a6619841a31629a89a3c9e7255f5b0ee56",
  "forge.light": "0d37f026b9449631fafbaeec48b02f944b0f763b300762de57936296c4357c9a",
  "sent-tech.dark": "3bcaa8949a4109d4d8929495178f7c67ddbb15bc856591a465b723605314a8b0",
  "sent-tech.light": "eeb41d6e96187a8b2e282502bc553919c94185db1aba84c52ef17bf70eb17427"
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
    expect(hash(bytes)).toBe("c362f49a1f8b66818d5bea39522b3933f6e99e57d43c21810a83ddad131f0a1b");
  });

  it.each(Object.entries(goldens))("resolves %s to the approved pin", (id, contentDigest) => {
    const { body, pin } = entries.find((entry) => entry.body.id === id)!;
    const [theme, mode] = id.split(".");
    expect(body.source).toEqual({ theme, mode, themes: "0.23.2", tokens: "0.23.2" });
    expect(body.version).toBe("1.0.2");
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

  function replay(version: string, tokens = "0.22.0") {
    const fixtures = structuredClone(entries);
    for (const { body, pin } of fixtures) {
      body.version = pin.version = version;
      body.source.themes = "0.23.0";
      body.source.tokens = tokens;
      pin.contentDigest = hash(JSON.stringify(body));
    }
    return fixtures;
  }

  it("replays the approved Themes 0.23.0 registry", () => {
    expect(hash(JSON.stringify(replay("1.0.1", "0.23.0"))))
      .toBe("aa23378d53b77cff46e1f28623e5705f52b87e89fca2f68602a5fb2af68a3848");
  });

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
