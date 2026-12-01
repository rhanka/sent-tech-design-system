import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, getBuildDigests } from "../dist/compile.js";
import { DS_CUSTOM_ELEMENT_TAGS, lookupProfile } from "../dist/registry.js";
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

describe("allowlist admission (round 2)", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';
  const withBadge = `${head}import { Badge } from "@sentropic/design-system-preact";\n`;

  it("refuses aliased html tags and direct htm.bind tags", async () => {
    const cases = [
      ["html alias svg", `${head}export default function Island() { const html2 = html; return html2\`<div><svg><circle cx="5"/></svg></div>\`; }`, "import-not-allowed"],
      ["htm.bind direct svg", `${head}export default function Island() { return htm.bind(h)\`<div><svg></svg></div>\`; }`, "import-not-allowed"],
      ["html alias script", `${head}export default function Island() { const html2 = html; return html2\`<div><script>alert(1)<\/script></div>\`; }`, "import-not-allowed"],
      ["html alias dynamic tag", `${withBadge}export default function Island(props) { const html2 = html; return html2\`<div><\${props.tag}>x<//></div>\`; }`, "import-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses aliased factories and inspects factory props", async () => {
    const cases = [
      ["hh factory svg", `${head}export default function Island() { const hh = h; return hh("circle", { cx: 5 }); }`, "svg-hand-drawn-not-allowed"],
      ["ce factory svg", `${head}export default function Island() { const ce = document.createElement; return ce("circle"); }`, "svg-hand-drawn-not-allowed"],
      ["h sink prop", `${head}export default function Island() { return h("div", { dangerouslySetInnerHTML: { __html: "x" } }); }`, "svg-hand-drawn-not-allowed"],
      ["h spread props", `${head}export default function Island(props) { return h("div", { ...props }); }`, "eval-not-allowed"],
      ["h bare props", `${head}export default function Island(props) { return h("div", props); }`, "eval-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses eval/Function laundering through globals, sequence, call and Reflect", async () => {
    const cases = [
      ["destructured eval", `${head}export default function Island() { const {eval: e} = globalThis; return html\`<div>\${e("1")}</div>\`; }`, "eval-not-allowed"],
      ["destructured Function", `${head}export default function Island() { const {Function: F} = globalThis; return html\`<div>\${F("return 1")()}</div>\`; }`, "eval-not-allowed"],
      ["sequence eval", `${head}export default function Island() { const f = (0, eval); return html\`<div>\${f("1")}</div>\`; }`, "eval-not-allowed"],
      ["eval.call", `${head}export default function Island() { return html\`<div>\${eval.call(null, "1")}</div>\`; }`, "eval-not-allowed"],
      ["Reflect.get eval", `${head}export default function Island() { return html\`<div>\${Reflect.get(globalThis, "eval")("1")}</div>\`; }`, "eval-not-allowed"],
      ["constructor chain", `${head}export default function Island() { return html\`<div>\${({}).constructor.constructor("return 1")()}</div>\`; }`, "eval-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses Reflect.set and Object.assign sinks", async () => {
    const cases = [
      ["Reflect.set innerHTML", `${head}export default function Island(props) { const el = props.el; Reflect.set(el, "innerHTML", "x"); return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["Object.assign innerHTML", `${head}export default function Island(props) { const el = props.el; Object.assign(el, { innerHTML: "x" }); return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses authored inline styles in templates and factories", async () => {
    const cases = [
      ["template style attr", `${head}export default function Island() { return html\`<div style="color:red">hi</div>\`; }`, "style-not-allowed"],
      ["template style binding", `${head}export default function Island(props) { return html\`<div style=\${props.s}>hi</div>\`; }`, "style-not-allowed"],
      ["factory style prop", `${head}export default function Island() { return h("div", { style: "color:red" }); }`, "style-not-allowed"],
      ["member style", `${head}export default function Island(props) { const el = props.el; el.style = "color:red"; return html\`<div></div>\`; }`, "style-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses forbidden props in member, literal, computed and destructuring positions", async () => {
    const forbiddenEval = ["constructor", "__proto__", "prototype"];
    const forbiddenSink = ["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "dangerouslySetInnerHTML"];
    for (const prop of forbiddenEval) {
      const expected = "eval-not-allowed";
      for (const [name, source] of [
        [`member ${prop}`, `${head}export default function Island(props) { const x = props.el.${prop}; return html\`<div></div>\`; }`],
        [`computed ${prop}`, `${head}export default function Island(props) { const x = props.el["${prop}"]; return html\`<div></div>\`; }`],
        [`literal ${prop}`, `${head}export default function Island() { const o = { "${prop}": 1 }; return html\`<div></div>\`; }`],
        [`destructured ${prop}`, `${head}export default function Island(props) { const { "${prop}": v } = props.el; return html\`<div>\${v}</div>\`; }`],
      ]) {
        const outcome = await compile({ source, profileId: "preact-htm.v1" });
        assert.equal(outcome.status, "refused", name);
        assert.equal(outcome.code, expected, name);
      }
    }
    for (const prop of forbiddenSink) {
      const expected = "svg-hand-drawn-not-allowed";
      for (const [name, source] of [
        [`member ${prop}`, `${head}export default function Island(props) { const el = props.el; el.${prop} = "x"; return html\`<div></div>\`; }`],
        [`computed ${prop}`, `${head}export default function Island(props) { const el = props.el; el["${prop.slice(0, 5)}" + "${prop.slice(5)}"] = "x"; return html\`<div></div>\`; }`],
        [`literal ${prop}`, `${head}export default function Island() { return h("div", { "${prop}": "x" }); }`],
      ]) {
        const outcome = await compile({ source, profileId: "preact-htm.v1" });
        assert.equal(outcome.status, "refused", name);
        assert.equal(outcome.code, expected, name);
      }
    }
  });

  it("refuses free globals because they are not allowlisted", async () => {
    const freeGlobals = ["eval", "Function", "globalThis", "window", "self", "document", "Reflect", "Proxy", "Object", "setTimeout", "fetch"];
    for (const name of freeGlobals) {
      const source = `${head}export default function Island() { return html\`<div>\${${name}}</div>\`; }`;
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", `free ${name}`);
      assert.equal(outcome.code, "eval-not-allowed", `free ${name}`);
    }
    const importCall = `${head}export default function Island() { return html\`<div>\${import("x")}</div>\`; }`;
    const importOutcome = await compile({ source: importCall, profileId: "preact-htm.v1" });
    assert.equal(importOutcome.status, "refused");
    assert.equal(importOutcome.code, "import-not-allowed");
  });

  it("refuses htm/h/html rebinding, bind/call/apply, value passing and re-exports", async () => {
    const cases = [
      ["alias html", `${head}export default function Island() { const html2 = html; return html2\`<div></div>\`; }`, "import-not-allowed"],
      ["alias h", `${head}export default function Island() { const hh = h; return hh("div"); }`, "import-not-allowed"],
      ["h.bind", `${head}export default function Island() { const f = h.bind(null, "div"); return f(); }`, "import-not-allowed"],
      ["h.call", `${head}export default function Island() { return h.call(null, "div"); }`, "import-not-allowed"],
      ["html.call", `${head}export default function Island() { return html.call(null, ["<div></div>"]); }`, "import-not-allowed"],
      ["htm.apply", `${head}export default function Island() { return htm.apply(null, [h]); }`, "import-not-allowed"],
      ["pass h as value", `${head}export default function Island() { const run = (fn) => fn("div"); return run(h); }`, "import-not-allowed"],
      ["pass html as value", `${head}export default function Island() { const run = (fn) => fn; run(html); return html\`<div></div>\`; }`, "import-not-allowed"],
      ["re-export h", `import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\nexport { h };\nexport default function Island() { return html\`<div></div>\`; }`, "import-not-allowed"],
      ["rebind html", `${head}export default function Island() { html = 1; return html\`<div></div>\`; }`, "import-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("admits normal islands with allowlisted globals and DS bindings", async () => {
    const okAllowlisted = `${head}export default function Island() { const n = Math.max(1, 2); const s = String(n); const b = Boolean(s); const ok = Array.isArray([]); const text = JSON.stringify({ n }); const when = new Date(0); console.log(when); const num = Number("3"); return html\`<div><span>\${s}-\${b}-\${ok}-\${text}-\${num}</span></div>\`; }`;
    const admitted = await compile({ source: okAllowlisted, profileId: "preact-htm.v1" });
    assert.equal(admitted.status, "ok", "allowlisted globals admit");

    const okFactory = `${head}export default function Island() { return h("div", { id: "a" }); }`;
    const factoryOutcome = await compile({ source: okFactory, profileId: "preact-htm.v1" });
    assert.equal(factoryOutcome.status, "ok", "literal h(div) with safe props admits");

    const okButton = `${head}export default function Island() { return h("button", null); }`;
    assert.equal((await compile({ source: okButton, profileId: "preact-htm.v1" })).status, "ok", "h(button) admits");

    const okUndefined = `${head}export default function Island(props) { const v = props.v === undefined ? "none" : props.v; return html\`<div><span>\${v}</span></div>\`; }`;
    assert.equal((await compile({ source: okUndefined, profileId: "preact-htm.v1" })).status, "ok", "undefined comparison admits");
  });
});

describe("reviewer probes (round 3 fail closed)", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';
  const withBadge = `${head}import { Badge } from "@sentropic/design-system-preact";\n`;

  it("refuses shadowing of globals, html/h bindings and createElement at every declaration site", async () => {
    const cases = [
      ["arrow param Function", `${head}export default function Island() { const u = (Function) => Function; return html\`<div>\${u}</div>\`; }`],
      ["arrow param globalThis", `${head}export default function Island() { const u = (globalThis) => globalThis; return html\`<div>\${u}</div>\`; }`],
      ["arrow array param Function", `${head}export default function Island() { const u = ([Function]) => Function; return html\`<div>\${u}</div>\`; }`],
      ["arrow object param eval", `${head}export default function Island() { const u = ({eval: e}) => e; return html\`<div>\${u}</div>\`; }`],
      ["function param Function", `${head}export default function Island() { function u(Function) { return Function; } return html\`<div>\${u}</div>\`; }`],
      ["function declaration Function", `${head}export default function Island() { function Function() {} return html\`<div></div>\`; }`],
      ["var declarator Function", `${head}export default function Island() { const Function = 1; return html\`<div>\${Function}</div>\`; }`],
      ["destructured globalThis eval", `${head}export default function Island() { const {eval: e} = globalThis; return html\`<div>\${e("1")}</div>\`; }`],
      ["catch param Function", `${head}export default function Island() { try {} catch (Function) {} return html\`<div></div>\`; }`],
      ["catch destructured Function", `${head}export default function Island() { try {} catch ({message: Function}) {} return html\`<div></div>\`; }`],
      ["class declaration Function", `${head}export default function Island() { class Function {} return html\`<div></div>\`; }`],
      ["shadow html binding", `${head}export default function Island() { const html = 1; return htm.bind(h)\`<div></div>\`; }`],
      ["shadow h binding", `${head}export default function Island() { const h = 1; return html\`<div></div>\`; }`],
      ["shadow createElement", `${head}export default function Island() { const createElement = 1; return html\`<div></div>\`; }`],
      ["import shadows global", `import { signal as Function } from "@preact/signals";\n${head}export default function Island() { return html\`<div></div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
    }
  });

  it("refuses computed keys and computed member access without string/number literals", async () => {
    const cases = [
      ["factory computed innerHTML", `${head}export default function Island() { const k = "innerHTML"; return h("div", { [k]: "x" }); }`],
      ["factory computed dangerouslySetInnerHTML", `${head}export default function Island() { const k = "dangerouslySetInnerHTML"; return h("div", { [k]: "x" }); }`],
      ["factory computed style", `${head}export default function Island() { const k = "style"; return h("div", { [k]: "x" }); }`],
      ["factory computed constructor", `${head}export default function Island() { const k = "constructor"; return h("div", { [k]: "x" }); }`],
      ["object computed innerHTML", `${head}export default function Island() { const k = "innerHTML"; const o = { [k]: "x" }; return html\`<div>\${o}</div>\`; }`],
      ["destructured computed constructor chain", `${head}export default function Island() { const k = "constructor"; const {[k]: C} = {}; const {[k]: F} = C; return html\`<div>\${F}</div>\`; }`],
      ["member computed identifier", `${head}export default function Island(props) { const k = "innerHTML"; const x = props.el[k]; return html\`<div>\${x}</div>\`; }`],
      ["member computed concatenation", `${head}export default function Island(props) { const x = props.el["inner" + "HTML"]; return html\`<div>\${x}</div>\`; }`],
      ["class computed sink", `${head}export default function Island() { const k = "innerHTML"; class A { [k] = 1; } return html\`<div>\${A}</div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
    }
  });

  it("refuses htm interpolation in tag or attribute-name position", async () => {
    const cases = [
      ["bare spread", `${head}export default function Island(props) { return html\`<div \${props}>hi<//></div>\`; }`],
      ["bare spread without dots after DS tag", `${withBadge}export default function Island(props) { return html\`<div><\${Badge} \${props}>x<//></div>\`; }`],
      ["quoted attr name interpolation", `${head}export default function Island() { return html\`<div \${"innerHTML"}="x">hi<//></div>\`; }`],
      ["dynamic tag with space", `${head}export default function Island(props) { return html\`<div>< \${props.tag}>hi<//></div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
    }
    const okAttrValue = await compile({ source: `${withBadge}export default function Island(props) { return html\`<div><\${Badge} tone="info">\${props.label}<//></div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(okAttrValue.status, "ok", "quoted attr value and child content admit");
    const okUnquotedAttrValue = await compile({ source: `${head}export default function Island(props) { return html\`<div><span title=\${props.title}>\${props.label}</span></div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(okUnquotedAttrValue.status, "ok", "unquoted attr value admits");
  });

  it("refuses setAttribute, createElement and insertAdjacent* on any receiver", async () => {
    const cases = [
      ["setAttribute style", `${head}export default function Island(props) { props.el.setAttribute("style", "color:red"); return html\`<div></div>\`; }`],
      ["setAttribute id", `${head}export default function Island(props) { props.el.setAttribute("id", "x"); return html\`<div></div>\`; }`],
      ["createElement variable tag", `${head}export default function Island(props) { props.make.createElement(props.tag); return html\`<div></div>\`; }`],
      ["createElement literal div", `${head}export default function Island(props) { props.make.createElement("div"); return html\`<div></div>\`; }`],
      ["insertAdjacentText", `${head}export default function Island(props) { props.el.insertAdjacentText("beforeend", "x"); return html\`<div></div>\`; }`],
      ["insertAdjacentElement", `${head}export default function Island(props) { props.el.insertAdjacentElement("beforeend", props.child); return html\`<div></div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
    }
  });
});

describe("reviewer probes (round 4 lexical scope and fail closed)", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';
  const withBadge = `${head}import { Badge } from "@sentropic/design-system-preact";\n`;

  it("refuses dead declarations of unlisted globals used in another scope", async () => {
    const cases = [
      ["dead SharedWorker params then new chain", `${head}const dead = (SharedWorker, Blob, URL) => 0;\nexport default function Island() { const u = new SharedWorker(URL.createObjectURL(new Blob(["x"]))); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["dead Image param then new", `${head}const dead = (Image) => 0;\nexport default function Island() { const i = new Image(); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["dead crypto param then member", `${head}const dead = (crypto) => 0;\nexport default function Island() { return html\`<div>\${crypto.getRandomValues(new Uint8Array(1))}</div>\`; }`, "eval-not-allowed"],
      ["dead SharedWorker block then outer use", `${head}export default function Island() { { const SharedWorker = 1; } const u = new SharedWorker(); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["dead Blob catch then outer use", `${head}export default function Island() { try {} catch (e) { const Blob = 1; } const b = new Blob([]); return html\`<div></div>\`; }`, "eval-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
    const sameScope = await compile({ source: `${head}export default function Island() { const SharedWorker = 1; return html\`<div>\${SharedWorker}</div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(sameScope.status, "ok", "same-scope local use admits");
  });

  it("refuses extracted sink and factory methods read as values", async () => {
    const cases = [
      ["extract setAttribute", `${head}export default function Island(props) { const m = props.el.setAttribute; m("style", "color:red"); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["extract createElement", `${head}export default function Island(props) { const ce = props.make.createElement; ce("script"); return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["extract createElementNS", `${head}export default function Island(props) { const ce = props.make.createElementNS; ce("http://www.w3.org/2000/svg", "rect"); return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["extract insertAdjacentHTML", `${head}export default function Island(props) { const f = props.el.insertAdjacentHTML; f("beforeend", "x"); return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["read outerHTML", `${head}export default function Island(props) { const v = props.el.outerHTML; return html\`<div>\${v}</div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["read innerHTML", `${head}export default function Island(props) { const v = props.el.innerHTML; return html\`<div>\${v}</div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["computed read setAttribute", `${head}export default function Island(props) { const m = props.el["setAttribute"]; return html\`<div></div>\`; }`, "eval-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses member tags, non-allowlisted new, local re-exports and bare style", async () => {
    const cases = [
      ["member tag", `${withBadge}export default function Island() { return html\`<div><\${Badge.foo}>x<//></div>\`; }`, "import-not-allowed"],
      ["computed tag", `${withBadge}export default function Island() { return html\`<div><\${Badge["x"]}>x<//></div>\`; }`, "import-not-allowed"],
      ["new member ctor", `${head}export default function Island(props) { const o = new (props.ctor)(); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["new Image", `${head}export default function Island() { const i = new Image(); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["local re-export", `import { Badge } from "@sentropic/design-system-preact";\n${head}export { Badge };\nexport default function Island() { return html\`<div></div>\`; }`, "import-not-allowed"],
      ["bare style", `${head}export default function Island() { return html\`<div style>hi</div>\`; }`, "style-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
    const okDate = await compile({ source: `${head}export default function Island() { const when = new Date(0); return html\`<div></div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(okDate.status, "ok", "new Date admits");
    const okTag = await compile({ source: `${withBadge}export default function Island() { return html\`<div><\${Badge} tone="info">x<//></div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(okTag.status, "ok", "plain DS tag admits");
  });
});

describe("reviewer probes (round 5 switch scope, spec scopes and spaced tags)", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';

  it("gives SwitchStatement its own block scope for lexical case declarations", async () => {
    const cases = [
      ["switch let crypto", `${head}export default function Island() { switch (1) { case 1: let crypto = 1; break; default: break; } return html\`<div>\${crypto.getRandomValues}</div>\`; }`],
      ["switch let Blob", `${head}export default function Island() { switch (1) { case 1: let Blob = 1; break; default: break; } const b = new Blob([]); return html\`<div></div>\`; }`],
      ["switch let URL", `${head}export default function Island() { switch (1) { case 1: let URL = 1; break; default: break; } const u = new URL("https://example.com"); return html\`<div></div>\`; }`],
      ["switch let postMessage", `${head}export default function Island() { switch (1) { case 1: let postMessage = 1; break; default: break; } return html\`<div>\${postMessage}</div>\`; }`],
      ["switch let atob", `${head}export default function Island() { switch (1) { case 1: let atob = 1; break; default: break; } return html\`<div>\${atob("eA==")}</div>\`; }`],
      ["switch class Blob", `${head}export default function Island() { switch (1) { case 1: class Blob {} break; default: break; } const b = new Blob([]); return html\`<div></div>\`; }`],
      ["switch function Blob", `${head}export default function Island() { switch (1) { case 1: function Blob() {} break; default: break; } const b = new Blob([]); return html\`<div></div>\`; }`],
      ["module switch let crypto", `${head}switch (1) { case 1: let crypto = 1; break; default: break; }\nexport default function Island() { return html\`<div>\${crypto}</div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, "eval-not-allowed", name);
    }
    const sameSwitch = await compile({ source: `${head}export default function Island() { switch (1) { case 1: let crypto = 1; return html\`<div>\${crypto}</div>\`; default: break; } return html\`<div></div>\`; }`, profileId: "preact-htm.v1" });
    assert.equal(sameSwitch.status, "ok", "same-switch use admits");
  });

  it("keeps every other spec scope from admitting a global elsewhere", async () => {
    const cases = [
      ["for head let crypto", `${head}export default function Island() { for (let crypto = 0; crypto < 1; crypto += 1) {} return html\`<div>\${crypto}</div>\`; }`, "eval-not-allowed"],
      ["for-in head const Blob", `${head}export default function Island() { const o = { a: 1 }; for (const Blob in o) {} const b = new Blob([]); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["for-of head const URL", `${head}export default function Island() { for (const URL of [1]) {} const u = new URL("https://example.com"); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["labeled block const atob", `${head}export default function Island() { myLabel: { const atob = 1; } return html\`<div>\${atob("eA==")}</div>\`; }`, "eval-not-allowed"],
      ["class body method const crypto", `${head}export default function Island() { class Inner { run() { const crypto = 1; return crypto; } } return html\`<div>\${crypto}</div>\`; }`, "eval-not-allowed"],
      ["static block const Blob", `${head}export default function Island() { class Inner { static { const Blob = 1; } } const b = new Blob([]); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["named function expression URL", `${head}export default function Island() { const f = (function URL() { return 1; }); const u = new URL("https://example.com"); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["named class expression Blob", `${head}export default function Island() { const C = (class Blob {}); const b = new Blob([]); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["catch param SharedWorker", `${head}export default function Island() { try {} catch (SharedWorker) {} const u = new SharedWorker("x"); return html\`<div></div>\`; }`, "eval-not-allowed"],
      ["with statement", `${head}export default function Island(props) { with (props) { console.log("x"); } return html\`<div></div>\`; }`, "syntax-not-erasable"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });

  it("refuses spaced tag names as malformed", async () => {
    const cases = [
      ["spaced svg", `${head}export default function Island() { return html\`<div>< svg></svg></div>\`; }`],
      ["spaced script", `${head}export default function Island() { return html\`<div>< script>alert(1)<\\/script></div>\`; }`],
      ["spaced close", `${head}export default function Island() { return html\`<div></ div></div>\`; }`],
    ];
    for (const [name, source] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, "svg-hand-drawn-not-allowed", name);
    }
  });
});

describe("pack-declared DS custom elements", () => {
  const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';

  it("exposes exactly the four Elements registrations from the pinned pack manifest", async () => {
    assert.deepEqual([...DS_CUSTOM_ELEMENT_TAGS], [
      "st-bar-chart",
      "st-bpmn-canvas",
      "st-decision-dossier",
      "st-time-series-chart",
    ]);
    assert.deepEqual(lookupProfile("preact-htm.v1")?.customElements, [...DS_CUSTOM_ELEMENT_TAGS]);
    assert.deepEqual(buildPolicy().permittedCustomElements, [...DS_CUSTOM_ELEMENT_TAGS].sort());
  });

  it("admits each declared st-* tag as a static tag and through the h factory", async () => {
    for (const tag of DS_CUSTOM_ELEMENT_TAGS) {
      const template = await compile({
        source: `${head}export default function Island() { return html\`<div><${tag} id="panel"></${tag}></div>\`; }`,
        profileId: "preact-htm.v1",
      });
      assert.equal(template.status, "ok", `static <${tag}> admits`);
      const factory = await compile({
        source: `${head}export default function Island() { return h("${tag}", { id: "panel" }); }`,
        profileId: "preact-htm.v1",
      });
      assert.equal(factory.status, "ok", `h("${tag}") admits`);
    }
  });

  it("refuses every other custom element as a non-permitted intrinsic", async () => {
    for (const tag of ["st-foo", "st-chart", "my-widget", "x-app"]) {
      const template = await compile({
        source: `${head}export default function Island() { return html\`<div><${tag} id="panel"></${tag}></div>\`; }`,
        profileId: "preact-htm.v1",
      });
      assert.equal(template.status, "refused", `static <${tag}> refuses`);
      assert.equal(template.code, "svg-hand-drawn-not-allowed", `static <${tag}> family`);
      const factory = await compile({
        source: `${head}export default function Island() { return h("${tag}", { id: "panel" }); }`,
        profileId: "preact-htm.v1",
      });
      assert.equal(factory.status, "refused", `h("${tag}") refuses`);
      assert.equal(factory.code, "svg-hand-drawn-not-allowed", `h("${tag}") family`);
    }
  });

  it("refuses dynamic tags resolving to custom elements", async () => {
    const dynamic = await compile({
      source: `${head}export default function Island(props) { return html\`<div><\${"st-bar-chart"}></\${"st-bar-chart"}></div>\`; }`,
      profileId: "preact-htm.v1",
    });
    assert.equal(dynamic.status, "refused");
    assert.equal(dynamic.code, "import-not-allowed");
  });

  it("applies the intrinsic attribute and prop rules to declared custom elements", async () => {
    const cases = [
      ["template style", `${head}export default function Island() { return html\`<div><st-bar-chart style="color:red"></st-bar-chart></div>\`; }`, "style-not-allowed"],
      ["template sink", `${head}export default function Island() { return html\`<div><st-bar-chart innerHTML="x"></st-bar-chart></div>\`; }`, "svg-hand-drawn-not-allowed"],
      ["template spread", `${head}export default function Island(props) { return html\`<div><st-bar-chart \${props}></st-bar-chart></div>\`; }`, "eval-not-allowed"],
      ["template attr-name interpolation", `${head}export default function Island() { return html\`<div><st-bar-chart \${"id"}="x"></st-bar-chart></div>\`; }`, "eval-not-allowed"],
      ["factory style prop", `${head}export default function Island() { return h("st-bar-chart", { style: "color:red" }); }`, "style-not-allowed"],
      ["factory sink prop", `${head}export default function Island() { return h("st-bar-chart", { innerHTML: "x" }); }`, "svg-hand-drawn-not-allowed"],
      ["factory spread props", `${head}export default function Island(props) { return h("st-bar-chart", { ...props }); }`, "eval-not-allowed"],
    ];
    for (const [name, source, code] of cases) {
      const outcome = await compile({ source, profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
    }
  });
});
