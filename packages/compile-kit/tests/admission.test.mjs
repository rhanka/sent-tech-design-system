import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, getBuildDigests } from "../dist/compile.js";
import { lookupProfile } from "../dist/registry.js";
import { allowListDigestOf, buildPolicy } from "../dist/policy.js";

const fixture = (name) => readFileSync(new URL(`../fixtures/preact-htm.v1/${name}`, import.meta.url), "utf8");

describe("registry derivation", () => {
  it("derives format, target and filename from preact-htm.v1", () => {
    const entry = lookupProfile("preact-htm.v1");
    assert.equal(entry?.format, "htm");
    assert.equal(entry?.target, "client");
    assert.equal(entry?.filename, "Island.mjs");
    assert.equal(entry?.shipped, true);
  });

  it("registers later profiles as unavailable", async () => {
    for (const id of ["svelte-runes.v1", "vue-vapor.v1", "preact-jsx.v1"]) {
      const entry = lookupProfile(id);
      assert.ok(entry, id);
      assert.equal(entry.shipped, false);
      const outcome = await compile({ source: "export default 1\n", profileId: id });
      assert.equal(outcome.status, "refused");
      assert.equal(outcome.code, "profile-unavailable");
    }
  });

  it("reports unknown profiles", async () => {
    const outcome = await compile({ source: "export default 1\n", profileId: "ember.v1" });
    assert.equal(outcome.status, "refused");
    assert.equal(outcome.code, "profile-unknown");
  });
});

describe("admission corpus", () => {
  it("admits the S/M/L component bindings", async () => {
    for (const name of ["ok-badge.mjs", "ok-kpicard.mjs", "ok-datatable.mjs"]) {
      const outcome = await compile({ source: fixture(name), profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "ok", name);
      assert.ok(outcome.status === "ok" && outcome.imports.length > 0);
      assert.ok(outcome.status === "ok" && outcome.code.length > 0);
      assert.ok(outcome.status === "ok" && outcome.css === undefined);
    }
  });

  it("refuses each family with its code", async () => {
    const cases = [
      ["refused-raw-html.mjs", "svg-hand-drawn-not-allowed"],
      ["refused-svg.mjs", "svg-hand-drawn-not-allowed"],
      ["refused-jsx.mjs", "syntax-not-erasable"],
      ["refused-import.mjs", "import-not-allowed"],
      ["refused-style.mjs", "style-not-allowed"],
      ["refused-eval.mjs", "eval-not-allowed"],
      ["refused-dynamic-tag.mjs", "import-not-allowed"],
      ["refused-spread.mjs", "eval-not-allowed"],
    ];
    for (const [name, code] of cases) {
      const outcome = await compile({ source: fixture(name), profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
      assert.ok(outcome.status === "refused" && outcome.diagnostics.length > 0);
    }
  });

  it("enforces versioned limits on both boundaries", async () => {
    const policy = buildPolicy();
    assert.ok(policy.limits.maxSourceBytes > 0);
    const okSource = `export default ${"1".padStart(policy.limits.maxSourceBytes - "export default \n".length, "1")}\n`;
    assert.ok(new TextEncoder().encode(okSource).length <= policy.limits.maxSourceBytes);
    const okOutcome = await compile({ source: okSource, profileId: "preact-htm.v1" });
    assert.equal(okOutcome.status, "ok", "at-limit source bytes admit");
    const over = `export default 1\n${"//".padEnd(policy.limits.maxSourceBytes, "x")}\n`;
    assert.ok(new TextEncoder().encode(over).length > policy.limits.maxSourceBytes);
    const overOutcome = await compile({ source: over, profileId: "preact-htm.v1" });
    assert.equal(overOutcome.status, "refused");
    assert.equal(overOutcome.code, "limit-exceeded");
  });

  it("enforces the import, template and diagnostics boundaries", async () => {
    const policy = buildPolicy();
    const manifest = [
      ["preact", "h"],
      ["htm", "default"],
      ["@preact/signals", "signal"],
      ["@sentropic/design-system-preact", "Badge"],
      ["@sentropic/design-system-preact", "Button"],
      ["@sentropic/design-system-preact", "DataTable"],
      ["@sentropic/design-system-preact", "KpiCard"],
      ["@sentropic/dataviz-preact", "ScoreCard"],
      ["@sentropic/dataviz-preact", "createDashboardStore"],
    ];
    const importLines = [];
    for (let n = 0; n < policy.limits.maxImports; n += 1) {
      const [specifier, name] = manifest[n % manifest.length];
      const local = name === "default" ? `htm${n}` : `${name}${n}`;
      importLines.push(name === "default" ? `import ${local} from "${specifier}";` : `import { ${name} as ${local} } from "${specifier}";`);
    }
    const atLimitImports = `${importLines.join("\n")}\nexport default 1\n`;
    assert.equal((await compile({ source: atLimitImports, profileId: "preact-htm.v1" })).status, "ok", "at-limit imports admit");
    const overImports = `${atLimitImports}import { h as hExtra } from "preact";\n`;
    const overImportsOutcome = await compile({ source: overImports, profileId: "preact-htm.v1" });
    assert.equal(overImportsOutcome.status, "refused");
    assert.equal(overImportsOutcome.code, "limit-exceeded");

    const templateLines = [];
    for (let n = 0; n < policy.limits.maxHtmlTemplates - 1; n += 1) templateLines.push(`const t${n} = html\`<div></div>\`;`);
    const atLimitTemplates = `import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n${templateLines.join("\n")}\nexport default function Island() { return html\`<div></div>\`; }\n`;
    assert.equal((await compile({ source: atLimitTemplates, profileId: "preact-htm.v1" })).status, "ok", "at-limit templates admit");
    const overTemplates = `${atLimitTemplates}const tExtra = html\`<div></div>\`;\n`;
    const overTemplatesOutcome = await compile({ source: overTemplates, profileId: "preact-htm.v1" });
    assert.equal(overTemplatesOutcome.status, "refused");
    assert.equal(overTemplatesOutcome.code, "limit-exceeded");

    const manyEvals = `export default 1\n${"eval(\"1\");\n".repeat(policy.limits.maxDiagnostics + 1)}`;
    const capped = await compile({ source: manyEvals, profileId: "preact-htm.v1" });
    assert.equal(capped.status, "refused");
    assert.equal(capped.code, "eval-not-allowed");
    assert.ok(capped.status === "refused" && capped.diagnostics.length <= policy.limits.maxDiagnostics);
    assert.equal(capped.status === "refused" && capped.diagnostics.length, policy.limits.maxDiagnostics);
  });

  it("emits sorted unique imports and matching digests", async () => {
    const source = fixture("ok-datatable.mjs");
    const first = await compile({ source, profileId: "preact-htm.v1" });
    assert.equal(first.status, "ok");
    assert.deepEqual(first.imports, [...first.imports].sort());
    assert.equal(new Set(first.imports).size, first.imports.length);
    const second = await compile({ source, profileId: "preact-htm.v1" });
    assert.equal(second.status, "ok");
    assert.equal(first.inputKey, second.inputKey);
    assert.equal(first.outputDigest, second.outputDigest);
    const digests = await getBuildDigests();
    assert.match(digests.allowListDigest, /^[0-9a-f]{64}$/);
    assert.match(digests.runtimePackDigest, /^[0-9a-f]{64}$/);
    assert.match(digests.typeBundleDigest, /^[0-9a-f]{64}$/);
    assert.equal(await allowListDigestOf(), await allowListDigestOf(buildPolicy()));
  });
});

describe("reviewer probes", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';
  const withBadge = `${head}import { Badge } from "@sentropic/design-system-preact";\n`;

  it("refuses hand-built SVG primitives", async () => {
    const cases = [
      ["h svg factory", `${head}export default function Island() { return h("circle", { cx: 5 }); }`],
      ["h svg string", `${head}export default function Island() { return h("svg"); }`],
      ["createElement svg", `${head}export default function Island() { const el = document.createElement("rect"); return html\`<div></div>\`; }`],
      ["createElementNS svg", `${head}export default function Island() { const el = document.createElementNS("http://www.w3.org/2000/svg", "rect"); return html\`<div></div>\`; }`],
      ["computed createElement", `${head}export default function Island() { const el = document["create" + "Element"]("circle"); return html\`<div></div>\`; }`],
      ["dynamic h tag", `${head}export default function Island(props) { return h(props.tag); }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, "svg-hand-drawn-not-allowed", name);
    }
    const okDiv = await compile({ source: `${head}export default function Island() { return h("div"); }`, profileId: "preact-htm.v1" });
    assert.equal(okDiv.status, "ok", "literal h(div) admits");
  });

  it("inspects every dynamic tag in every template", async () => {
    const second = await compile({
      source: `${withBadge}export default function Island(props) { return html\`<div><\${Badge} tone="info">x<//><\${props.tag}>y<//></div>\`; }`,
      profileId: "preact-htm.v1",
    });
    assert.equal(second.status, "refused");
    assert.equal(second.code, "import-not-allowed");
    const third = await compile({
      source: `${withBadge}import { Button } from "@sentropic/design-system-preact";\nexport default function Island(props) { return html\`<div><\${Badge}>a<//><\${Button}>b<//><\${props.tag}>c<//></div>\`; }`,
      profileId: "preact-htm.v1",
    });
    assert.equal(third.status, "refused");
    assert.equal(third.code, "import-not-allowed");
    const nested = await compile({
      source: `${withBadge}export default function Island(props) { return html\`<div>\${props.ok ? html\`<span><\${props.tag}>x<//></span>\` : ""}</div>\`; }`,
      profileId: "preact-htm.v1",
    });
    assert.equal(nested.status, "refused");
    assert.equal(nested.code, "import-not-allowed");
  });

  it("refuses indirect eval and Function", async () => {
    const cases = [
      ["eval alias", `${head}export default function Island() { const e = eval; return html\`<div>\${e("1")}</div>\`; }`],
      ["Function alias", `${head}export default function Island() { const F = Function; return html\`<div>\${F("return 1")()}</div>\`; }`],
      ["member eval", `${head}export default function Island() { return html\`<div>\${globalThis.eval("1")}</div>\`; }`],
      ["member Function", `${head}export default function Island() { return html\`<div>\${globalThis.Function("return 1")()}</div>\`; }`],
      ["computed member eval", `${head}export default function Island() { return html\`<div>\${globalThis["ev" + "al"]("1")}</div>\`; }`],
      ["new Function", `${head}export default function Island() { const F = new Function("return 1"); return html\`<div>\${F()}</div>\`; }`],
      ["chained alias", `${head}export default function Island() { const e = eval; const f = e; return html\`<div>\${f("1")}</div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, "eval-not-allowed", name);
    }
  });

  it("refuses computed sinks and non-permitted intrinsics in templates", async () => {
    const cases = [
      ["computed innerHTML", `${head}export default function Island() { const el = document.createElement("div"); el["inner" + "HTML"] = "x"; return html\`<div></div>\`; }`],
      ["unresolvable sink", `${head}export default function Island(props) { const el = document.createElement("div"); el[props.key] = "x"; return html\`<div></div>\`; }`],
      ["sink call", `${head}export default function Island() { const el = document.createElement("div"); el.insertAdjacentHTML("beforeend", "x"); return html\`<div></div>\`; }`],
      ["script tag", `${head}export default function Island() { return html\`<div><script>alert(1)<\/script></div>\`; }`],
      ["iframe tag", `${head}export default function Island() { return html\`<div><iframe src="https://example.com"></iframe></div>\`; }`],
      ["object tag", `${head}export default function Island() { return html\`<div><object data="x"></object></div>\`; }`],
      ["embed tag", `${head}export default function Island() { return html\`<div><embed src="x"></div>\`; }`],
      ["style tag", `${head}export default function Island() { return html\`<div><style>.a{color:red}</style></div>\`; }`],
    ];
    const expected = {
      "computed innerHTML": "svg-hand-drawn-not-allowed",
      "unresolvable sink": "svg-hand-drawn-not-allowed",
      "sink call": "svg-hand-drawn-not-allowed",
      "script tag": "svg-hand-drawn-not-allowed",
      "iframe tag": "svg-hand-drawn-not-allowed",
      "object tag": "svg-hand-drawn-not-allowed",
      "embed tag": "svg-hand-drawn-not-allowed",
      "style tag": "style-not-allowed",
    };
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, expected[name], name);
    }
  });
});
