import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const goldens = {
  "entropic.dark": "0e0ba055a5c6f4362c78d8d0d1cc94e317c92249e165bb76d11b79ec66679d67",
  "entropic.light": "acca0825c53765b4ccc8e4c8b91714eb0cc1efdd6f5029024d95efd4e112ed0c",
  "forge.dark": "142b26fb6cdec24d725eb04ddb879aeda643cfbd6d8702ded17a98a8fa44934b",
  "forge.light": "69bca0fefe599d5a45255b2e8667abf5ab2ffe506da235a15f9a5e8b82999681",
  "sent-tech.dark": "582faf82e890a255eedcf3dc26b419245c67241774daf0a478717d833915b6ee",
  "sent-tech.light": "86fe2fd87193730fb355d96d25f605f009c8b262107f0b17ba8807da8c65bfb7"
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
    expect(hash(bytes)).toBe("8f990eb8540265ab81b744852a4e43465b5478875e8edfc328242ade74cd78ce");
  });

  it.each(Object.entries(goldens))("resolves %s to the approved pin", (id, contentDigest) => {
    const { body, pin } = entries.find((entry) => entry.body.id === id)!;
    const [theme, mode] = id.split(".");
    expect(body.source).toEqual({ theme, mode, themes: "0.23.0", tokens: "0.22.0" });
    expect(body.version).toBe("1.0.0");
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

  it("reproduces Engram #972's Sent Tech light vector and the six reconstructed test entries", () => {
    const fixtures = structuredClone(entries);
    for (const { body, pin } of fixtures) {
      body.version = pin.version = "0.1.0";
      body.source.themes = "0.23.0";
      body.source.tokens = "0.22.0";
      pin.contentDigest = hash(JSON.stringify(body));
    }
    expect(fixtures.find(({ body }) => body.id === "sent-tech.light")?.pin.contentDigest)
      .toBe("2763f4b3d25623cfbd4c3e7b597c5cbde9832d4f7c9b01b30340dcbfdab13f86");
    const json = JSON.stringify(fixtures);
    expect(Buffer.byteLength(json)).toBe(16162);
    expect(hash(json)).toBe("6f96cf3c56127288a735540ac7706906b6af76957f56ec47288ea24c97d1afeb");
  });
});
