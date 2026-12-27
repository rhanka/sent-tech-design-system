import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { differences, readPorts } from "./port-parity.js";

// Each exception records one public component or prop, in React / Preact /
// Angular order. "-" means absent. "native" means the JSX host forwards it.
// Measured on de9d36955c, with resolved differences removed. Never regenerate
// this file to accept a new difference.
const directory = resolve(import.meta.dirname, "..");
const filename = "port-parity-2026-12-27.json";
const allowed: string[] = JSON.parse(readFileSync(join(directory, filename), "utf8"));

describe("React, Preact and Angular public parity", () => {
  it("matches the remaining dated exceptions exactly, including props of re-exported components", () => {
    const catalogs = readPorts(resolve(directory, ".."));
    const actual = differences(catalogs);
    expect(actual.filter(line => !allowed.includes(line)), "New port differences").toEqual([]);
    expect(allowed.filter(line => !actual.includes(line)), "Delete resolved exceptions").toEqual([]);
    expect(actual).toEqual(allowed);
  }, 60_000);

  it("does not add exceptions to the version already in Git", () => {
    // A source archive or the first commit introducing the list has no prior copy.
    for (const ref of ["origin/main", "HEAD^", "HEAD"]) {
      const previous = spawnSync("git", ["show", ref + ":packages/component-index/" + filename], {
        cwd: directory, encoding: "utf8",
      });
      if (previous.status !== 0) continue;
      const known = new Set<string>(JSON.parse(previous.stdout));
      expect(allowed.filter(line => !known.has(line)), "Only removal is allowed").toEqual([]);
    }
  });

  it("detects one-sided exports, missing props and incompatible scalar domains", () => {
    const catalogs = ["boolean", "boolean", "string"].map(type =>
      new Map([["Probe", new Map([["compact", type]])]]));
    expect(differences(catalogs)).toEqual(["Probe.compact boolean / boolean / string"]);
    catalogs[2]!.get("Probe")!.delete("compact");
    expect(differences(catalogs)).toEqual(["Probe.compact boolean / boolean / -"]);
    catalogs[1]!.clear();
    catalogs[2]!.clear();
    expect(differences(catalogs)).toEqual(["Probe missing preact,angular"]);
  });
});
