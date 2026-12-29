import { test } from "node:test";
import assert from "node:assert";
import { copyFileSync, existsSync, readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { audit, defaultRules, touchTarget24Rule } from "../dist/index.js";
import { runCommand } from "../dist/cli.js";

function parseCommandReport(output, label) {
  const stdout = (output.stdout || "").trim();
  const stderr = (output.stderr || "").trim();

  const candidates = [stdout, stderr].filter(Boolean);
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
  }

  throw new Error(`Could not extract JSON report for ${label}. stdoutLen=${stdout.length}, stderrLen=${stderr.length}.`);
}

async function runCliCommand(args, options = {}) {
  const originalCwd = process.cwd();
  const targetCwd = options.cwd;
  if (targetCwd) process.chdir(targetCwd);
  try {
    return await runCommand(args);
  } finally {
    if (targetCwd) process.chdir(originalCwd);
  }
}

test("audit inline html successfully", async () => {
  const report = await audit({
    kind: "html",
    value: "<div>Hello World</div>"
  });
  assert.ok(report);
  assert.ok(report.target);
  assert.ok(Array.isArray(report.findings));
});

test("cli supports the WP8 design audit contract", async () => {
  const result = await runCliCommand(["audit", "<button style='width: 24px; height: 24px'>x</button>"]);

  assert.strictEqual(result.status, 1);
  const report = parseCommandReport(result, "design audit");
  assert.strictEqual(report.target.kind, "html");
  assert.ok(Array.isArray(report.findings));
  assert.ok(report.findings.some((finding) => finding.ruleId === "touch-target-44"));
  assert.match(result.stderr, /sentech-design:/);
});

test("package exposes the short design binary", () => {
  const packageJsonPath = resolve(import.meta.dirname || "./test-fixtures", "../package.json");
  const manifest = JSON.parse(readFileSync(packageJsonPath, "utf-8"));
  assert.strictEqual(manifest.bin.design, "./dist/cli.js");
});

test("design init --extract generates DESIGN.md from real css tokens", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-extract-"));
  try {
    writeFileSync(
      join(dir, "theme.css"),
      ":root{--st-foundation-color-blue-500:#1d4ed8;--st-semantic-text-primary:var(--st-foundation-color-blue-500);}",
    );
    const result = await runCliCommand(["init", "--extract"], { cwd: dir });
    assert.strictEqual(result.status, 0);
    const designPath = join(dir, "DESIGN.md");
    assert.ok(existsSync(designPath), "DESIGN.md should be created");
    const content = readFileSync(designPath, "utf-8");
    assert.match(content, /--st-foundation-color-blue-500/);
    assert.match(content, /--st-semantic-text-primary/);
    assert.match(content, /Tokens de design/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("design check --human scores real signals and flags accessibility issues", async () => {
  const clean = await runCliCommand([
    "check",
    "<main><h1>Titre</h1><p>Contenu suffisant pour la page.</p><button>OK</button></main>",
    "--human",
  ]);
  assert.strictEqual(clean.status, 0);
  const cleanReport = parseCommandReport(clean, "design check --human clean");
  assert.strictEqual(cleanReport.heuristics.accessibilityFriction, "none");
  assert.strictEqual(cleanReport.score, 100);

  const dirty = await runCliCommand([
    "check",
    '<div><input type="text"><img src="x.png"></div>',
    "--human",
  ]);
  assert.strictEqual(dirty.status, 1);
  const dirtyReport = parseCommandReport(dirty, "design check --human dirty");
  assert.ok(dirtyReport.metrics.unlabeledInputs >= 1);
  assert.ok(dirtyReport.metrics.imagesWithoutAlt >= 1);
  assert.notStrictEqual(dirtyReport.heuristics.accessibilityFriction, "none");
  assert.ok(dirtyReport.score < 100);
});

test("cli supports design check technical and heuristics aliases", async () => {
  const technical = await runCliCommand([
    "check",
    "--technical",
    "<button style='width: 24px; height: 24px'>x</button>"
  ]);

  assert.strictEqual(technical.status, 1);
  const technicalReport = parseCommandReport(technical, "design check --technical");
  assert.ok(technicalReport.findings.some((finding) => finding.ruleId === "touch-target-44"));

  const heuristics = await runCliCommand([
    "check",
    "--heuristics",
    "<main><h1>Dashboard</h1></main>",
  ]);

  assert.strictEqual(heuristics.status, 0);
  const heuristicsReport = parseCommandReport(heuristics, "design check --heuristics");
  assert.strictEqual(heuristicsReport.score, 100);
  assert.strictEqual(heuristicsReport.heuristics.accessibilityFriction, "none");
});

test("design check --fail-under gates by deterministic quality score", async () => {
  const dirtyHtml = "<style>.hero{color:#fff;background:#000}</style><h1>Titre <span class='badge'>Stable</span></h1>";
  const pass = await runCliCommand(["check", dirtyHtml, "--tech", "--fail-under", "80"]);
  assert.strictEqual(pass.status, 0);
  const passReport = parseCommandReport(pass, "design check --tech --fail-under pass");
  assert.ok(passReport.score >= 80);
  assert.ok(passReport.findings.length > 0);
  assert.match(pass.stderr, /score/);

  const fail = await runCliCommand(["check", dirtyHtml, "--tech", "--fail-under", "99"]);
  assert.strictEqual(fail.status, 1);
  const failReport = parseCommandReport(fail, "design check --tech --fail-under fail");
  assert.ok(failReport.score < 99);
});

test("design check --fail-under aggregates directory HTML targets", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-design-gate-"));
  try {
    writeFileSync(join(dir, "index.html"), "<main><h1>OK</h1><p>Texte court.</p></main>");
    writeFileSync(join(dir, "component.html"), "<style>.hero{color:#fff;background:#000}</style><h1>Titre</h1>");
    const result = await runCliCommand(["check", dir, "--fail-under", "90"]);
    assert.strictEqual(result.status, 0);
    const report = parseCommandReport(result, "design check --fail-under directory");
    assert.strictEqual(report.target.kind, "directory");
    assert.strictEqual(report.pages, 2);
    assert.ok(report.score >= 90);
    assert.ok(report.findings.some((finding) => finding.ruleId === "no-pure-black-white"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("design build scaffolds a real Svelte 5 component file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-build-"));
  try {
    const result = await runCliCommand(["build", "FancyCard", "--out", dir]);
    assert.strictEqual(result.status, 0);
    const file = join(dir, "FancyCard.svelte");
    assert.ok(existsSync(file), "FancyCard.svelte should be created");
    const content = readFileSync(file, "utf-8");
    assert.match(content, /\$props\(\)/);
    assert.match(content, /st-fancy-card/);
    assert.match(content, /--st-semantic-text-primary/);

    const second = await runCliCommand(["build", "FancyCard", "--out", dir]);
    assert.strictEqual(second.status, 1, "must refuse overwrite without --force");

    const propose = await runCliCommand(["build", "Foo", "--propose"]);
    assert.strictEqual(propose.status, 2, "--propose must be honest (no false success)");

    const global = await runCliCommand(["build", "Foo", "--global"]);
    assert.strictEqual(global.status, 2, "--global must be honest (no false success)");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("design build --promote rewrites raw colors and font stacks to published --st-* tokens", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-promote-"));
  const file = join(dir, "Widget.svelte");
  writeFileSync(
    file,
    "<style>" +
      ".panel{color:#0043ce;background:#f8fafc;border-color:#e2e8f0}" +
      ".copy{color:#0f172a;font-family:Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif}" +
      ".code{font-family:'SFMono-Regular', Consolas, 'Liberation Mono', monospace}" +
      ".kept{color:var(--st-semantic-text-primary)}" +
    "</style>",
    "utf-8"
  );
  try {
    const result = await runCliCommand(["build", file, "--promote"]);
    // A real artifact is produced: exit 0 (no longer the exit-2 stub).
    assert.strictEqual(result.status, 0, "--promote must succeed when it promotes raw values");
    const promoted = readFileSync(file, "utf-8");
    // Raw hex colors become semantic tokens.
    assert.match(promoted, /\.panel\{color:var\(--st-semantic-action-primary\)/);
    assert.match(promoted, /background:var\(--st-semantic-surface-subtle\)/);
    assert.match(promoted, /border-color:var\(--st-semantic-border-subtle\)/);
    assert.match(promoted, /\.copy\{color:var\(--st-semantic-text-primary\)/);
    // Raw font stacks become font tokens.
    assert.match(promoted, /font-family:var\(--st-font-sans\)/);
    assert.match(promoted, /\.code\{font-family:var\(--st-font-mono\)\}/);
    // Already-tokenized declarations are untouched.
    assert.match(promoted, /\.kept\{color:var\(--st-semantic-text-primary\)\}/);
    // No raw values linger.
    assert.doesNotMatch(promoted, /#0043ce/i);
    assert.doesNotMatch(promoted, /SFMono-Regular/);
    // Report mentions the promotions on stderr.
    assert.match(result.stderr, /promu|promot/i);

    // Idempotent: a second run promotes nothing but still succeeds (exit 0).
    const before = readFileSync(file, "utf-8");
    const second = await runCliCommand(["build", file, "--promote"]);
    assert.strictEqual(second.status, 0, "--promote must stay exit 0 when already tokenized");
    assert.strictEqual(readFileSync(file, "utf-8"), before, "idempotent: no further changes");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("design build --promote refuses a non-file target with exit 2", async () => {
  const inline = await runCliCommand(["build", "<div>color:#0043ce</div>", "--promote"]);
  assert.strictEqual(inline.status, 2, "--promote needs a local file target");
  assert.match(inline.stderr, /fichier/i);
});

test("design polish --motion / --essence are deterministic and honest", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-polish-"));
  const file = join(dir, "anim.html");
  writeFileSync(file, "<style>.x{transition: all 0.2s ease;}</style>");
  try {
    const motion = await runCliCommand(["polish", file, "--motion"]);
    assert.strictEqual(motion.status, 0);
    assert.match(readFileSync(file, "utf-8"), /prefers-reduced-motion/);

    const nested = await runCliCommand([
      "polish",
      '<div class="card"><div class="card">x</div></div>',
      "--essence",
    ]);
    assert.strictEqual(nested.status, 1);

    const creative = await runCliCommand(["polish", "<div>x</div>", "--spark"]);
    assert.strictEqual(creative.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cli rejects unsupported persona simulations explicitly", async () => {
  const result = await runCliCommand([
    "check",
    "--personas",
    "<main><h1>Dashboard</h1></main>",
  ]);

  assert.strictEqual(result.status, 2);
  assert.match(result.stderr, /--personas/);
});

test("design align --spacing rounds off-grid spacing to the 4px grid", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-spacing-"));
  const targetPath = join(tempDir, "sample.html");
  writeFileSync(targetPath, "<style>.box{padding:5px 10px;margin:7px;border:1px solid red;gap:6px}</style>");
  try {
    const result = await runCliCommand(["align", targetPath, "--spacing"]);
    assert.strictEqual(result.status, 0);
    const out = readFileSync(targetPath, "utf-8");
    assert.match(out, /padding:4px 12px/);
    assert.match(out, /margin:8px/);
    assert.match(out, /gap:8px/);
    assert.match(out, /border:1px solid red/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align tones rewrites common bare hex colors to published theme tokens", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-skills-"));
  const targetPath = join(tempDir, "sample.html");
  writeFileSync(
    targetPath,
    "<style>.panel{color:#0043ce;background:#f8fafc;border-color:#e2e8f0}.copy{color:#0f172a}.muted{color:#64748b}</style>",
    "utf-8"
  );

  try {
    const result = await runCliCommand(["align", targetPath, "--tones"]);

    assert.strictEqual(result.status, 0);
    const aligned = readFileSync(targetPath, "utf-8");
    assert.match(aligned, /var\(--st-semantic-action-primary\)/);
    assert.match(aligned, /var\(--st-semantic-surface-subtle\)/);
    assert.match(aligned, /var\(--st-semantic-border-subtle\)/);
    assert.match(aligned, /var\(--st-semantic-text-primary\)/);
    assert.match(aligned, /var\(--st-semantic-text-muted\)/);
    assert.doesNotMatch(aligned, /var\(--docs-/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align typo rewrites raw font stacks to published font tokens", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-typo-"));
  const targetPath = join(tempDir, "sample.html");
  writeFileSync(
    targetPath,
    "<style>" +
      ".title{font-family:Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif}" +
      ".body{font-family:Inter, system-ui, sans-serif}" +
      ".code{font-family:'SFMono-Regular', Consolas, 'Liberation Mono', monospace}" +
      ".kept{font-family:var(--st-font-sans)}" +
    "</style>",
    "utf-8"
  );

  try {
    const result = await runCliCommand(["align", targetPath, "--typo"]);

    assert.strictEqual(result.status, 0);
    const aligned = readFileSync(targetPath, "utf-8");
    // Raw sans/display/mono stacks become the published tokens.
    assert.match(aligned, /\.title\{font-family:var\(--st-font-sans\)\}/);
    assert.match(aligned, /\.body\{font-family:var\(--st-font-display\)\}/);
    assert.match(aligned, /\.code\{font-family:var\(--st-font-mono\)\}/);
    // Already-tokenized declarations are left untouched (idempotent).
    assert.match(aligned, /\.kept\{font-family:var\(--st-font-sans\)\}/);
    // No raw font names linger.
    assert.doesNotMatch(aligned, /Inter,/);
    assert.doesNotMatch(aligned, /SFMono-Regular/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align typo is idempotent when fonts are already tokenized", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-typo-idem-"));
  const targetPath = join(tempDir, "sample.html");
  const original = "<style>.a{font-family:var(--st-font-sans)}.b{font-family:var(--st-typography-heading-fontFamily)}</style>";
  writeFileSync(targetPath, original, "utf-8");

  try {
    const result = await runCliCommand(["align", targetPath, "--typo"]);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(readFileSync(targetPath, "utf-8"), original);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align a11y injects a tokenized :focus-visible ring when outline is removed", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-a11y-focus-"));
  const targetPath = join(tempDir, "sample.html");
  writeFileSync(
    targetPath,
    "<style>.btn{outline:none}a{outline:0}</style><button class=\"btn\">OK</button>",
    "utf-8"
  );

  try {
    const result = await runCliCommand(["align", targetPath, "--a11y"]);
    assert.strictEqual(result.status, 0);
    const aligned = readFileSync(targetPath, "utf-8");
    // A tokenized :focus-visible rule is injected referencing the focus token.
    assert.match(aligned, /:focus-visible/);
    assert.match(aligned, /var\(--st-semantic-focus-ring/);
    // The auto-fixed file no longer trips the focus-visible-ring rule.
    assert.ok(!(await ruleIds(aligned)).includes("focus-visible-ring"));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align a11y focus ring is idempotent when a tokenized :focus-visible already exists", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-a11y-focus-idem-"));
  const targetPath = join(tempDir, "sample.html");
  const original =
    "<style>.btn{outline:none}.btn:focus-visible{outline:2px solid var(--st-semantic-focus-ring)}</style>";
  writeFileSync(targetPath, original, "utf-8");

  try {
    const result = await runCliCommand(["align", targetPath, "--a11y"]);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(readFileSync(targetPath, "utf-8"), original);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align a11y focus ring leaves files without outline removal untouched", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-a11y-focus-noop-"));
  const targetPath = join(tempDir, "sample.html");
  const original = "<style>.btn{color:var(--st-semantic-text-primary)}</style>";
  writeFileSync(targetPath, original, "utf-8");

  try {
    const result = await runCliCommand(["align", targetPath, "--a11y"]);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(readFileSync(targetPath, "utf-8"), original);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align responsive injects a missing viewport meta into a page with a head", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-responsive-"));
  const targetPath = join(tempDir, "page.html");
  writeFileSync(
    targetPath,
    "<html><head><title>Page</title></head><body><main>OK</main></body></html>",
    "utf-8"
  );

  try {
    const result = await runCliCommand(["align", targetPath, "--responsive"]);
    assert.strictEqual(result.status, 0);
    const aligned = readFileSync(targetPath, "utf-8");
    // A standard responsive viewport meta is injected inside the head.
    assert.match(
      aligned,
      /<meta name="viewport" content="width=device-width, initial-scale=1">/
    );
    // It lands inside the head (before </head>), not after </body>.
    assert.ok(aligned.indexOf('name="viewport"') < aligned.indexOf("</head>"));
    // Exactly one viewport meta exists.
    assert.strictEqual((aligned.match(/name=["']viewport["']/gi) || []).length, 1);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align responsive is idempotent when a viewport meta already exists", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-responsive-idem-"));
  const targetPath = join(tempDir, "page.html");
  // Existing meta with odd casing/spacing — must be detected and left intact.
  const original =
    "<html><head><META  NAME = 'viewport' content='width=device-width'></head><body>x</body></html>";
  writeFileSync(targetPath, original, "utf-8");

  try {
    const result = await runCliCommand(["align", targetPath, "--responsive"]);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(readFileSync(targetPath, "utf-8"), original);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli align responsive leaves files without a head untouched", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "sent-tech-responsive-noop-"));
  const targetPath = join(tempDir, "fragment.html");
  // No <head>: a CSS/markup fragment is not a page → stays informative, no write.
  const original = "<style>.x{color:red}</style><div>fragment</div>";
  writeFileSync(targetPath, original, "utf-8");

  try {
    const result = await runCliCommand(["align", targetPath, "--responsive"]);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(readFileSync(targetPath, "utf-8"), original);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("cli init command in non-interactive mode creates PRODUCT.md", async () => {
  
  // Trouver la racine du projet
  let projectRoot = process.cwd();
  while (projectRoot !== resolve(projectRoot, "..")) {
    if (existsSync(resolve(projectRoot, "package.json")) && (existsSync(resolve(projectRoot, "packages")) || existsSync(resolve(projectRoot, "apps")))) {
      break;
    }
    projectRoot = resolve(projectRoot, "..");
  }
  const tempProductPath = resolve(projectRoot, "PRODUCT.md");
  
  // Sauvegarder PRODUCT.md existant
  let backup = null;
  if (existsSync(tempProductPath)) {
    backup = readFileSync(tempProductPath, "utf-8");
  }

  try {
    // Lancer la CLI avec init et --non-interactive
    const result = await runCliCommand(["init", "--non-interactive"]);
    assert.strictEqual(result.status, 0);
    
    // Vérifier que PRODUCT.md existe et contient le registre par défaut
    assert.ok(existsSync(tempProductPath));
    const content = readFileSync(tempProductPath, "utf-8");
    assert.ok(content.includes("## Register"));
    assert.ok(content.includes("product"));
  } finally {
    // Restaurer le backup
    if (backup !== null) {
      writeFileSync(tempProductPath, backup, "utf-8");
    } else if (existsSync(tempProductPath)) {
      rmSync(tempProductPath);
    }
  }
});

// --- Couverture directe des règles WP8 (références historiques + ajout dark-mode)
// Chaque règle : un cas qui la déclenche (positif) + un cas propre (négatif).
// On asserte uniquement le ruleId ciblé, d'autres findings peuvent coexister.

async function ruleIds(html) {
  const report = await audit({ kind: "html", value: html });
  return report.findings.map((f) => f.ruleId);
}
const LONG = "Lorem ipsum dolor sit amet ".repeat(15); // > 300 chars

test("rule single-font: une seule famille typographique → finding", async () => {
  assert.ok((await ruleIds("<style>body{font-family:Inter}</style><p>x</p>")).includes("single-font"));
});
test("rule single-font: deux familles distinctes → pas de finding", async () => {
  assert.ok(!(await ruleIds("<style>h1{font-family:Inter}p{font-family:Georgia}</style>")).includes("single-font"));
});
test("rule single-font: @font-face seul → pas de finding", async () => {
  assert.ok(!(await ruleIds("<style>@font-face{font-family:Marianne;src:url('/fonts/marianne.woff2')}</style><p>x</p>")).includes("single-font"));
});
test("rule single-font: stylesheet lié local → finding", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-single-font-css-"));
  try {
    const appDir = join(dir, "_app");
    const pageDir = join(dir, "components");
    mkdirSync(appDir, { recursive: true });
    mkdirSync(pageDir, { recursive: true });
    writeFileSync(join(appDir, "docs.css"), "body{font-family:Inter, sans-serif}");
    const pagePath = join(pageDir, "button.html");
    writeFileSync(pagePath, '<link rel="stylesheet" href="/_app/docs.css"><p>x</p>');

    const report = await audit({ kind: "file", value: pagePath });
    assert.ok(report.findings.some((finding) => finding.ruleId === "single-font"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rule no-bare-hex: hex inline → finding", async () => {
  assert.ok((await ruleIds('<div style="color:#ff0000">x</div>')).includes("no-bare-hex"));
});
test("rule no-bare-hex: hex direct dans un bloc style → finding", async () => {
  assert.ok((await ruleIds("<style>.x{background:#ffffff}</style><div class=\"x\">x</div>")).includes("no-bare-hex"));
});
test("rule no-bare-hex: déclaration de token CSS → pas de finding", async () => {
  assert.ok(!(await ruleIds("<style>:root{--st-semantic-text-primary:#0f172a;--docs-accent:#0043ce}</style>")).includes("no-bare-hex"));
});
test("rule no-bare-hex: fallback var tokenisé → pas de finding", async () => {
  assert.ok(!(await ruleIds('<div style="color:var(--st-semantic-text-primary, #0f172a)">x</div>')).includes("no-bare-hex"));
});
test("rule no-bare-hex: token sémantique → pas de finding", async () => {
  assert.ok(!(await ruleIds('<div style="color:var(--st-semantic-text-primary)">x</div>')).includes("no-bare-hex"));
});

test("rule no-em-dash: em dash dans la copy → finding", async () => {
  assert.ok((await ruleIds("<p>Avant — après</p>")).includes("no-em-dash"));
});
test("rule no-em-dash: texte imbriqué → un seul finding sur le propriétaire direct", async () => {
  const report = await audit({
    kind: "html",
    value: "<main><section><p>Avant — après <strong>OK</strong></p></section></main>"
  });
  const findings = report.findings.filter((finding) => finding.ruleId === "no-em-dash");

  assert.equal(findings.length, 1);
  assert.match(findings[0].location, /^p\[text=Avant/);
});
test("rule no-em-dash: script et style ignorés", async () => {
  const report = await audit({
    kind: "html",
    value: "<main><style>.x{content:'—'}</style><script>const x = '—';</script><p>Avant, apres</p></main>"
  });

  assert.equal(report.findings.filter((finding) => finding.ruleId === "no-em-dash").length, 0);
});
test("rule no-em-dash: copy sans tiret cadratin → pas de finding", async () => {
  assert.ok(!(await ruleIds("<p>Avant, apres</p>")).includes("no-em-dash"));
});

test("rule side-tab-on-rounded: bordure gauche + radius → finding", async () => {
  assert.ok((await ruleIds('<div style="border-left:4px solid red;border-radius:8px">x</div>')).includes("side-tab-on-rounded"));
});
test("rule side-tab-on-rounded: rail carré (radius 0) → pas de finding", async () => {
  assert.ok(!(await ruleIds('<div style="border-left:4px solid red;border-radius:0">x</div>')).includes("side-tab-on-rounded"));
});

test("rule line-length-cap: paragraphe long sans max-width → finding", async () => {
  assert.ok((await ruleIds(`<p>${LONG}</p>`)).includes("line-length-cap"));
});
test("rule line-length-cap: paragraphe long avec max-width → pas de finding", async () => {
  assert.ok(!(await ruleIds(`<p style="max-width:65ch">${LONG}</p>`)).includes("line-length-cap"));
});
test("rule line-length-cap: max-width depuis style inline → pas de finding", async () => {
  const html = `<style>.docs-section p{max-width:46rem}</style><section class="docs-section"><p>${LONG}</p></section>`;
  assert.ok(!(await ruleIds(html)).includes("line-length-cap"));
});
test("rule line-length-cap: max-width depuis stylesheet lié → pas de finding", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-linked-css-"));
  try {
    const appDir = join(dir, "_app");
    const pageDir = join(dir, "components");
    mkdirSync(appDir, { recursive: true });
    mkdirSync(pageDir, { recursive: true });
    writeFileSync(join(appDir, "docs.css"), ".docs-section p{max-width:46rem}");
    const pagePath = join(pageDir, "menu-popover.html");
    writeFileSync(
      pagePath,
      `<link rel="stylesheet" href="/_app/docs.css"><section class="docs-section"><p>${LONG}</p></section>`,
    );

    const report = await audit({ kind: "file", value: pagePath });
    assert.ok(!report.findings.some((finding) => finding.ruleId === "line-length-cap"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rule heading-hierarchy: niveau sauté (H1→H3) → finding", async () => {
  assert.ok((await ruleIds("<h1>A</h1><h3>B</h3>")).includes("heading-hierarchy"));
});
test("rule heading-hierarchy: hiérarchie consécutive (H1→H2) → pas de finding", async () => {
  assert.ok(!(await ruleIds("<h1>A</h1><h2>B</h2>")).includes("heading-hierarchy"));
});

test("rule underline-hardcoded-border: champ avec border-bottom en dur → finding", async () => {
  assert.ok((await ruleIds('<input style="border-bottom:2px solid #161616">')).includes("underline-hardcoded-border"));
});
test("rule underline-hardcoded-border: champ avec box-shadow inset → pas de finding", async () => {
  assert.ok(!(await ruleIds('<input style="box-shadow:inset 0 -2px #161616">')).includes("underline-hardcoded-border"));
});

test("ruleset WP8/WP23: 34 règles actives avec traçabilité WP7/WP23", () => {
  assert.strictEqual(defaultRules.length, 34);
  for (const rule of defaultRules) {
    assert.ok(rule.principle, `${rule.id} should expose a design principle`);
    assert.ok(rule.wp7Finding, `${rule.id} should expose its WP7 finding source`);
  }
});

test("rule navsystem-one-primary-action: deux actions primaires dans une surface -> finding", async () => {
  const html =
    "<section data-st-surface='detail-panel'>" +
    "<button data-variant='primary'>Sauver</button>" +
    "<button class='st-button--primary'>Publier</button>" +
    "</section>";
  assert.ok((await ruleIds(html)).includes("navsystem-one-primary-action"));
});

test("rule navsystem-one-primary-action: une action primaire par surface -> pas de finding", async () => {
  const html =
    "<section data-st-surface='detail-panel'><button data-variant='primary'>Sauver</button></section>" +
    "<aside data-st-surface='utility-panel'><button class='st-button--primary'>Lancer</button></aside>";
  assert.ok(!(await ruleIds(html)).includes("navsystem-one-primary-action"));
});

test("rule navsystem-no-interactive-in-option: controle imbrique dans option -> finding", async () => {
  const html = "<div role='listbox'><div role='option'>Lot 42 <button>Ouvrir</button></div></div>";
  assert.ok((await ruleIds(html)).includes("navsystem-no-interactive-in-option"));
});

test("rule navsystem-no-interactive-in-option: option focusable sans controle imbrique -> pas de finding", async () => {
  const html = "<div role='listbox'><div role='option' tabindex='0'>Lot 42</div></div>";
  assert.ok(!(await ruleIds(html)).includes("navsystem-no-interactive-in-option"));
});

test("rule navsystem-color-state-only: marqueur couleur sans libelle d'etat -> finding", async () => {
  const html = "<nav><span class='status-dot success' style='background:var(--st-semantic-feedback-success)'></span></nav>";
  assert.ok((await ruleIds(html)).includes("navsystem-color-state-only"));
});

test("rule navsystem-color-state-only: marqueur couleur avec libelle -> pas de finding", async () => {
  const html = "<nav><span class='status-dot success' aria-label='Actif' style='background:var(--st-semantic-feedback-success)'></span></nav>";
  assert.ok(!(await ruleIds(html)).includes("navsystem-color-state-only"));
});

test("rule navsystem-depth-hierarchy: rail imbrique au-dela du niveau 1 -> finding", async () => {
  const html = "<nav class='st-rail'><ul><li>A<ul><li>B</li></ul></li></ul></nav>";
  assert.ok((await ruleIds(html)).includes("navsystem-depth-hierarchy"));
});

test("rule navsystem-depth-hierarchy: drawer a profondeur 2 -> pas de finding", async () => {
  const html = "<aside class='st-drawer'><ul><li>A<ul><li>B</li></ul></li></ul></aside>";
  assert.ok(!(await ruleIds(html)).includes("navsystem-depth-hierarchy"));
});

test("rule navsystem-search-fill-affordance: recherche panel non remplissante -> finding", async () => {
  const html = "<aside class='st-panel'><input type='search' aria-label='Filtrer'></aside>";
  assert.ok((await ruleIds(html)).includes("navsystem-search-fill-affordance"));
});

test("rule navsystem-search-fill-affordance: recherche drawer full width -> pas de finding", async () => {
  const html = "<aside class='st-drawer'><input type='search' aria-label='Filtrer' style='width:100%'></aside>";
  assert.ok(!(await ruleIds(html)).includes("navsystem-search-fill-affordance"));
});

test("rule missing-dark-mode: absence de media query dark-mode → finding", async () => {
  const findings = await ruleIds("<style>body{background:#ffffff;color:#0f172a}</style><p>Demo</p>");
  assert.ok(findings.includes("missing-dark-mode"));
});
test("rule missing-dark-mode: media query prefers-color-scheme dark présente → pas de finding", async () => {
  const html = `<style>@media (prefers-color-scheme: dark){body{background:#161616;color:#f4f4f4}}</style><style>body{background:#ffffff;color:#0f172a}</style>`;
  assert.ok(!(await ruleIds(html)).includes("missing-dark-mode"));
});

test("rule cramped-padding: surface avec padding trop faible → finding", async () => {
  assert.ok((await ruleIds('<section class="docs-panel" style="padding:4px"><p>Dense</p></section>')).includes("cramped-padding"));
});
test("rule cramped-padding: padding tokenisé → pas de finding", async () => {
  assert.ok(!(await ruleIds('<section class="docs-panel" style="padding:var(--st-foundation-spacing-4)"><p>OK</p></section>')).includes("cramped-padding"));
});

test("rule motion-subtle: transition sans reduced-motion → finding", async () => {
  assert.ok((await ruleIds("<style>.btn{transition:all 250ms ease}</style><button class='btn'>OK</button>")).includes("motion-subtle"));
});
test("rule motion-subtle: transition tokenisée et reduced-motion aware → pas de finding", async () => {
  const html = "<style>.btn{transition:opacity var(--st-motion-duration-fast) ease}@media (prefers-reduced-motion: reduce){.btn{transition:none}}</style><button class='btn'>OK</button>";
  assert.ok(!(await ruleIds(html)).includes("motion-subtle"));
});

test("rule padding-scale-token: spacing hors grille 4px → finding", async () => {
  assert.ok((await ruleIds("<style>.box{padding:5px;margin:7px;gap:6px}</style><div class='box'>x</div>")).includes("padding-scale-token"));
});
test("rule padding-scale-token: spacing tokenisé ou sur grille → pas de finding", async () => {
  assert.ok(!(await ruleIds("<style>.box{padding:var(--st-foundation-spacing-4);margin:8px;gap:12px}</style><div class='box'>x</div>")).includes("padding-scale-token"));
});

test("rule rail-vs-radius-consistency: rail arrondi → finding", async () => {
  assert.ok((await ruleIds('<aside class="docs-rail" style="border-radius:12px"><a href="#">Item</a></aside>')).includes("rail-vs-radius-consistency"));
});
test("rule rail-vs-radius-consistency: rail carré → pas de finding", async () => {
  assert.ok(!(await ruleIds('<aside class="docs-rail" style="border-radius:0"><a href="#">Item</a></aside>')).includes("rail-vs-radius-consistency"));
});

test("rule grid-variance: grille de cartes uniforme et répétitive → finding", async () => {
  const cards = Array.from({ length: 6 }, (_, i) => `<article class="card">Card ${i}</article>`).join("");
  const html = `<style>.cards{display:grid;grid-template-columns:repeat(3,1fr)}</style><div class="cards">${cards}</div>`;
  assert.ok((await ruleIds(html)).includes("grid-variance"));
});
test("rule grid-variance: grille tokenisée → pas de finding", async () => {
  const cards = Array.from({ length: 6 }, (_, i) => `<article class="card">Card ${i}</article>`).join("");
  const html = `<style>.cards{display:grid;grid-template-columns:var(--st-layout-card-grid)}</style><div class="cards">${cards}</div>`;
  assert.ok(!(await ruleIds(html)).includes("grid-variance"));
});

test("rule contrast-token-pair: paire foreground/background hex à faible contraste → finding", async () => {
  assert.ok((await ruleIds('<div style="color:#777777;background:#888888">Low contrast</div>')).includes("contrast-token-pair"));
});
test("rule contrast-token-pair: paire tokenisée → pas de finding", async () => {
  const html = '<div style="color:var(--st-semantic-text-primary);background:var(--st-semantic-surface-default)">OK</div>';
  assert.ok(!(await ruleIds(html)).includes("contrast-token-pair"));
});

test("rule typography-scale-token: taille typographique hors échelle → finding", async () => {
  assert.ok((await ruleIds("<style>.copy{font-size:15px;line-height:17px}</style><p class='copy'>x</p>")).includes("typography-scale-token"));
});
test("rule typography-scale-token: taille tokenisée ou palier autorisé → pas de finding", async () => {
  const html = "<style>.copy{font-size:var(--st-typography-body-size);line-height:24px}</style><p class='copy'>x</p>";
  assert.ok(!(await ruleIds(html)).includes("typography-scale-token"));
});

test("rule no-pure-black-white: noir/blanc purs → finding", async () => {
  const html = "<style>.hero{color:#ffffff;background:#000}</style><section class='hero'>x</section>";
  assert.ok((await ruleIds(html)).includes("no-pure-black-white"));
});
test("rule no-pure-black-white: couleurs tokenisées → pas de finding", async () => {
  const html = "<style>.hero{color:var(--st-semantic-text-inverse);background:var(--st-semantic-surface-inverse)}</style><section class='hero'>x</section>";
  assert.ok(!(await ruleIds(html)).includes("no-pure-black-white"));
});

test("rule raw-color-value: fonction couleur brute → finding", async () => {
  const html = "<style>.badge{background:rgb(22 163 74);color:hsl(0 0% 100%)}</style><span class='badge'>OK</span>";
  assert.ok((await ruleIds(html)).includes("raw-color-value"));
});
test("rule raw-color-value: fonction couleur via token → pas de finding", async () => {
  const html = "<style>.badge{background:var(--st-semantic-feedback-success);color:var(--st-semantic-text-inverse)}</style><span class='badge'>OK</span>";
  assert.ok(!(await ruleIds(html)).includes("raw-color-value"));
});

test("rule font-family-token: famille typographique brute → finding", async () => {
  const html = "<style>.copy{font-family:Inter, system-ui, sans-serif}</style><p class='copy'>x</p>";
  assert.ok((await ruleIds(html)).includes("font-family-token"));
});
test("rule font-family-token: famille typographique tokenisée → pas de finding", async () => {
  const html = "<style>.copy{font-family:var(--st-foundation-font-sans)}</style><p class='copy'>x</p>";
  assert.ok(!(await ruleIds(html)).includes("font-family-token"));
});
test("rule font-family-token: @font-face source → pas de finding", async () => {
  const html = "<style>@font-face{font-family:Marianne;src:url('/fonts/marianne.woff2')}body{font-family:var(--st-foundation-font-sans)}</style><p>x</p>";
  assert.ok(!(await ruleIds(html)).includes("font-family-token"));
});

test("rule display-body-font-pair: même famille display/body → finding", async () => {
  const html = "<style>h1{font-family:Inter}.copy{font-family:Inter}</style><h1>Titre</h1><p class='copy'>Texte</p>";
  assert.ok((await ruleIds(html)).includes("display-body-font-pair"));
});
test("rule display-body-font-pair: tokens display/body distincts → pas de finding", async () => {
  const html = "<style>h1{font-family:var(--st-foundation-font-display)}.copy{font-family:var(--st-foundation-font-sans)}</style><h1>Titre</h1><p class='copy'>Texte</p>";
  assert.ok(!(await ruleIds(html)).includes("display-body-font-pair"));
});

test("rule line-length-max-width: max-width trop large → finding", async () => {
  const html = `<style>.copy{max-width:48rem}</style><p class='copy'>${LONG}</p>`;
  assert.ok((await ruleIds(html)).includes("line-length-max-width"));
});
test("rule line-length-max-width: max-width lisible → pas de finding", async () => {
  const html = `<style>.copy{max-width:65ch}</style><p class='copy'>${LONG}</p>`;
  assert.ok(!(await ruleIds(html)).includes("line-length-max-width"));
});

test("rule h1-inline-badge: badge dans H1 → finding", async () => {
  const html = "<h1>Button <span class='badge'>Stable</span></h1>";
  assert.ok((await ruleIds(html)).includes("h1-inline-badge"));
});
test("rule h1-inline-badge: badge hors H1 → pas de finding", async () => {
  const html = "<header><p><span class='badge'>Stable</span></p><h1>Button</h1></header>";
  assert.ok(!(await ruleIds(html)).includes("h1-inline-badge"));
});

test("rule status-indicator-label: indicateur sans libellé → finding", async () => {
  const html = "<nav><span class='status-dot' style='width:8px;height:8px;border-radius:999px'></span></nav>";
  assert.ok((await ruleIds(html)).includes("status-indicator-label"));
});
test("rule status-indicator-label: indicateur nommé → pas de finding", async () => {
  const html = "<nav><span class='status-dot' aria-label='Documenté' style='width:8px;height:8px;border-radius:999px'></span></nav>";
  assert.ok(!(await ruleIds(html)).includes("status-indicator-label"));
});
test("rule status-indicator-label: libellé court visible → pas de finding", async () => {
  const html = "<span class='st-toggle__state'>On</span>";
  assert.ok(!(await ruleIds(html)).includes("status-indicator-label"));
});
test("rule status-indicator-label: enfant décoratif d'un indicateur nommé → pas de finding", async () => {
  const html = "<span class='st-progressIndicator__indicator' aria-label='Complete: Intake'><span class='st-progressIndicator__dot'></span></span>";
  assert.ok(!(await ruleIds(html)).includes("status-indicator-label"));
});

test("rule redundant-url-label: URL visible redondante → finding", async () => {
  const html = "<footer><a href='https://github.com/rhanka/sent-tech-design-system'>github.com/rhanka/sent-tech-design-system</a></footer>";
  assert.ok((await ruleIds(html)).includes("redundant-url-label"));
});
test("rule redundant-url-label: libellé utile → pas de finding", async () => {
  const html = "<footer><a href='https://github.com/rhanka/sent-tech-design-system'>Repository</a></footer>";
  assert.ok(!(await ruleIds(html)).includes("redundant-url-label"));
});

test("rule auto-fit-card-grid: grille auto-fit de cartes → finding", async () => {
  const cards = Array.from({ length: 5 }, (_, i) => `<article class="card">Card ${i}</article>`).join("");
  const html = `<style>.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}</style><div class="cards">${cards}</div>`;
  assert.ok((await ruleIds(html)).includes("auto-fit-card-grid"));
});
test("rule auto-fit-card-grid: grille via token → pas de finding", async () => {
  const cards = Array.from({ length: 5 }, (_, i) => `<article class="card">Card ${i}</article>`).join("");
  const html = `<style>.cards{display:grid;grid-template-columns:var(--st-layout-card-grid)}</style><div class="cards">${cards}</div>`;
  assert.ok(!(await ruleIds(html)).includes("auto-fit-card-grid"));
});

test("rule focus-visible-ring: outline supprimé sans focus-visible → finding", async () => {
  const html = "<style>button{outline:none}</style><button>OK</button>";
  assert.ok((await ruleIds(html)).includes("focus-visible-ring"));
});
test("rule focus-visible-ring: focus-visible tokenisé → pas de finding", async () => {
  const html = "<style>button{outline:none}button:focus-visible{outline:2px solid var(--st-semantic-focus-ring)}</style><button>OK</button>";
  assert.ok(!(await ruleIds(html)).includes("focus-visible-ring"));
});

test("rule viewport-zoom: user-scalable=no → finding", async () => {
  const html = '<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no"><main>OK</main>';
  assert.ok((await ruleIds(html)).includes("viewport-zoom"));
});
test("rule viewport-zoom: maximum-scale sous 2 → finding", async () => {
  const html = '<meta name="viewport" content="width=device-width, maximum-scale=1.5"><main>OK</main>';
  assert.ok((await ruleIds(html)).includes("viewport-zoom"));
});
test("rule viewport-zoom: initial-scale et viewport-fit seuls → pas de finding", async () => {
  const html = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><main>OK</main>';
  assert.ok(!(await ruleIds(html)).includes("viewport-zoom"));
});
test("rule viewport-zoom: maximum-scale à 2 → pas de finding", async () => {
  const html = '<meta name="viewport" content="width=device-width, maximum-scale=2"><main>OK</main>';
  assert.ok(!(await ruleIds(html)).includes("viewport-zoom"));
});

// ── csp-no-style-attr ────────────────────────────────────────────────────────
// Sous `style-src-attr 'none'`, tout attribut style du balisage est bloqué ;
// une écriture CSSOM (`el.style.setProperty`) ne l'est pas. La règle lit le
// balisage rendu tel qu'il est servi (JSDOM, scripts non exécutés).

async function cspFindings(html) {
  const report = await audit({ kind: "html", value: html });
  return report.findings.filter((finding) => finding.ruleId === "csp-no-style-attr");
}

// Rendus serveur réels de composants du design system, figés dans
// test-fixtures/ssr/ (provenance en tête de chaque fichier) : la suite ne
// dépend ni du paquet svelte ni des sources des composants.
function readSsrFixture(fileName) {
  return readFileSync(resolve(import.meta.dirname, "ssr", fileName), "utf8");
}

test("rule csp-no-style-attr: attribut style littéral rendu (SSR) → finding avec élément, chemin, valeur, directive et remplacement", async () => {
  const findings = await cspFindings('<main><div class="card" style="--st-card-accent: red">x</div></main>');
  assert.strictEqual(findings.length, 1);
  const [finding] = findings;
  assert.strictEqual(finding.severity, "high");
  assert.match(finding.location, /div\.card$/);
  assert.match(finding.message, /<div>/);
  assert.match(finding.message, /--st-card-accent: red/);
  assert.match(finding.message, /style-src-attr 'none'/);
  assert.match(finding.suggestion, /classe/);
  assert.match(finding.suggestion, /setProperty/);
});

test("rule csp-no-style-attr: un finding par élément porteur, rien sans attribut style", async () => {
  const findings = await cspFindings('<div style="color:var(--st-semantic-text-primary)"><span style="margin:0">a</span><span>b</span></div>');
  assert.strictEqual(findings.length, 2);
});

test("rule csp-no-style-attr: thématisation par classe et bloc <style> → pas de finding", async () => {
  const html = "<style>.card--accent{--st-card-accent:var(--st-semantic-action-primary)}</style><div class='card card--accent'>x</div>";
  assert.strictEqual((await cspFindings(html)).length, 0);
});

test("rule csp-no-style-attr: style posé par le CSSOM après montage → pas de finding (absent du balisage servi)", async () => {
  const html = "<div id='t' class='card'>x</div><script>document.getElementById('t').style.setProperty('--st-card-accent', 'red');</script>";
  assert.strictEqual((await cspFindings(html)).length, 0);
});

test("rule csp-no-style-attr: limite documentée, un DOM vivant sérialisé après écriture CSSOM porte l'attribut → signalé", async () => {
  // Le CSSOM et l'attribut style sont reflétés l'un dans l'autre : une fois le
  // DOM sérialisé, rien ne distingue plus une écriture CSSOM (autorisée) d'un
  // attribut littéral (bloqué). La règle doit donc auditer le balisage servi,
  // pas un `outerHTML` pris après hydratation.
  const { JSDOM } = await import("jsdom");
  const live = new JSDOM("<div id='t' class='card'>x</div>");
  live.window.document.getElementById("t").style.setProperty("--st-card-accent", "red");
  const serialized = live.window.document.documentElement.outerHTML;
  live.window.close();
  assert.strictEqual((await cspFindings(serialized)).length, 1);
});

test("rule csp-no-style-attr: attribut style dans un SVG → finding ; attribut de présentation SVG → pas de finding", async () => {
  const flagged = await cspFindings('<svg viewBox="0 0 10 10"><rect class="bar" width="10" height="10" style="fill: var(--st-chart-1)"/></svg>');
  assert.strictEqual(flagged.length, 1);
  assert.match(flagged[0].message, /<rect>/);
  assert.match(flagged[0].message, /SVG/);
  const presentation = await cspFindings('<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="currentColor"/></svg>');
  assert.strictEqual(presentation.length, 0);
});

test("rule csp-no-style-attr: attribut style vide → finding de sévérité basse (violation sans déclaration perdue)", async () => {
  for (const html of ['<div class="x" style="">x</div>', '<div class="x" style="   ">x</div>']) {
    const findings = await cspFindings(html);
    assert.strictEqual(findings.length, 1, html);
    assert.strictEqual(findings[0].severity, "low");
    assert.match(findings[0].message, /vide/);
  }
});

test("rule csp-no-style-attr: attribut style dans le contenu d'un <template> → finding localisé dans le gabarit", async () => {
  const findings = await cspFindings('<template id="row"><li class="item" style="color:red">x</li><template><b style="margin:0">y</b></template></template>');
  assert.strictEqual(findings.length, 2);
  assert.ok(findings.every((finding) => /template#row > #content > /.test(finding.location)), JSON.stringify(findings.map((f) => f.location)));
  assert.match(findings[0].message, /<template>/);
});

test("rule csp-no-style-attr: message exact pour un <template> (violation à l'analyse, style appliqué après clonage)", async () => {
  const [inTemplate] = await cspFindings('<template><li class="item" style="color:red">x</li></template>');
  assert.match(inTemplate.message, /dès l'analyse du balisage/);
  assert.match(inTemplate.message, /cloneNode ou importNode/);
  assert.match(inTemplate.message, /innerHTML/);
  assert.doesNotMatch(inTemplate.message, /n'est pas appliquée/);

  const [outside] = await cspFindings('<li class="item" style="color:red">x</li>');
  assert.match(outside.message, /n'est pas appliquée/);
});

test("rule csp-no-style-attr: document srcdoc d'une iframe, imbriqué → findings préfixés par #srcdoc", async () => {
  const inner = "<b class='deep' style='color:red'>x</b>";
  const outer = `<iframe class="inner" srcdoc="${inner.replace(/'/g, "&amp;#39;")}"></iframe><p class='mid' style='margin:0'>y</p>`;
  const html = `<main><iframe class="demo" srcdoc="${outer.replace(/"/g, "&quot;")}"></iframe><iframe class="plain" src="/x.html"></iframe></main>`;
  const findings = await cspFindings(html);
  const locations = findings.map((finding) => finding.location);
  assert.strictEqual(findings.length, 2, JSON.stringify(locations));
  assert.ok(locations.some((location) => /iframe\.demo > #srcdoc > .*p\.mid$/.test(location)), JSON.stringify(locations));
  assert.ok(locations.some((location) => /iframe\.demo > #srcdoc > .*iframe\.inner > #srcdoc > .*b\.deep$/.test(location)), JSON.stringify(locations));
  assert.ok(findings.every((finding) => /n'est pas appliquée/.test(finding.message)));
});

test("rule csp-no-style-attr: rendu serveur réel de ProgressBar (design system, figé) → finding sur la jauge", async () => {
  // ProgressBar porte sa largeur par un attribut style littéral
  // (`--st-progressBar-pct`) dans le rendu figé. Quand le composant passera au
  // CSSOM ou à une classe, régénérer le fixture et inverser ce cas.
  const body = readSsrFixture("ProgressBar.value-40.html");
  const literalStyleAttrs = body.match(/\sstyle="/g) ?? [];
  const findings = await cspFindings(body);
  assert.strictEqual(findings.length, literalStyleAttrs.length);
  assert.ok(
    findings.some((finding) => /st-progressBar__fill/.test(finding.location) && /--st-progressBar-pct: 40%/.test(finding.message)),
    JSON.stringify(findings)
  );
});

test("rule csp-no-style-attr: rendu serveur réel de Badge (design system, figé) → pas de finding", async () => {
  const body = readSsrFixture("Badge.tone-success.html");
  assert.match(body, /st-badge/);
  assert.strictEqual((await cspFindings(body)).length, 0);
});

test("rule csp-no-style-attr: sa source est citée depuis main (README), pas depuis une branche non fusionnée", () => {
  const rule = defaultRules.find((candidate) => candidate.id === "csp-no-style-attr");
  assert.doesNotMatch(rule.wp7Finding, /A0 §10\.1/);
  assert.match(rule.wp7Finding, /packages\/skills\/README\.md/);
  const readme = readFileSync(resolve(import.meta.dirname, "../README.md"), "utf8").replace(/\s*\n>\s*/g, " ");
  assert.match(readme, /ne reçoit pas ses jetons par propriété CSS personnalisée passée en attribut/);
  assert.match(readme, /commit `[0-9a-f]{8}`/);
  assert.doesNotMatch(readme, /A0 §10\.1/);
});

test("design check --warn-only sort une règle du score et du code retour, sans la taire", async () => {
  const html = "<main><h1>Titre</h1><p class='x' style='margin:0'>Texte court.</p></main>";

  const blocking = await runCliCommand(["check", html, "--tech"]);
  assert.strictEqual(blocking.status, 1);
  const blockingReport = parseCommandReport(blocking, "design check sans --warn-only");
  assert.ok(blockingReport.findings.some((finding) => finding.ruleId === "csp-no-style-attr"));
  assert.strictEqual(blockingReport.warnings, undefined);

  const advisory = await runCliCommand(["check", "--warn-only", "csp-no-style-attr", html, "--tech", "--fail-under", "100"]);
  assert.strictEqual(advisory.status, 0);
  const advisoryReport = parseCommandReport(advisory, "design check --warn-only");
  assert.strictEqual(advisoryReport.score, 100);
  assert.ok(!advisoryReport.findings.some((finding) => finding.ruleId === "csp-no-style-attr"));
  assert.deepStrictEqual(advisoryReport.warnOnly, ["csp-no-style-attr"]);
  assert.strictEqual(advisoryReport.warnings.length, 1);
  assert.strictEqual(advisoryReport.warnings[0].ruleId, "csp-no-style-attr");
  assert.match(advisory.stderr, /non bloquant/);
});

test("design check refuse une option répétée (code 2) au lieu d'auditer la seconde valeur comme cible", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-repeated-option-"));
  try {
    const page = join(dir, "page.html");
    writeFileSync(page, "<main><h1>Titre</h1><p style='margin:0'>x</p></main>");

    const warnOnly = await runCliCommand(["check", "--warn-only", "csp-no-style-attr", "--warn-only", "no-bare-hex", page, "--tech"]);
    assert.strictEqual(warnOnly.status, 2, warnOnly.stdout);
    assert.match(warnOnly.stderr, /--warn-only/);
    assert.strictEqual(warnOnly.stdout.trim(), "");

    const failUnder = await runCliCommand(["check", "--fail-under", "50", "--fail-under", "99", page, "--tech"]);
    assert.strictEqual(failUnder.status, 2, failUnder.stdout);
    assert.match(failUnder.stderr, /--fail-under/);
    assert.strictEqual(failUnder.stdout.trim(), "");

    const visual = await runCliCommand(["audit:visual", dir, "--fail-under", "50", "--fail-under", "99"]);
    assert.strictEqual(visual.status, 2);
    assert.match(visual.stderr, /--fail-under/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("design check --warn-only refuse un identifiant de règle inconnu", async () => {
  const result = await runCliCommand(["check", "<p>x</p>", "--tech", "--warn-only", "csp-no-style-atr"]);
  assert.strictEqual(result.status, 2);
  assert.match(result.stderr, /csp-no-style-atr/);
});

const ARCHIMATE_M1_DIR = resolve(import.meta.dirname, "../../diagram-core/fixtures/archimate-m1");

function readArchimateM1Port() {
  return {
    manifestBytes: readFileSync(join(ARCHIMATE_M1_DIR, "manifest.json"), "utf8"),
    validBytes: readFileSync(join(ARCHIMATE_M1_DIR, "valid.json"), "utf8"),
    refusedBytes: readFileSync(join(ARCHIMATE_M1_DIR, "refused.json"), "utf8"),
  };
}

test("author-diagram answers the scheduling question through the fixture port", async () => {
  const { authorDiagram } = await import("../dist/author-diagram.js");
  const result = authorDiagram(
    { question: "Draw the scheduling application in ArchiMate", family: "archimate" },
    readArchimateM1Port(),
  );
  assert.strictEqual(result.status, "accepted");
  assert.strictEqual(result.documentId, "document:archimate-m1-valid");
  assert.deepStrictEqual(result.draw.grouping, { group: "entity:scope", member: "entity:clerk" });
  assert.strictEqual(result.draw.association.source, "entity:handling");
  assert.strictEqual(result.draw.association.target, "entity:roster");
  assert.strictEqual(result.placement.layoutMode, "auto");
  assert.strictEqual(result.eg0, "engram-eg0");
});

test("author-diagram refuses an unknown pinned occurrence", async () => {
  const { authorDiagram } = await import("../dist/author-diagram.js");
  const result = authorDiagram(
    {
      question: "Draw the scheduling application in ArchiMate",
      family: "archimate",
      viewOptions: { pins: { "occurrence:ghost": { x: 0, y: 0 } } },
    },
    readArchimateM1Port(),
  );
  assert.strictEqual(result.status, "refused");
  assert.ok(result.diagnostics.some((item) => item.code === "unresolved-ref"));
});

test("author-diagram leaf stays dependency-free (browser-safe subpath)", () => {
  const source = readFileSync(resolve(import.meta.dirname, "../dist/author-diagram.js"), "utf8");
  assert.match(source, /authorDiagram/);
  const specifiers = [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((match) => match[1]);
  assert.deepStrictEqual(specifiers, [], `leaf must import nothing, saw: ${specifiers.join(", ")}`);
});

test("design diagram answers through the leaf", async () => {
  const result = await runCliCommand([
    "diagram",
    "--question",
    "Draw the scheduling application in ArchiMate",
    "--family",
    "archimate",
    "--fixture-dir",
    ARCHIMATE_M1_DIR,
  ]);
  assert.strictEqual(result.status, 0);
  const report = parseCommandReport(result, "design diagram");
  assert.strictEqual(report.status, "accepted");
  assert.strictEqual(report.documentId, "document:archimate-m1-valid");
});

test("design diagram refuses an altered valid.json through the fixture digest gate", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sent-tech-diagram-tamper-"));
  try {
    for (const name of ["manifest.json", "valid.json", "refused.json"]) {
      copyFileSync(join(ARCHIMATE_M1_DIR, name), join(dir, name));
    }
    const valid = readFileSync(join(dir, "valid.json"), "utf8");
    assert.ok(valid.includes('"revision": 1'), "fixture keeps its revision pin for the tamper test");
    writeFileSync(join(dir, "valid.json"), valid.replace('"revision": 1', '"revision": 2'), "utf8");
    const result = await runCliCommand([
      "diagram",
      "--question",
      "Draw the scheduling application in ArchiMate",
      "--family",
      "archimate",
      "--fixture-dir",
      dir,
    ]);
    assert.strictEqual(result.status, 1);
    const report = parseCommandReport(result, "design diagram tampered valid.json");
    assert.strictEqual(report.status, "refused");
    assert.ok(
      report.diagnostics.some((item) => item.code === "fixture-digest-mismatch" && item.ref === "valid.json"),
      "the SHA-256 gate names the altered file",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("44 px remains the default and the separate 24 px floor is opt-in", async () => {
  for (const width of [23, 24, 36, 43, 44]) {
    const target = { kind: "html", value: `<button style="width:${width}px;height:44px">Action</button>` };
    const standard = await audit(target);
    assert.equal(standard.findings.some(f => f.ruleId === "touch-target-44"), width < 44);
    assert.ok(!standard.findings.some(f => f.ruleId === "touch-target-24"));
    const floor = await audit(target, { rules: [touchTarget24Rule] });
    assert.equal(floor.findings.some(f => f.ruleId === "touch-target-24"), width < 24);
  }
});

test("cli align a11y keeps the 44 px minimum for classed buttons", async () => {
  const dir = mkdtempSync(join(tmpdir(), "align-target-"));
  const target = join(dir, "buttons.html");
  try {
    writeFileSync(target, '<button class="action">Open</button>');
    const result = await runCliCommand(["align", target, "--a11y"]);
    assert.strictEqual(result.status, 0);
    assert.match(readFileSync(target, "utf8"), /min-height: 44px; min-width: 44px;/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the static side-tab rule still checks inline left borders at medium severity", async () => {
  const rules = defaultRules.filter(({ id }) => id === "side-tab-on-rounded");
  const embedded = join(import.meta.dirname, "side-rail/rejected/embedded.html");
  const { findings: stylesheetFindings } = await audit({ kind: "file", value: embedded }, { rules });
  assert.deepEqual(stylesheetFindings, []);
  const { findings } = await audit({
    kind: "html",
    value: '<article id="inline" style="border-left:4px solid red;border-radius:6px">Surface</article>'
  }, { rules });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "medium");
  assert.equal(findings[0].location, "article#inline");
});
