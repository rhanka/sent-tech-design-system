// The DS shared-library release tree (3D framing lot R0a, design.md §13.3):
// the build step that turns built package dists into the immutable, versioned
// tree a "pseudo-CDN" serves, the per-version manifest with SRI integrity
// values for every file, the tree index, and the checker that fails on any
// mismatch.
//
//   <out>/ds/<package>/<exact version>/<file>      e.g. ds/elements/0.25.0/elements.js
//   <out>/ds/<package>/<exact version>/manifest.json
//   <out>/ds/index.json                            the only mutable file
//
// Rules carried from §13.3: a published path never changes and is never
// deleted (write-once — rebuilding over a published version fails); exact
// versions only, no `latest`, no range, no alias; every file carries sha384
// and sha256 integrity values in SRI form; the manifest records the chunk
// graph (static and lazy edges) so the loader helper can separate the eager
// closure from the lazy chunks that belong only in the import map's
// integrity section.
//
// Node only, zero dependency, zero Python. Hosting is NOT decided (R0b, in
// co-design with cluster mesh): this builds and verifies the tree locally.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix } from "node:path";
import { gzipSync } from "node:zlib";

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The short tree name of a package (§13.3): the bare name without its scope,
 * with the DS packages' `design-system-` prefix dropped
 * (`@sentropic/design-system-elements` → `elements`, `@sentropic/graph` →
 * `graph`). Pure function of the name, so a page can derive a package's tree
 * path from its manifest name alone.
 */
export function shortTreeName(name) {
  const bare = name.startsWith("@") ? name.slice(name.indexOf("/") + 1) : name;
  return bare.startsWith("design-system-") ? bare.slice("design-system-".length) : bare;
}

/** sha384 integrity of bytes, in the `sha384-<base64>` SRI form (§13.3). */
export function sha384Integrity(bytes) {
  return `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
}

/** sha256 integrity of bytes, in the `sha256-<base64>` SRI form. */
export function sha256Integrity(bytes) {
  return `sha256-${createHash("sha256").update(bytes).digest("base64")}`;
}

/**
 * Recursively list the regular files of a directory, tree-relative.
 * Symlinks and special files are NOT silently ignored: `problems` (when
 * given) collects one entry per non-regular file, because a published
 * version directory must carry only the listed regular files (review r1,
 * non-blocking). Without `problems` (the build side) a non-regular file
 * throws — the build must not publish what it cannot hash.
 */
function walkFiles(dir, prefix = "", problems = null) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walkFiles(join(dir, entry.name), rel, problems));
    else if (entry.isFile()) files.push(rel);
    else if (problems !== null) problems.push(`${rel}: not a regular file (symlink or special file) — a published tree carries regular files only`);
    else throw new Error(`release tree: ${rel} is not a regular file (symlink or special file) — refused to publish it`);
  }
  return files;
}

/** Compare two exact versions numerically (1.10.0 > 1.2.0), not lexicographically. */
function compareVersions(a, b) {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] ?? "0";
    const nb = pb[i] ?? "0";
    const numA = /^\d+$/.test(na) ? Number(na) : NaN;
    const numB = /^\d+$/.test(nb) ? Number(nb) : NaN;
    if (Number.isNaN(numA) || Number.isNaN(numB)) {
      if (na !== nb) return na < nb ? -1 : 1;
      continue;
    }
    if (numA !== numB) return numA - numB;
  }
  return 0;
}

/** Read one version directory's manifest.json. */
export function readManifest(versionDir) {
  return JSON.parse(readFileSync(join(versionDir, "manifest.json"), "utf8"));
}

/**
 * Resolve one import specifier against the importing chunk's tree-relative
 * path. Only relative specifiers (`./`, `../`) are edges inside the tree;
 * bare specifiers are recorded under `external` so a chunk that still needs
 * a bare import is visible in the manifest instead of silently unresolved.
 * A relative specifier that escapes the tree root is a build defect: it
 * throws (fail closed) instead of being silently dropped.
 */
function resolveSpecifier(spec, importerRel) {
  if (!spec.startsWith(".")) return { external: spec };
  const resolved = posix.normalize(posix.join(posix.dirname(importerRel), spec));
  if (resolved === ".." || resolved.startsWith("../") || posix.isAbsolute(resolved)) {
    throw new Error(
      `release tree: ${importerRel} imports ${JSON.stringify(spec)}, which escapes the package tree — a published file must resolve inside the tree`,
    );
  }
  return { rel: resolved };
}

/**
 * The static and lazy import edges of one built ES module, read from its
 * source text by a small lexer (not a regex over raw text): comments,
 * string/template/regex literals are skipped so an "import" inside them is
 * never read as an edge, and the statement forms the DS builds emit are all
 * covered — `import "…"`, `import … from "…"`, `export … from "…"`,
 * `export{…}from"…"`, `export*from"…"` and `import("…")`, with any quote
 * style (`'`, `"`, backtick) and zero whitespace (minified output).
 *
 * `importerRel` is the chunk's path relative to the package root; relative
 * specifiers resolve against the IMPORTER's directory (`chunks/a.js`
 * importing `./b.js` yields `chunks/b.js`), which is what a browser does.
 *
 * A dynamic `import()` whose argument is not a single string literal is not
 * statically resolvable: it throws (fail closed) rather than silently
 * dropping the edge — a published bundle must not hide a chunk from the
 * manifest.
 */
export function chunkEdges(code, importerRel = "") {
  const imports = new Set();
  const lazy = new Set();
  const external = new Set();
  const where = importerRel || "<entry>";
  const record = (spec, bucket) => {
    const resolved = resolveSpecifier(spec, importerRel);
    if (resolved.external !== undefined) external.add(resolved.external);
    else bucket.add(resolved.rel);
  };

  const isIdStart = (ch) => ch !== undefined && /[A-Za-z_$]/.test(ch);
  const isIdPart = (ch) => ch !== undefined && /[A-Za-z0-9_$]/.test(ch);
  const isWhitespace = (ch) =>
    ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === "\v" || ch === "\u00a0" || ch === "\ufeff";
  const isQuote = (ch) => ch === '"' || ch === "'" || ch === "`";

  // Scanner state shared by every scanning function below: `prev` is the last
  // significant token consumed ANYWHERE (main loop or nested skip), so the
  // regex-vs-division heuristic always sees the immediately preceding token.
  // A stale `prev` inside a nested scan is what once made a division inside a
  // `${…}` substitution read as a regex and swallow real import() calls.
  const st = { prev: "" };

  const regexAllowed = () => {
    const p = st.prev;
    if (p === "") return true;
    if (p.length === 1) return /[({[,;:=!&|?+*~<>%\-]$/.test(p);
    return /^(return|typeof|case|in|of|new|delete|void|instanceof|do|else|yield|await)$/.test(p);
  };

  // --- low-level skippers (all return the index to continue from) ---

  const skipLineComment = (i) => {
    const end = code.indexOf("\n", i + 2);
    return end === -1 ? code.length : end + 1;
  };

  const skipBlockComment = (i) => {
    const end = code.indexOf("*/", i + 2);
    return end === -1 ? code.length : end + 2;
  };

  // Skip a regex literal starting at i (code[i] === "/"). Returns i + 1 when
  // the "/" turns out not to open a regex (newline before any closing "/").
  const skipRegex = (i) => {
    let j = i + 1;
    let inClass = false;
    while (j < code.length) {
      const ch = code[j];
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      else if (ch === "/" && !inClass) {
        j += 1;
        while (j < code.length && /[a-z]/.test(code[j])) j += 1; // flags
        st.prev = "x";
        return j;
      } else if (ch === "\n") return i + 1;
      j += 1;
    }
    st.prev = "x";
    return code.length;
  };

  // Skip a string or template literal starting at i (code[i] is the quote).
  // ${…} substitutions inside a template are skipped over balanced. On return
  // st.prev is "x" (a value was consumed).
  const skipString = (i) => {
    const quote = code[i];
    let j = i + 1;
    while (j < code.length) {
      const ch = code[j];
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === quote) {
        st.prev = "x";
        return j + 1;
      }
      if (quote === "`" && ch === "$" && code[j + 1] === "{") {
        j = skipBalanced(j + 1, "{", "}");
        continue;
      }
      j += 1;
    }
    st.prev = "x";
    return code.length;
  };

  // Skip a balanced bracket pair starting at i (code[i] === open). Strings,
  // templates, comments and regexes inside are skipped so a bracket inside
  // them never closes the pair early; st.prev tracks the tokens inside so the
  // regex heuristic stays correct at any depth. On return st.prev is the
  // closing bracket.
  const skipBalanced = (i, open, close) => {
    let depth = 0;
    let j = i;
    while (j < code.length) {
      const ch = code[j];
      if (isWhitespace(ch)) {
        j += 1;
        continue;
      }
      if (isQuote(ch)) {
        j = skipString(j);
        continue;
      }
      if (ch === "/" && code[j + 1] === "/") {
        j = skipLineComment(j);
        continue;
      }
      if (ch === "/" && code[j + 1] === "*") {
        j = skipBlockComment(j);
        continue;
      }
      if (ch === "/" && regexAllowed()) {
        j = skipRegex(j);
        continue;
      }
      if (isIdStart(ch)) {
        let k = j + 1;
        while (k < code.length && isIdPart(code[k])) k += 1;
        st.prev = code.slice(j, k);
        j = k;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let k = j + 1;
        while (k < code.length && /[0-9A-Za-z_.]/.test(code[k])) k += 1;
        st.prev = "0";
        j = k;
        continue;
      }
      if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          st.prev = close;
          return j + 1;
        }
      }
      st.prev = ch;
      j += 1;
    }
    st.prev = close;
    return code.length;
  };

  // Read a string literal at i (code[i] is the quote), decoding escapes.
  // Returns { value, end } (end = index just past the closing quote), or
  // null when the literal is unterminated, carries a ${…} substitution, or
  // an escape this lexer cannot decode — the caller throws rather than
  // recording a wrong specifier.
  const readString = (i) => {
    const quote = code[i];
    let value = "";
    let j = i + 1;
    while (j < code.length) {
      const ch = code[j];
      if (ch === "\\") {
        const esc = code[j + 1];
        if (esc === undefined) return null;
        if (esc === "x" || esc === "u") {
          const len = esc === "x" ? 2 : 4;
          const hex = code.slice(j + 2, j + 2 + len);
          if (hex.length !== len || !/^[0-9A-Fa-f]+$/.test(hex)) return null;
          value += String.fromCharCode(parseInt(hex, 16));
          j += 2 + len;
          continue;
        }
        if (esc === "\n") {
          j += 2;
          continue;
        }
        const simple = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };
        if (esc in simple) {
          value += simple[esc];
          j += 2;
          continue;
        }
        // \' \" \\ \` and any other identity escape
        value += esc;
        j += 2;
        continue;
      }
      if (ch === quote) return { value, end: j + 1 };
      if (quote === "`" && ch === "$" && code[j + 1] === "{") return null;
      if (quote !== "`" && (ch === "\n" || ch === "\r")) return null;
      value += ch;
      j += 1;
    }
    return null;
  };

  // --- statement readers (operate on a shared cursor `j`) ---

  let j = 0;
  const skipWsAndComments = () => {
    while (j < code.length) {
      const c = code[j];
      if (isWhitespace(c)) {
        j += 1;
        continue;
      }
      if (c === "/" && code[j + 1] === "/") {
        j = skipLineComment(j);
        continue;
      }
      if (c === "/" && code[j + 1] === "*") {
        j = skipBlockComment(j);
        continue;
      }
      break;
    }
  };

  // Read an identifier/keyword at the cursor. Returns "" when none.
  const readWord = () => {
    skipWsAndComments();
    if (!isIdStart(code[j])) return "";
    let k = j + 1;
    while (k < code.length && isIdPart(code[k])) k += 1;
    const w = code.slice(j, k);
    j = k;
    return w;
  };

  // Read the module specifier string at the cursor and record it in `bucket`.
  const readSpecifier = (bucket) => {
    skipWsAndComments();
    if (!isQuote(code[j])) {
      throw new Error(`release tree: ${where} has an import/export whose specifier is not a string literal — the chunk graph cannot be computed, fix the build`);
    }
    const lit = readString(j);
    if (lit === null) {
      throw new Error(`release tree: ${where} has an undecodable import/export specifier — the chunk graph cannot be computed, fix the build`);
    }
    j = lit.end;
    record(lit.value, bucket);
  };

  // Handle the statement that follows an `import` keyword (cursor just past
  // the keyword). Leaves the cursor where lexing resumes.
  const readImportStatement = () => {
    skipWsAndComments();
    // import("…") — dynamic import, a lazy edge
    if (code[j] === "(") {
      j += 1;
      skipWsAndComments();
      if (!isQuote(code[j])) {
        throw new Error(`release tree: ${where} has an import() whose specifier is not a string literal — the chunk graph cannot be computed, fix the build`);
      }
      const lit = readString(j);
      if (lit === null) {
        throw new Error(`release tree: ${where} has an import() whose specifier is not a plain string literal — the chunk graph cannot be computed, fix the build`);
      }
      j = lit.end;
      skipWsAndComments();
      if (code[j] !== ")") {
        throw new Error(`release tree: ${where} has an import() with a non-literal argument — the chunk graph cannot be computed, fix the build`);
      }
      j += 1;
      record(lit.value, lazy);
      st.prev = ")";
      return;
    }
    // import.meta — not an edge
    if (code[j] === ".") {
      st.prev = "x";
      return;
    }
    // import "…" — side-effect import
    if (isQuote(code[j])) {
      readSpecifier(imports);
      st.prev = "x";
      return;
    }
    // import <clause> from "…" — skip the clause up to `from`, then read
    // the specifier. The clause is: default binding, * as ns, { … }, or
    // combinations; commas separate them.
    for (;;) {
      skipWsAndComments();
      const c = code[j];
      if (c === "{") {
        j = skipBalanced(j, "{", "}");
      } else if (c === "*") {
        j += 1;
        if (readWord() !== "as") {
          throw new Error(`release tree: ${where} has a malformed import clause — the chunk graph cannot be computed, fix the build`);
        }
        readWord(); // the namespace binding
      } else if (isIdStart(c)) {
        readWord(); // default binding
      } else if (c === ",") {
        j += 1;
      } else {
        break;
      }
      skipWsAndComments();
      if (code[j] === ",") continue;
      break;
    }
    const fromWord = readWord();
    if (fromWord !== "from") {
      // Not a from-clause after all (defensive: the forms above always are).
      // Record nothing rather than guessing.
      st.prev = "x";
      return;
    }
    readSpecifier(imports);
    st.prev = "x";
  };

  // Handle the statement that follows an `export` keyword.
  const readExportStatement = () => {
    skipWsAndComments();
    const c = code[j];
    if (c === "{" || c === "*") {
      // export {…} from "…" / export * from "…" / export * as ns from "…"
      if (c === "{") {
        j = skipBalanced(j, "{", "}");
      } else {
        j += 1;
        skipWsAndComments();
        if (code.startsWith("as", j) && !isIdPart(code[j + 2])) {
          j += 2;
          readWord(); // the namespace identifier
        }
      }
      const fromWord = readWord();
      if (fromWord !== "from") {
        // export { a, b } — a local export list, no edge
        st.prev = "x";
        return;
      }
      readSpecifier(imports);
      st.prev = "x";
      return;
    }
    // export default / const / let / var / function / class / async …: the
    // declaration may itself contain import() edges, so resume lexing right
    // after the keyword.
    st.prev = "x";
  };

  // --- main lexing loop ---

  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (isWhitespace(ch)) {
      i += 1;
      continue;
    }
    if (isQuote(ch)) {
      i = skipString(i);
      continue;
    }
    if (ch === "/" && code[i + 1] === "/") {
      i = skipLineComment(i);
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      i = skipBlockComment(i);
      continue;
    }
    if (ch === "/" && regexAllowed()) {
      i = skipRegex(i);
      continue;
    }
    if (isIdStart(ch)) {
      let k = i + 1;
      while (k < code.length && isIdPart(code[k])) k += 1;
      const word = code.slice(i, k);
      st.prev = word;
      if (word === "import" || word === "export") {
        j = k;
        if (word === "import") readImportStatement();
        else readExportStatement();
        i = j;
        continue;
      }
      i = k;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let k = i + 1;
      while (k < code.length && /[0-9A-Za-z_.]/.test(code[k])) k += 1;
      i = k;
      st.prev = "0";
      continue;
    }
    st.prev = ch;
    i += 1;
  }

  return {
    imports: [...imports].sort(),
    lazy: [...lazy].sort(),
    external: [...external].sort(),
  };
}

/**
 * The transitive closure of `start` over `edges`, following every field in
 * `fields` (a chunk's static imports and its lazy imports are both edges of
 * the graph: a static helper a LAZY chunk imports belongs to the lazy
 * closure, not to eager and not to nowhere — §13.3 rule 3a).
 */
function closure(start, chunks, fields) {
  const seen = new Set();
  const queue = [...start];
  while (queue.length > 0) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const chunk = chunks[name];
    if (chunk !== undefined) {
      for (const field of fields) queue.push(...chunk[field]);
    }
  }
  return [...seen].sort();
}

/**
 * Build the release tree of one or more packages.
 *
 * Each spec: { name, version, root, entry?, license? } — `root` is the built
 * directory whose files are published (every file, recursively), `entry` the
 * module a page loads first (default "index.js"). The package's short tree
 * name is the manifest name without its scope (`@sentropic/x` → `x`).
 *
 * Options: { outDir } — the tree root; `ds/` is created under it.
 *
 * Returns { outDir, packages: [{ name, version, dir, manifest }] }.
 */
export function buildReleaseTree(specs, { outDir }) {
  const dsDir = join(outDir, "ds");
  const packages = [];
  for (const spec of specs) {
    if (typeof spec.name !== "string" || spec.name.length === 0) {
      throw new Error("release tree: every spec needs a package name");
    }
    if (!EXACT_VERSION.test(spec.version ?? "")) {
      throw new Error(
        `release tree: ${spec.name} must pin an exact version (no latest, no range, no alias), got ${JSON.stringify(spec.version)}`,
      );
    }
    if (!existsSync(spec.root)) {
      throw new Error(`release tree: ${spec.name} build root does not exist: ${spec.root}`);
    }
    // The package's short tree name (§13.3: /ds/elements/0.25.0/elements.js).
    // `@sentropic/design-system-elements` → `elements`; the `design-system-`
    // prefix of the scoped DS packages is dropped, other scopes keep their
    // full bare name. A spec may override it with `treeName`.
    const short = spec.treeName ?? shortTreeName(spec.name);
    const versionDir = join(dsDir, short, spec.version);
    if (existsSync(versionDir)) {
      throw new Error(
        `release tree: ${spec.name}@${spec.version} is already published at ${versionDir} — a published path is write-once; a fix is a new version`,
      );
    }
    const entry = spec.entry ?? "index.js";
    const files = walkFiles(spec.root).filter((rel) => rel !== "manifest.json");
    if (!files.includes(entry)) {
      throw new Error(`release tree: ${spec.name}@${spec.version} entry ${entry} is not in ${spec.root}`);
    }

    const manifestFiles = {};
    const chunks = {};
    for (const rel of files) {
      const bytes = readFileSync(join(spec.root, rel));
      manifestFiles[rel] = {
        bytes: bytes.length,
        gzip: gzipSync(bytes, { level: 9 }).length,
        integrity: sha384Integrity(bytes),
        sha256: sha256Integrity(bytes),
      };
      if (rel.endsWith(".js") || rel.endsWith(".mjs")) {
        chunks[rel] = chunkEdges(bytes.toString("utf8"), rel);
      }
    }

    // The chunk graph over the tree's own files: the eager closure is what a
    // page pays at start, the lazy closure is what only the import map's
    // integrity section lists (§13.3 rule 3a). An edge whose target is not a
    // file of the package is a build defect — the bundle references a chunk
    // the tree does not carry — so it throws (fail closed) instead of being
    // silently dropped from the graph.
    const treeChunks = {};
    for (const [rel, edges] of Object.entries(chunks)) {
      const missing = [...edges.imports, ...edges.lazy].filter((spec2) => manifestFiles[spec2] === undefined);
      if (missing.length > 0) {
        throw new Error(
          `release tree: ${spec.name}@${spec.version} chunk ${rel} imports ${missing.map((m) => JSON.stringify(m)).join(", ")}, which is not a file of the package — the bundle references a chunk the tree does not carry`,
        );
      }
      treeChunks[rel] = {
        imports: edges.imports,
        lazy: edges.lazy,
        external: edges.external,
      };
    }
    // eager: the entry's static (imports) closure — what a page pays at start.
    // lazy: everything reachable from the eager set over imports ∪ lazy,
    // minus eager — a lazy chunk's own static helpers ride in the import
    // map's integrity section with it (§13.3 rule 3a), never in eager.
    const eager = closure([entry], treeChunks, ["imports"]);
    const lazy = closure(eager, treeChunks, ["imports", "lazy"]).filter((rel) => !eager.includes(rel));

    const manifest = {
      name: spec.name,
      version: spec.version,
      entry,
      license: spec.license ?? null,
      // The directory name this version is published under, recorded so the
      // checker verifies the real path even when a spec used a custom
      // `treeName` (review r1, non-blocking: deriving it from shortTreeName
      // alone falsely flagged such entries as missing).
      treeName: short,
      files: manifestFiles,
      chunks: treeChunks,
      eager,
      lazy,
    };

    mkdirSync(versionDir, { recursive: true });
    for (const rel of files) {
      const target = join(versionDir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, readFileSync(join(spec.root, rel)));
    }
    writeFileSync(join(versionDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    packages.push({ name: spec.name, version: spec.version, dir: versionDir, manifest });
  }

  // index.json: the only mutable file of the tree (§13.3). It lists every
  // published version; publishing appends, it never rewrites a version dir.
  const indexPath = join(dsDir, "index.json");
  const index = existsSync(indexPath)
    ? JSON.parse(readFileSync(indexPath, "utf8"))
    : { packages: {} };
  for (const p of packages) {
    const versions = index.packages[p.name] ?? [];
    if (!versions.includes(p.version)) versions.push(p.version);
    versions.sort(compareVersions);
    index.packages[p.name] = versions;
  }
  mkdirSync(dsDir, { recursive: true });
  writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);

  return { outDir, dsDir, packages };
}

/**
 * Verify a release tree against its manifests. Returns the list of problems
 * (empty when the tree is sound): every listed file present with matching
 * bytes/gzip/integrity, no unlisted file, no missing version directory, and
 * an index that agrees with the directories on disk.
 */
export function checkReleaseTree(outDir) {
  const problems = [];
  const dsDir = join(outDir, "ds");
  if (!existsSync(dsDir)) return [`release tree: no ds/ directory under ${outDir}`];

  const indexPath = join(dsDir, "index.json");
  const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : { packages: {} };

  for (const short of readdirSync(dsDir, { withFileTypes: true })) {
    if (!short.isDirectory()) continue;
    for (const version of readdirSync(join(dsDir, short.name), { withFileTypes: true })) {
      if (!version.isDirectory()) continue;
      const versionDir = join(dsDir, short.name, version.name);
      const manifestPath = join(versionDir, "manifest.json");
      if (!existsSync(manifestPath)) {
        problems.push(`${short.name}@${version.name}: missing manifest.json`);
        continue;
      }
      const manifest = readManifest(versionDir);
      const listed = new Set(Object.keys(manifest.files));
      for (const rel of walkFiles(versionDir, "", problems)) {
        if (rel === "manifest.json") continue;
        if (!listed.has(rel)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} is on disk but not in the manifest`);
          continue;
        }
        const bytes = readFileSync(join(versionDir, rel));
        const record = manifest.files[rel];
        if (record.bytes !== bytes.length) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} size mismatch (manifest ${record.bytes}, disk ${bytes.length})`);
        }
        if (record.integrity !== sha384Integrity(bytes)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} sha384 integrity mismatch`);
        }
        if (record.sha256 !== sha256Integrity(bytes)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} sha256 integrity mismatch`);
        }
        if (record.gzip !== gzipSync(bytes, { level: 9 }).length) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} gzip size mismatch`);
        }
      }
      for (const rel of listed) {
        if (!existsSync(join(versionDir, rel))) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} is listed in the manifest but missing on disk`);
        }
      }
      const indexed = index.packages[manifest.name] ?? [];
      if (!indexed.includes(manifest.version)) {
        problems.push(`${manifest.name}@${manifest.version}: published on disk but absent from ds/index.json`);
      }
    }
  }
  for (const [name, versions] of Object.entries(index.packages)) {
    // The version directory is named by the manifest's own treeName when the
    // manifest records it (a spec may override the short name); otherwise
    // fall back to shortTreeName. Reading the recorded name avoids falsely
    // flagging a custom-treeName entry as missing (review r1).
    for (const version of versions) {
      let short = shortTreeName(name);
      const guessedDir = join(dsDir, short, version);
      if (!existsSync(join(guessedDir, "manifest.json"))) {
        for (const candidate of readdirSync(dsDir, { withFileTypes: true })) {
          if (!candidate.isDirectory()) continue;
          const manifestPath = join(dsDir, candidate.name, version, "manifest.json");
          if (!existsSync(manifestPath)) continue;
          try {
            const m = JSON.parse(readFileSync(manifestPath, "utf8"));
            if (m.name === name && m.version === version) {
              short = m.treeName ?? candidate.name;
              break;
            }
          } catch {
            // unreadable manifest: the per-directory loop above reports it
          }
        }
      }
      if (!existsSync(join(dsDir, short, version, "manifest.json"))) {
        problems.push(`${name}@${version}: listed in ds/index.json but no version directory on disk`);
      }
    }
  }
  return problems;
}

/** CLI: node tools/release-tree/release-tree.mjs check <outDir> */
if (process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`) {
  const [command, outDir] = process.argv.slice(2);
  if (command === "check" && outDir !== undefined) {
    const problems = checkReleaseTree(outDir);
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    console.log(`release tree OK: ${outDir}`);
  } else {
    console.error("usage: node tools/release-tree/release-tree.mjs check <outDir>");
    process.exit(2);
  }
}
