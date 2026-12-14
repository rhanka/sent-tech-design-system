import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dossierDiagramLayout, drawDossierDiagram, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

// Standalone witness for PR #444 r6 (R1.1), kept short so it can be read in full: a
// `card-overflow` diagnostic computed by the archimate@2 painter reaches the Focus
// layout result (`drawDossierDiagram` diagnostics), counts exactly the source
// characters the painted card does not show, and the wide Focus gate refuses the
// drawing for it. The scene it edits is the `information-structure` golden fixture.

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx");
const long = "Enregistrement des sinistres de la région nord pour l'ensemble des agences et des partenaires courtiers du réseau";

/** Same FNV-1a 64 as the dossier source reader, to re-seal an edited extension. */
function fnv1a64(content: string): string {
  let hash = 0xcbf2_9ce4_8422_2325n;
  for (const byte of new TextEncoder().encode(content)) hash = ((hash ^ BigInt(byte)) * 0x0000_0100_0000_01b3n) & 0xffff_ffff_ffff_ffffn;
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function withLongTitle(title: string = long) {
  const parsed = JSON.parse(readFileSync(join(fixtureDir, "information-structure.scene.json"), "utf8")) as {
    scene: { extensions: { namespace: string; source: string }[] };
  };
  const scene = parsed.scene;
  const extensions = scene.extensions.map((ext) => {
    if (ext.namespace !== "sentropic:diagram-presentation") return ext;
    const source = JSON.parse(ext.source) as { entities: Record<string, { text: { title: string } }> };
    const first = Object.keys(source.entities)[0]!;
    source.entities[first]!.text.title = title;
    const next = JSON.stringify(source);
    return { ...ext, source: next, contentHash: fnv1a64(next) };
  });
  return { ...scene, extensions };
}

describe("archimate@2 card-overflow reaches the Focus layout result", () => {
  it("reports the cut title in drawDossierDiagram diagnostics, counts the hidden characters against the painted SVG, and refuses the wide drawing", () => {
    const scene = withLongTitle();
    const layout = { ...dossierDiagramLayout(readDossierScene("long", scene)), targetWidth: 992 };
    const drawing = drawDossierDiagram("long", "long", layout, []);
    const overflow = drawing.diagnostics.filter((d) => (d as { code?: string }).code === "card-overflow") as { slot: string; text: string; hiddenLength: number }[];
    expect(overflow.map((d) => d.slot)).toEqual(["title"]);
    expect(overflow[0]!.text).toBe(long);
    expect(overflow[0]!.hiddenLength).toBeGreaterThan(0);
    // the diagnostic counts exactly the characters after the kept prefix painted in the SVG
    const cardAt = drawing.svg.indexOf('data-archimate-truncated="title"');
    expect(cardAt).toBeGreaterThanOrEqual(0);
    const cardSvg = drawing.svg.slice(cardAt, drawing.svg.indexOf("data-scene-occurrence", cardAt));
    const titles = [...cardSvg.matchAll(/data-archimate-role="title"[^>]*>([^<]*)</g)].map((m) => m[1]!.replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
    const paintedKept = titles.join(" ").replace(/…$/, "");
    expect(titles.length).toBeGreaterThan(0);
    expect(long.startsWith(paintedKept)).toBe(true);
    expect(overflow[0]!.hiddenLength).toBe(long.length - paintedKept.length);
    expect(drawing.svg).toContain("…");
    // and the wide Focus gate refuses a drawing whose card text is cut, like any overflow
    expect(() => prepareDossierDiagram("long", "long", readDossierScene("long", scene), { targetWidth: 992 })).toThrow(/card-overflow/);
  });
});
