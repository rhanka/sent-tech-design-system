import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { differences, readPorts } from "./port-parity.js";

// Each exception records one public component or prop, in React / Preact /
// Angular order. "-" means absent. "native" means the JSX host forwards it.
// Keep the de9d36955c rows under their original Git guard. The additional
// dimensions were measured separately on 75778b37f4 before fixing Modal.
const directory = resolve(import.meta.dirname, "..");
const files = ["port-parity-2026-12-27.json", "port-parity-details-2026-12-27.json"] as const;
const rows = (file: string): string[] => JSON.parse(readFileSync(join(directory, file), "utf8"));

function checkRows(actual: string[], filename: string) {
  const allowed = rows(filename);
  expect(actual.filter(line => !allowed.includes(line)), "New port differences").toEqual([]);
  expect(allowed.filter(line => !actual.includes(line)), "Delete resolved exceptions").toEqual([]);
  expect(actual).toEqual(allowed);
}

describe("React, Preact and Angular public parity", () => {
  it("matches the remaining dated exceptions exactly, including props of re-exported components", () => {
    // The index shard can run before the React build. Read the same JSX it ships.
    execFileSync(process.execPath, [resolve(directory, "../components-react/scripts/emit-diagram.mjs")]);
    const catalogs = readPorts(resolve(directory, ".."));
    for (const catalog of catalogs) {
      const modal = catalog.get("Modal")!;
      expect(modal.get("closeOnOutsideClick default")).toBe("false");
      expect(modal.get("lockScroll default")).toBe("true");
      expect(modal.get("onClose args")).toBe("()");
      expect(catalog.get("IdentityMenu")!.get("onOpenChange args")).toBe("(boolean)");
      const figure = catalog.get("DiagramSceneFigure")!;
      expect(figure.get("hostLocale")).toBe("string");
      expect(figure.get("onCameraChange args")).toBe("(DiagramSceneCamera)");
      expect(figure.get("onPortraitChange args")).toBe("(boolean)");
    }
    // An extra row in the new file can never authorize a component or prop gap.
    const actual = differences(catalogs);
    const detail = (row: string) => /^\S+ (?:default|(?:output )?args) /.test(row);
    checkRows(actual.filter(row => !detail(row)), files[0]);
    checkRows(actual.filter(detail), files[1]);
  }, 60_000);

  it.each(files)("does not add exceptions to the version of %s already in Git", filename => {
    const allowed = rows(filename);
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

  it("detects changed defaults, callback arity, optional arguments and output payloads from source", () => {
    const root = mkdtempSync(join(tmpdir(), "port-parity-"));
    function source(port: string, text: string) {
      const src = join(root, "components-" + port, "src");
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, "index.ts"), text);
    }
    try {
      for (const port of ["react", "preact"]) {
        source(port, `
          export type ProbeProps = {
            lock?: boolean;
            onToggle?: (open: boolean) => void;
            onChange?: (value: string) => void;
            onSelect?: (id: string, index?: number) => void;
          };
          const forwardRef = (render: (props: ProbeProps) => void) => render;
          export const Probe = forwardRef(({ lock: enabled = false }) => {});
        `);
      }
      source("angular", `
        import type { ProbeProps } from "@sentropic/design-system-preact";
        declare const Component: any, Input: any, Output: any;
        declare class EventEmitter<T> { emit(value: T): void }
        @Component({}) export class Probe {
          @Input('lock') locked = true;
          @Input() onToggle?: ProbeProps["onToggle"];
          @Output() change = new EventEmitter<number>();
          @Input() onSelect?: (id: string, index: number | undefined, ...rest: string[]) => void;
        }
      `);
      const catalogs = readPorts(root);
      // The fixture has only sources, like the index shard before Preact builds.
      expect(catalogs[2]!.get("Probe")!.get("onToggle args")).toBe("(boolean)");
      expect(differences(catalogs)).toEqual([
        "Probe.lock default false / false / true",
        "Probe.onChange args (string) / (string) / (number)",
        "Probe.onSelect args (string, ?number | undefined) / (string, ?number | undefined) / (string, number | undefined, ...string[])",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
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
