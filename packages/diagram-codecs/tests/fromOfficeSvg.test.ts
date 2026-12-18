/**
 * Read-back tests (`OFFICE-VECTOR-1`, lot 1): our own output must round-trip
 * with zero changes, and a scripted edit must produce an exact change list.
 */
import {
  layoutScene,
  resolveScene,
  type SceneLayoutInput,
  type SceneModel,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import { describe, expect, it } from "vitest";

import {
  PROJECTED_CHAIN_TARGET_WIDTH,
  PROJECTED_CHAIN_WINDOW_HEIGHT,
  projectedChainFixture,
} from "../../diagram-canvas/test-support/projectedChainFixture.js";
import * as codecs from "../src/index.js";
import { canonicalSceneJson, fromOfficeSvg, officeGroupId, parsePresentationXml, readOfficeElements, readOfficeManifest, toOfficeSvg } from "../src/index.js";
import { OfficeImportRefusal } from "../src/svg-import-security.js";

function resolve(collapsed: readonly SceneOccurrenceRef[] = []): SceneModel {
  const fixture = projectedChainFixture();
  const input: SceneLayoutInput = {
    document: fixture.document,
    presentation: fixture.presentation,
    registry: fixture.registry,
    bindings: fixture.bindings,
    measureLines: fixture.measureLines,
    hints: fixture.hints,
    targetWidth: PROJECTED_CHAIN_TARGET_WIDTH,
    collapsed: [...collapsed],
  };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(`refused: ${JSON.stringify(result.refusals)}`);
  return resolveScene(result, input, {
    viewWidth: PROJECTED_CHAIN_TARGET_WIDTH,
    windowHeight: PROJECTED_CHAIN_WINDOW_HEIGHT,
  });
}

function exported(scene: SceneModel = resolve()) {
  return toOfficeSvg(scene, { documentDigest: canonicalSceneJson(scene), revision: 7 });
}

/** The document re-exported by LibreOffice: no manifest, object names kept. */
function withoutManifest(svg: string): string {
  return svg.replace(/<metadata id="sentropic-engram">[\s\S]*?<\/metadata>/, "");
}

describe("fromOfficeSvg", () => {
  it("round-trips our own output with zero changes", () => {
    const { svg, baseline } = exported();
    const diff = fromOfficeSvg(svg, baseline);
    expect(diff.changes).toEqual([]);
    expect(diff.verified).toBe(true);
    expect(diff.revision).toBe(7);
  });

  it("round-trips a folded scene with zero changes", () => {
    const fixture = projectedChainFixture();
    const { svg, baseline } = exported(resolve([fixture.foldOccurrence]));
    expect(fromOfficeSvg(svg, baseline).changes).toEqual([]);
  });

  it("still recovers every engram id once the manifest is gone", () => {
    const { svg, baseline } = exported();
    const stripped = withoutManifest(svg);
    expect(stripped).not.toContain("<metadata");
    const diff = fromOfficeSvg(stripped, baseline);
    expect(diff.verified).toBe(false);
    expect(diff.changes).toEqual([]);
    const found = readOfficeElements(stripped);
    for (const element of baseline.elements) expect(found.some((candidate) => candidate.id === element.id)).toBe(true);
  });

  it("reports a renamed object once, with its old and new names", () => {
    const { svg, baseline } = exported();
    const edited = svg.replace(
      `<title>occurrence:e.parser</title>`,
      `<title>Parser (renamed)</title>`,
    );
    const diff = fromOfficeSvg(edited, baseline);
    expect(diff.changes).toEqual([
      { kind: "renamed", id: "occurrence:e.parser", to: "Parser (renamed)", elementKind: "card" },
    ]);
  });

  it("reports a moved shape with its box before and after", () => {
    const { svg, baseline } = exported();
    const marker = `<g id="${officeGroupId("occurrence:e.planner")}" data-engram-kind="card"><title>occurrence:e.planner</title>`;
    const start = svg.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    const before = svg.slice(start, svg.indexOf("</g>", start) + "</g>".length);
    // A product that moves a shape wraps its geometry in a `translate`.
    const editedBody = before
      .replace(/<\/g>$/, "")
      .replace(/(<desc>[\s\S]*?<\/desc>)/, '$1<g transform="translate(40 25)">')
      .concat("</g></g>");
    const edited = svg.replace(before, editedBody);
    const diff = fromOfficeSvg(edited, baseline);
    expect(diff.changes).toHaveLength(1);
    const [change] = diff.changes;
    expect(change!.kind).toBe("moved");
    expect(change!.id).toBe("occurrence:e.planner");
    expect(change!.from).toEqual({ x: 696, y: 398.75, width: 352, height: 154 });
    expect(change!.toBbox).toEqual({ x: 736, y: 423.75, width: 352, height: 154 });
  });

  it("reports a resized shape", () => {
    const { svg, baseline } = exported();
    // Widen the handoff card's border rect from 350 to 420.
    const resized = svg.replace(
      /(<g id="engram-occurrence_e\.handoff"[^>]*>[\s\S]*?<rect x="1221" y="200\.38" width=")350/,
      "$1420",
    );
    expect(resized).not.toBe(svg);
    const diff = fromOfficeSvg(resized, baseline);
    expect(diff.changes).toHaveLength(1);
    expect(diff.changes[0]!.kind).toBe("moved");
    expect(diff.changes[0]!.id).toBe("occurrence:e.handoff");
    expect(diff.changes[0]!.from).toEqual({ x: 1220, y: 199.38, width: 352, height: 154 });
    expect(diff.changes[0]!.toBbox).toMatchObject({ x: 1220, y: 199.38, width: 422, height: 154 });
  });

  it("reports a deleted element", () => {
    const { svg, baseline } = exported();
    const start = svg.indexOf(`<g id="${officeGroupId("occurrence:e.renderer")}"`);
    const end = svg.indexOf("</g>", start) + "</g>".length;
    const edited = svg.slice(0, start) + svg.slice(end);
    const diff = fromOfficeSvg(edited, baseline);
    expect(diff.changes).toEqual([
      {
        kind: "deleted",
        id: "occurrence:e.renderer",
        elementKind: "card",
        from: { x: 152, y: 648.75, width: 352, height: 154 },
      },
    ]);
  });

  it("reports an element the user drew as added, or unverified without a manifest", () => {
    const { svg, baseline } = exported();
    const added =
      '<g id="shape-42" data-engram-kind="card"><title>shape-42</title><desc>Ad-hoc note</desc>' +
      '<rect x="1500" y="400" width="120" height="60" fill="#ffffff" stroke="#64748b"/></g>';
    const withShape = svg.replace("</g></svg>", `${added}</g></svg>`);
    expect(fromOfficeSvg(withShape, baseline).changes).toEqual([
      {
        kind: "added",
        id: "shape-42",
        elementKind: "card",
        toBbox: { x: 1500, y: 400, width: 120, height: 60 },
      },
    ]);
    expect(fromOfficeSvg(withoutManifest(withShape), baseline).changes).toEqual([
      {
        kind: "unverified",
        id: "shape-42",
        elementKind: "card",
        toBbox: { x: 1500, y: 400, width: 120, height: 60 },
      },
    ]);
  });

  it("matches a product that renamed every group by its index through the description", () => {
    const { baseline } = exported();
    // What an importer/serialiser leaves: generic group names, the engram id
    // only in the group id, and the words in the description.
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="layer1">' +
      '<g id="g1"><title>Group</title><desc>occurrence:e.parser</desc><rect x="32" y="278.75" width="352" height="154"/></g>' +
      '<g id="g2"><title>Group</title><desc>occurrence:e.planner</desc><rect x="492" y="278.75" width="352" height="154"/></g>' +
      '<g id="g3"><title>Group</title><desc>occurrence:e.renderer</desc><rect x="32" y="504.75" width="352" height="154"/></g>' +
      '<g id="g4"><title>Group</title><desc>occurrence:e.handoff</desc><rect x="956" y="139.38" width="352" height="154"/></g>' +
      "</g></svg>";
    const diff = fromOfficeSvg(source, baseline);
    const ids = diff.changes.map((change) => `${change.kind}:${change.id}`).sort();
    expect(diff.verified).toBe(false);
    // Nothing of the frames, edges or labels survived, and the four cards are
    // recognised by their description — not reported as new shapes.
    expect(ids).not.toContain("unverified:occurrence:e.parser");
    expect(diff.changes.filter((change) => change.kind === "moved").map((change) => change.id).sort()).toEqual([
      "occurrence:e.handoff",
      "occurrence:e.parser",
      "occurrence:e.planner",
      "occurrence:e.renderer",
    ]);
  });

  it("verifies the digest it reads back against the scene it exported", () => {
    const scene = resolve();
    const digest = canonicalSceneJson(scene);
    const { svg } = toOfficeSvg(scene, { documentDigest: digest, revision: "r7" });
    const metadata = /<metadata id="sentropic-engram">([\s\S]*?)<\/metadata>/.exec(svg)![1]!;
    const parsed = JSON.parse(metadata.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
    expect(parsed.documentDigest).toBe(digest);
    expect(parsed.elements.map((element: { id: string }) => element.id)).toContain("occurrence:e.parser");
  });
});

describe("presentation XML reader contract (CE-22)", () => {
  it("no longer exports unguarded parseSvgXml publicly and re-exports isEngramMetadata", () => {
    expect("parseSvgXml" in codecs).toBe(false);
    expect("isEngramMetadata" in codecs).toBe(true);
  });

  it("reads self-closing tags, comments, CDATA and entities in valid SVG", () => {
    const node = parsePresentationXml(
      '<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" x="1" y=\'2\'><g/><desc><![CDATA[<raw>]]></desc><text>&amp;&lt;</text></svg>',
    );
    expect(node.localName).toBe("svg");
    expect(node.attrs).toEqual({ xmlns: "http://www.w3.org/2000/svg", x: "1", y: "2" });
    expect(node.children.map((child) => child.localName)).toEqual(["g", "desc", "text"]);
    expect(node.children[1]!.text).toBe("<raw>");
    expect(node.children[2]!.text).toBe("&<");
  });

  it("refuses a truncated document deterministically instead of partially parsing it", () => {
    const truncated =
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="engram-x"><title>x</title><rect width="1" height="1"/></g><g><ti';
    expect(() => readOfficeElements(truncated)).toThrow(OfficeImportRefusal);
    expect(() => readOfficeElements(truncated)).toThrow(/import-xml-syntax/);
  });
});

describe("import gate on the read-back entry points (CE-22)", () => {
  const baseline = { digest: "d", revision: 1, elements: [] };

  it("refuses an untrusted file carrying a prefixed script before diffing it", () => {
    const hostile = `<svg xmlns="http://www.w3.org/2000/svg"><x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script></svg>`;
    expect(() => fromOfficeSvg(hostile, baseline)).toThrow(OfficeImportRefusal);
    expect(() => readOfficeElements(hostile)).toThrow(OfficeImportRefusal);
    expect(() => readOfficeManifest(hostile)).toThrow(OfficeImportRefusal);
  });

  it("refuses an undeclared prefix instead of silently skipping the element", () => {
    const hostile = `<svg xmlns="http://www.w3.org/2000/svg"><wrap:g/></svg>`;
    expect(() => fromOfficeSvg(hostile, baseline)).toThrow(/xmlns-prefix-undeclared/);
  });

  it("extracts elements and manifest from namespace-prefixed SVG trees", () => {
    const prefixed =
      '<s:svg xmlns:s="http://www.w3.org/2000/svg">' +
      '<s:metadata id="sentropic-engram">{"schema":"sentropic.diagram-vector/1","revision":9,"elements":[]}</s:metadata>' +
      '<s:g id="engram-a" data-engram-kind="card"><s:title>a</s:title><s:rect x="11" y="21" width="100" height="50"/></s:g>' +
      "</s:svg>";
    expect(readOfficeManifest(prefixed)?.revision).toBe(9);
    const elements = readOfficeElements(prefixed);
    expect(elements).toHaveLength(1);
    expect(elements[0]!.id).toBe("a");
    const diff = fromOfficeSvg(prefixed, { digest: "", revision: 9, elements: [{ id: "a", kind: "card", bbox: { x: 10, y: 20, width: 102, height: 52 } }] });
    expect(diff.verified).toBe(true);
    expect(diff.changes).toEqual([]);
  });

  it("refuses empty or ill-typed engram metadata with OfficeImportRefusal instead of returning undefined", () => {
    const withMeta = (json: string): string => `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="sentropic-engram">${json}</metadata></svg>`;
    for (const bad of [" ", '{"schema":"x","elements":"bad"}', '{"schema":"x","elements":[{"id":"a"}]}']) {
      expect(() => readOfficeManifest(withMeta(bad))).toThrow(OfficeImportRefusal);
      expect(() => readOfficeManifest(withMeta(bad))).toThrow(/import-metadata-invalid/);
      expect(() => fromOfficeSvg(withMeta(bad), baseline)).toThrow(OfficeImportRefusal);
    }
  });

  it("handles a 256 KiB unclosed translate(1   … attribute in linear time (< 50 ms) without ReDoS", () => {
    const prefix = "translate(1";
    const bigTransform = prefix + " ".repeat(256 * 1024 - prefix.length);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg"><g id="engram-a" data-engram-kind="card">` +
      `<title>a</title><g transform="${bigTransform}"><rect x="10" y="20" width="50" height="30"/></g></g></svg>`;
    const t0 = performance.now();
    const elements = readOfficeElements(svg);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
    expect(elements).toHaveLength(1);
    expect(elements[0]!.bbox).toEqual({ x: 10, y: 20, width: 50, height: 30 });
  });
});
