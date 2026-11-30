import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { loadArchimateM1Fixture, parseArchimateM1Manifest } from "../src/archimate-fixture.js";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..", "fixtures", "archimate-m1");
const manifestBytes = readFileSync(join(dir, "manifest.json"), "utf8");
const validBytes = readFileSync(join(dir, "valid.json"), "utf8");
const refusedBytes = readFileSync(join(dir, "refused.json"), "utf8");

describe("archimate-m1 fixture (M1.1)", () => {
  it("loads the accepted pair through hashed bytes and matching G0/native pins", () => {
    const loaded = loadArchimateM1Fixture({ manifestBytes, validBytes, refusedBytes });
    expect(loaded.manifest.fixture).toBe("archimate-m1");
    expect(loaded.familyPin.id).toBe("archimate");
    expect(loaded.familyPin.version).toBe("2.0.0");
    expect(loaded.profileDigest).toBe(loaded.familyPin.contentDigest);
    expect(Object.keys(loaded.validDocument.entities)).toHaveLength(3);
  });

  it("refuses tampered bytes before parsing", () => {
    expect(() =>
      loadArchimateM1Fixture({ manifestBytes, validBytes: `${validBytes} `, refusedBytes }),
    ).toThrow(/digest mismatch/);
  });

  it("refuses the unknown endpoint at its own gate", () => {
    const loaded = loadArchimateM1Fixture({ manifestBytes, validBytes, refusedBytes });
    expect(loaded.refusedDocument.relations["relation:planner-calendar"]).toBeDefined();
  });

  it("refuses a manifest that names another profile", () => {
    const renamed = manifestBytes.replace('"archimate@2"', '"archimate@1"');
    expect(() => parseArchimateM1Manifest(renamed)).toThrow(/profile pin mismatch/);
  });
});
