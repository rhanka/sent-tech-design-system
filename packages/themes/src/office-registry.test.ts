import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const goldens = {
  "entropic.dark": "c090a424e89ded83f51725d1e55fbcc0f6efef3dcb245c496ebf0b90bf5dfdb2",
  "entropic.light": "782b0f9712a9cadf830462991f334898406075e48965d820f2fde9c535d9f186",
  "forge.dark": "9f5211b439534822cc8b040271fc5b5f641a10d87fbbf3e5b84d32c4a20db628",
  "forge.light": "7b592032b37d64759afaa23c16a2071382d151aaf6bf8b29a32bb55d18a1e36d",
  "sent-tech.dark": "657c71a4b9d6a6d86c8618b3191f3d28d23662d45ea0f8f31ba21e3ba40d9897",
  "sent-tech.light": "4f1566c92bcd409c5a4ce402addc52a6ab6ca1a16beb5cbb6f389de10fe4bca6"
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
    expect(hash(bytes)).toBe("d4777e2af19181cf39f1ef0399a81829e36a84394264ddff3c39662309bfbcbb");
  });

  it.each(Object.entries(goldens))("resolves %s to the approved pin", (id, contentDigest) => {
    const { body, pin } = entries.find((entry) => entry.body.id === id)!;
    const [theme, mode] = id.split(".");
    expect(body.source).toEqual({ theme, mode, themes: "0.23.4", tokens: "0.23.4" });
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
