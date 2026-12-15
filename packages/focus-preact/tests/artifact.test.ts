/**
 * The standalone artifact (P1-5, P1-8, OD2, OD3).
 *
 * What is proven here: one self-contained HTML file, byte-identical across two
 * builds, no external resource of any kind, a CSP whose hashes are verified
 * against the exact inline bytes, an SSR body that stays readable with
 * JavaScript disabled, selective bundling, and a size report with no cap.
 */

import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { cspHash, buildStandalone, clientContracts, formatSizes, sanitize } from "../src/artifact/standalone.js";
import type { BuildResult } from "../src/artifact/standalone.js";
import { digestOf } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import type { ContractDossier } from "../src/types.js";
import { clone, fixture, inventory, paths, snapshot } from "./helpers.js";

let demo: BuildResult;
let second: BuildResult;
let dossier: ContractDossier;

beforeAll(async () => {
  dossier = fixture("dossier.demo.json");
  demo = await buildStandalone(dossier as unknown as JsonValue, { paths: paths(), assets: inventory() });
  second = await buildStandalone(dossier as unknown as JsonValue, { paths: paths(), assets: inventory() });
}, 180_000);

function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1] as string);
}

/** Namespace URIs a Preact element may carry; they are not resources. */
const NAMESPACES = new Set(["http://www.w3.org/2000/svg", "http://www.w3.org/1998/Math/MathML", "http://www.w3.org/1999/xhtml"]);

function externalUrls(html: string): string[] {
  return [...new Set((html.match(/https?:\/\/[^\s"'<>)]+/g) ?? []).map((url) => url.replace(/[.,;]+$/, "")))].filter(
    (url) => !NAMESPACES.has(url),
  );
}

function inlineStyles(html: string): string[] {
  return [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1] as string);
}

function csp(html: string): string {
  const match = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/);
  if (match === null) throw new Error("the artifact must carry a CSP meta");
  return match[1] as string;
}

function manifestOf(html: string): { contractSnapshot: { id: string; version: string; digest: string }; components: { id: string; contractDigest: string }[] } {
  const match = html.match(/<script type="application\/json" id="focus-manifest">\s*([\s\S]*?)\s*<\/script>/);
  if (match === null) throw new Error("the artifact must carry a manifest");
  return JSON.parse(match[1] as string) as never;
}

describe("one self-contained file (P1-5, P1-7)", () => {
  it("is byte-identical across two builds", () => {
    expect(second.html).toBe(demo.html);
    expect(second.bytes).toBe(demo.bytes);
    expect(JSON.stringify(second.sizes)).toBe(JSON.stringify(demo.sizes));
  });

  it("opens from file:// with no registry, compiler or DS service", () => {
    expect(demo.html.startsWith("<!doctype html>")).toBe(true);
    // The only absolute URIs are the W3C namespaces a Preact element declares.
    expect(externalUrls(demo.html)).toEqual([]);
    expect(demo.html).not.toMatch(/file:\/\//);
    expect(demo.html).not.toMatch(/localhost|127\.0\.0\.1/);
    expect(demo.html).not.toMatch(/import\s*\(|fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|serviceWorker/);
    expect(demo.html).not.toMatch(/<link\b/);
    expect(demo.html).not.toMatch(/<script[^>]+src=/);
    expect(demo.html).not.toMatch(/<img[^>]+src="(?!data:)/);
    expect(demo.html).not.toMatch(/url\((?!['"]?data:)/);
  });

  it("leaks no build-machine path", () => {
    for (const root of [paths().repoRoot, paths().packageRoot]) {
      expect(demo.html).not.toContain(root);
    }
    expect(demo.html).not.toMatch(/\/home\/|node_modules/);
  });

  it("sanitize removes an injected build root", () => {
    const text = `x/${paths().packageRoot}/src/y`;
    expect(sanitize(text, [paths().packageRoot, paths().repoRoot])).not.toContain(paths().packageRoot);
  });

  it("declares the snapshot and the artifact digest in the head", () => {
    expect(demo.html).toContain(`<meta name="focus-snapshot" content="sentropic.focus.preact@1.0.0 ${demo.manifest.contractSnapshot.digest}">`);
    const artifact = demo.html.match(/<meta name="focus-artifact-digest" content="(sha256:[0-9a-f]{64})">/);
    expect(artifact).not.toBeNull();
    // The witness pin: components plus the snapshot digest, RFC 8785 canonical.
    const expected = digestOf({ components: [...demo.components], snapshot: demo.manifest.contractSnapshot.digest });
    expect(artifact![1]).toBe(expected);
    const independent = `sha256:${createHash("sha256")
      .update(JSON.stringify({ components: [...demo.components], snapshot: demo.manifest.contractSnapshot.digest }).replace(/^\{"components":/, '{"components":'))
      .digest("hex")}`;
    expect(independent).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});

describe("CSP hashes cover the exact inline bytes", () => {
  it("hashes every inline style and script, and nothing else", () => {
    const policy = csp(demo.html);
    const styleHashes = [...policy.matchAll(/'sha256-[^']+'/g)].map((match) => match[0]);
    expect(inlineStyles(demo.html)).toHaveLength(1);
    const expectedStyles = inlineStyles(demo.html).map((text) => `'${cspHash(text)}'`);
    expect(expectedStyles).toHaveLength(1);
    expect(styleHashes).toContain(expectedStyles[0]);

    const scriptDirective = policy.match(/script-src ([^;]*);/);
    expect(scriptDirective).not.toBeNull();
    const declared = [...(scriptDirective![1] as string).matchAll(/'(sha256-[^']+)'/g)].map((match) => match[1]);
    const actualScripts = inlineScripts(demo.html)
      .map((text) => cspHash(text))
      .sort();
    expect([...declared].sort()).toEqual(actualScripts);
  });

  it("locks the document down without a frame-ancestors directive", () => {
    const policy = csp(demo.html);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("img-src data:");
    expect(policy).toContain("base-uri 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(policy).not.toContain("frame-ancestors");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("https:");
  });

  it("cspHash agrees with node:crypto", () => {
    const text = "\nconsole.log('x')\n";
    expect(cspHash(text)).toBe(`sha256-${createHash("sha256").update(text, "utf8").digest("base64")}`);
  });
});

describe("the manifest references contracts by id and digest (P1-8)", () => {
  it("deduplicates the pairs and carries no schema", () => {
    const manifest = manifestOf(demo.html);
    expect(manifest.components.map((entry) => entry.id)).toEqual(["Card", "DataTable", "Tabs", "Tag", "Tile"]);
    for (const entry of manifest.components) {
      expect(Object.keys(entry).sort()).toEqual(["contractDigest", "id"]);
      expect(entry.contractDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
    expect(manifest).toEqual(demo.manifest);
    expect(manifest.contractSnapshot.digest).toBe(demo.manifest.contractSnapshot.digest);
    expect(manifestOf(demo.html)).toEqual(demo.manifest);
    // No schema outside the runtime code: the manifest is the only JSON carried.
    const jsonBlocks = [...demo.html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)];
    expect(jsonBlocks).toHaveLength(1);
    expect(jsonBlocks[0]![1]).not.toContain("propsSchema");
    expect(jsonBlocks[0]![1]).not.toContain("additionalProperties");
  });
});

describe("SSR is readable with JavaScript disabled", () => {
  const withoutScripts = () => demo.html.replace(/<script[\s\S]*?<\/script>/g, "");

  it("renders every visible string of the dossier", () => {
    const text = withoutScripts();
    for (const expected of [
      "Décider de la mise en service du kit Focus",
      "Décision demandée",
      "Trois options évaluées, une recommandation",
      "Risque modéré",
      "Prêt pour revue",
      "Couverture des contrats",
      "222 contrats DS évalués, 5 retenus pour F1",
      "Poids de l'export",
      "Temps d'ouverture",
      "Comparaison des options d'export",
      "HTML autonome",
      "Service de rendu",
      "PDF figé",
      "Site statique",
      "Conformité",
      "Performance",
      "Contrôles exécutés hors ligne",
      "Mesures reproductibles",
      "Commentaires hors ligne",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("renders a real table and real tab panels, not mount points", () => {
    const text = withoutScripts();
    expect(text).toContain("<table");
    expect((text.match(/<tbody>[\s\S]*?<\/tbody>/g) ?? []).length).toBe(1);
    expect((text.match(/<tr\b/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(text).toContain('role="tabpanel"');
    expect(text).not.toContain("<!--");
    expect(text).not.toMatch(/<div id="app"><\/div>/);
  });

  it("shows both tab panels without JavaScript, and lets the runtime enforce the tab", () => {
    // Deliberate trade-off (brief: "with JS disabled, all content visible"): the
    // static document preselects the first tab but hides no panel, so a reader
    // with no JavaScript loses nothing. Hydration mirrors the ARIA state onto
    // `hidden`, which is what the browser check verifies.
    const text = withoutScripts();
    const panels = [...text.matchAll(/<section[^>]*role="tabpanel"[^>]*>/g)].map((match) => match[0]);
    expect(panels).toHaveLength(2);
    expect(panels.filter((panel) => panel.includes("hidden"))).toHaveLength(0);
    expect(text).toContain('aria-selected="true"');
    expect(text).toContain('aria-selected="false"');
  });
});

describe("islands are minimal", () => {
  it("creates one island per outermost interactive component", () => {
    expect(demo.islands).toBe(2);
    const islands = [...demo.html.matchAll(/data-focus-island="([^"]*)"/g)].map((match) => match[1]);
    expect(islands).toEqual(["DataTable", "Tabs"]);
    expect(demo.islandComponents).toEqual(["Card", "DataTable", "Tabs"]);
  });

  it("bundles only the contract projection the runtime dispatches", () => {
    // The client validates an event against its contract and writes a declared
    // signal, so it needs the signals and events of the island closure — never
    // the props or slot schemas, which stay in the server half.
    const projection = JSON.parse(clientContracts(snapshot().handle, ["Tabs", "Card", "DataTable", "Unknown"])) as {
      id: string;
      signals: unknown[];
      events: unknown[];
    }[];
    expect(projection.map((contract) => contract.id)).toEqual(["Card", "DataTable", "Tabs"]);
    for (const contract of projection) expect(Object.keys(contract).sort()).toEqual(["checks", "events", "id", "signals"]);
    expect(projection[1]!.signals).toHaveLength(2);
    expect(projection[1]!.events.map((event) => (event as { name: string }).name)).toEqual(["filter", "sort"]);

    // What the bundle actually carries: the same projection, minified in place.
    const embedded = /contracts:new Map\(JSON\.parse\('(\[[^']*\])'\)/.exec(demo.html);
    expect(embedded).not.toBeNull();
    const shipped = JSON.parse(embedded![1] as string) as { id: string }[];
    expect(shipped.map((contract) => contract.id)).toEqual(["Card", "DataTable", "Tabs"]);
    for (const contract of shipped) expect(Object.keys(contract).sort()).toEqual(["checks", "events", "id", "signals"]);
    expect(demo.html).not.toContain("propsSchema");
  });

  it("bundles only the components the dossier uses", async () => {
    const card: ContractDossier = {
      title: "Une carte",
      contractSnapshot: dossier.contractSnapshot,
      sections: [
        {
          kind: "component",
          id: "card-only",
          component: "Card",
          contractDigest: dossier.sections[0]!.contractDigest!,
          props: { values: { title: "Carte seule" } },
          slots: { body: ["Un paragraphe."] },
        },
      ],
    };
    const result = await buildStandalone(card as unknown as JsonValue, { paths: paths(), assets: inventory() });
    expect(result.components).toEqual(["Card"]);
    expect(result.islands).toBe(0);
    expect(result.islandComponents).toEqual([]);
    // Preact and Signals dominate the floor; the adapters are what is dropped.
    expect(result.sizes.runtimeJs.raw).toBeLessThan(demo.sizes.runtimeJs.raw);
    expect(result.sizes.runtimeJs.raw).toBeLessThan(demo.sizes.runtimeJs.raw * 0.8);
    expect(result.html).not.toContain("st-tabs");
    expect(result.html).not.toContain("st-dataTable");
    // The Focus baseline is written per component too: a Card-only build must
    // drop the tab and table rules of the Focus layer, not only the DS ones.
    expect(result.html).not.toContain("focus-tabs");
    expect(result.html).not.toContain("focus-datatable");
    expect(result.html).toContain("Carte seule");
  }, 180_000);
});

describe("the stylesheet is the closure of the components in use", () => {
  const css = () => inlineStyles(demo.html).join("\n");

  it("keeps the rules that style a component part, not only the block root", () => {
    // `st-dataTable__*` and `focus-card__*` are BEM suffixes of the class root,
    // so they belong to the closure of their component.
    expect(css()).toContain(".st-dataTable__");
    expect(css()).toContain(".focus-card__header");
    expect(css()).toContain(".focus-tabs__panelTitle");
    expect(css()).toContain(".focus-tag");
    expect(css()).toContain(".st-tile");
  });

  it("puts the Focus class on the element the DS component renders", () => {
    // A DS component writes its own `className`, so an adapter must pass
    // `className` too: `class` would vanish and the Focus rule would never match.
    expect(demo.html).toMatch(/<section [^>]*class="[^"]*\bfocus-card\b[^"]*"/);
    expect(demo.html).toMatch(/<span [^>]*class="[^"]*\bfocus-tag\b[^"]*"/);
    // Tile is the exception: its anchor target and optional picture need a host
    // element of their own, so the adapter wraps the DS tile. The demo declares
    // no illustration, so no media is painted at all: r15 removed a placeholder
    // gradient that filled the width above the tiles — an unlabelled block.
    expect(demo.html).toMatch(/<div class="focus-tile"[^>]*><div class="st-tile/);
    expect(demo.html).not.toMatch(/<img class="focus-tile__image"/);
    expect(demo.html).not.toContain("focus-datatable__table");
  });

  it("is the theme block, the Focus layer and the DS rules, in that order", () => {
    const text = css();
    const theme = text.indexOf('[data-st-theme="sent-tech"] {');
    const focus = text.indexOf("/* Focus layer. */");
    const ds = text.indexOf("/* Design system rules for");
    expect(theme).toBeGreaterThan(-1);
    expect(theme).toBeLessThan(focus);
    expect(focus).toBeLessThan(ds);
    expect(text).not.toContain("@import");
    expect(text).not.toMatch(/url\((?!#)/);
  });

  it("carries both colour schemes as DS tokens, never as literal colours (r15)", () => {
    const text = css();
    // The light block, the automatic dark one (the reader's OS, overridable)
    // and the explicit one. r14 shipped the light block alone, so a dark
    // reader got a light page and the two screenshots were identical.
    expect(text).toContain('@media (prefers-color-scheme: dark) {\n[data-st-theme="sent-tech"]:not([data-theme="light"]) {');
    expect(text).toContain('[data-st-theme="sent-tech"][data-theme="dark"] {');
    const declaration = (selector: string, token: string): string | undefined => {
      const start = text.indexOf(`${selector} {`);
      if (start < 0) return undefined;
      const body = text.slice(start, text.indexOf("\n}", start));
      return new RegExp(`${token}: ([^;\\n]+)`).exec(body)?.[1];
    };
    const light = declaration('[data-st-theme="sent-tech"]', "--st-semantic-surface-subtle");
    const dark = declaration('[data-st-theme="sent-tech"][data-theme="dark"]', "--st-semantic-surface-subtle");
    expect(light).toBeDefined();
    expect(dark).toBeDefined();
    expect(dark).not.toBe(light);
  });
});

describe("sizes are reported, never capped (OD2)", () => {
  it("splits SSR HTML, runtime JS and CSS, raw and gzip", () => {
    const { sizes } = demo;
    for (const line of [sizes.ssrHtml, sizes.runtimeJs, sizes.css, sizes.total]) {
      expect(line.raw).toBeGreaterThan(0);
      expect(line.gzip).toBeGreaterThan(0);
      expect(line.gzip).toBeLessThanOrEqual(line.raw);
    }
    expect(sizes.total.raw).toBe(demo.bytes);
    expect(sizes.ssrHtml.raw + sizes.runtimeJs.raw + sizes.css.raw).toBeLessThanOrEqual(sizes.total.raw);
    const report = formatSizes(demo);
    expect(report).toContain("ssr-html");
    expect(report).toContain("runtime-js");
    expect(report).toContain("css");
    expect(report).toContain("raw");
    expect(report).toContain("gzip");
  });

  it("still builds a dossier well past any plausible cap", async () => {
    const template = dossier.sections[0]!;
    const big = clone(dossier);
    big.sections = Array.from({ length: 6 }, (_, index) => {
      const section = clone(template) as unknown as { id: string; slots: { body: unknown[] } };
      section.id = `card-bulk-${index}`;
      section.slots.body = Array.from({ length: 16 }, (_, line) => `${index}.${line} ${"mot ".repeat(600)}`);
      return section as unknown as (typeof big.sections)[number];
    });
    const result = await buildStandalone(big as unknown as JsonValue, { paths: paths(), assets: inventory() });
    expect(result.bytes).toBeGreaterThan(200_000);
    expect(result.sizes.total.raw).toBe(result.bytes);
  }, 240_000);
});

describe("comment drafts are in the artifact, not in a service (OD3)", () => {
  it("ships the panel, the explicit exports and an empty output slot", () => {
    expect(demo.html).toContain('class="focus-comments"');
    expect(demo.html).toContain("data-focus-comment-body");
    expect(demo.html).toContain('data-focus-comment-export="json"');
    expect(demo.html).toContain('data-focus-comment-export="yaml"');
    // The output slot is created by the runtime on an explicit export; the
    // static document never carries a draft.
    expect(demo.html).toContain("data-focus-comment-output");
    expect(demo.html).toContain("data-focus-comment-list");
    expect(demo.html).not.toMatch(/<pre[^>]*data-focus-comment-output[^>]*>\S/);
    expect(demo.html).toContain("Exporter en JSON");
    expect(demo.html).toContain("Exporter en YAML");
  });
});

describe("refused dossiers never reach the artifact", () => {
  it("throws with the gate code for an invalid prop", async () => {
    await expect(buildStandalone(fixture("negative-prop.json") as unknown as JsonValue, { paths: paths(), assets: inventory() })).rejects.toThrow(
      /COMPONENT_PROP_INVALID/,
    );
  });

  it("throws with the gate code for a bad digest", async () => {
    await expect(buildStandalone(fixture("negative-digest.json") as unknown as JsonValue, { paths: paths(), assets: inventory() })).rejects.toThrow(
      /COMPONENT_CONTRACT_MISMATCH/,
    );
  });
});
