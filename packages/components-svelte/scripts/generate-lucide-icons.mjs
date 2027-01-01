/**
 * Inline glyph codegen — replaces the runtime dependency on `@lucide/svelte`'s
 * own `.svelte` components.
 *
 * WHY
 * `@lucide/svelte@0.562.0` ships 1667 `.svelte` sources, every one of them
 * declaring `<script lang="ts">`, and no plain-JavaScript entry: its `.js`
 * files are one-line re-exports of the `.svelte` files. Svelte does not strip
 * TypeScript itself, and `vite-plugin-svelte` 6/7 do not apply `vitePreprocess`
 * unless the consumer asks for it, so the type syntax reaches the browser
 * wherever a consumer does not preprocess files coming from `node_modules`.
 * A consumer also inherits the whole 1667-module icon barrel from a single
 * `import { ChevronDown } from "@lucide/svelte"` in `Accordion.svelte`.
 *
 * WHAT
 * This script writes one plain-JavaScript Svelte component per glyph the
 * package actually uses, with the path data inlined verbatim (same `d`
 * payloads, same 24×24 grid, same default attributes, same `lucide-<name>`
 * class), plus `index.ts`, a barrel exporting the same lucide component names
 * our sources import. The rendered `<svg>` is byte-identical to lucide's, so no
 * visual or consumer-CSS behaviour changes.
 *
 * Regenerate after changing the glyph set:
 *   node scripts/generate-lucide-icons.mjs
 * It is idempotent and it removes components for glyphs that are no longer
 * used. `@lucide/svelte` stays a devDependency: codegen input, never shipped.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = resolve(HERE, "..");
const OUT_DIR = join(PACKAGE_DIR, "src/lib/lucide");
const require = createRequire(join(PACKAGE_DIR, "package.json"));

/** Lucide component names the package's sources import. */
const NAMES = [
  "AlertCircle", "ArrowLeft", "ArrowUp", "ArrowUpRight", "Award", "BookOpen", "Bot", "Boxes",
  "BrainCircuit", "Briefcase", "Building2", "Calculator", "Calendar", "Camera", "Car", "Check",
  "CheckCircle2", "ChevronDown", "ChevronDownCircle", "ChevronLeft", "ChevronRight", "CircleAlert",
  "CircleCheck", "CircleDashed", "Clock", "Cloud", "Code", "Cog", "Compass", "Copy", "Cpu",
  "DollarSign", "Ellipsis", "ExternalLink", "Eye", "EyeOff", "Factory", "FileCheck", "FileIcon",
  "FileText", "FileUser", "FlaskConical", "Github", "Globe", "GraduationCap", "Handshake", "Heart",
  "History", "Landmark", "Layers", "LayoutGrid", "Lightbulb", "Link", "Link2", "Linkedin",
  "ListChecks", "LoaderCircle", "Lock", "LockOpen", "LogIn", "LogOut", "Mail", "Map", "MapPin", "Maximize2", "Menu",
  "MessageSquare", "MessageSquarePlus", "Minimize2", "Minus", "Monitor", "Moon", "Network", "Newspaper", "Package", "Palette",
  "PanelRight", "Pencil", "Phone", "Pin", "Plus", "Power", "Receipt", "Rocket", "RotateCcw", "Scan", "ScanSearch", "Scale",
  "Search", "Send", "Settings", "Share2", "Shield", "ShieldCheck", "Ship", "Siren", "Smartphone", "Sparkles",
  "Square", "Star", "StarHalf", "Sun", "Target", "Terminal", "Trash", "Trash2", "TrendingUp",
  "TriangleAlert", "Unlink", "Upload", "User", "UserPlus", "UserRound", "Users", "Workflow",
  "Wrench", "X", "Zap",
  // Comment screens (review-screens/)
  "CheckCheck", "Highlighter", "Lasso", "MousePointer2", "Pause", "Play", "SquareDashed",
  "List", "Undo2", "Redo2", "Save", "Shapes", "ArrowRight", "ArrowDown", "Move", "ChevronUp", "ZoomOut", "ZoomIn", "FoldVertical", "UnfoldVertical",
  // Canonical names of glyphs our sources reach through a deprecated alias
  // (AlertCircle, CheckCircle2, ChevronDownCircle, FileIcon). Same component,
  // second export: the barrel can then say out loud that there is one drawing
  // per glyph, and Icon.test.ts pins that identity.
  "CircleChevronDown", "File", "MoreHorizontal"
];

/**
 * Where the installed @lucide/svelte keeps its dist. The package does not
 * export `./package.json`, so its entry point is resolved and its folder is
 * `dist/`.
 */
function lucideDist() {
  return dirname(require.resolve("@lucide/svelte"));
}

/**
 * `Name -> absolute glyph file`, built from lucide's own export maps. Deprecated
 * aliases (`AlertCircle`) are `.js` one-liners re-exporting the canonical
 * `.svelte`; they are followed so two aliases never produce two components.
 */
function exportMap(dist) {
  const map = new Map();
  for (const relativePath of ["icons/index.js", "aliases/aliases.js", "aliases/prefixed.js", "aliases/suffixed.js"]) {
    const text = readFileSync(join(dist, relativePath), "utf8");
    const base = dirname(join(dist, relativePath));
    for (const match of text.matchAll(/export\s*\{[\s\S]*?default as (\w+)[\s\S]*?\}\s*from\s*'([^']+)';/g)) {
      map.set(match[1], resolve(base, match[2]));
    }
  }
  return map;
}

/** Follow a `.js` alias shim to the `.svelte` component it re-exports. */
function canonicalFile(file) {
  if (file.endsWith(".svelte")) return file;
  const target = readFileSync(file, "utf8").match(/export \{ default \} from "([^"]+)"/);
  if (!target) throw new Error(`cannot follow alias shim ${file}`);
  return canonicalFile(resolve(dirname(file), target[1]));
}

/**
 * `[[tag, attrs], …]` and the canonical kebab name of a glyph file. The name is
 * the file's basename (that is what lucide itself passes as `name`, and what the
 * `lucide-<name>` class is built from); the `@name` in the JSDoc is PascalCase
 * and is only checked against it.
 */
function glyphSource(file) {
  const text = readFileSync(file, "utf8");
  const node = text.match(/^const iconNode = (\[.*\]);$/m);
  const pascal = text.match(/@component @name (\S+)/);
  if (!node) throw new Error(`no iconNode in ${file}`);
  if (!pascal) throw new Error(`no @name in ${file}`);
  const name = basename(file, ".svelte");
  if (pascal[1].toLowerCase() !== name.replaceAll("-", "")) {
    throw new Error(`@name ${pascal[1]} does not match ${name} in ${file}`);
  }
  return { node: JSON.parse(node[1]), name };
}

/** `[["path", { "d": "m6 9 6 6 6-6" }]]`, in lucide's own visual format. */
function formatNode(node) {
  const entries = node.map(([tag, attributes]) => {
    const pairs = Object.entries(attributes).map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    return `["${tag}", { ${pairs.join(", ")} }]`;
  });
  return `[${entries.join(", ")}]`;
}

function component(name, node) {
  return `<!-- Generated by scripts/generate-lucide-icons.mjs — do not edit by hand.
     Path data copied from Lucide (ISC, and MIT for the portions derived from
     Feather); see LICENSE.THIRD-PARTY.md in this package. -->
<script lang="ts">
  import Glyph, { type GlyphNode, type GlyphComponentProps } from "./Glyph.svelte";

  const node: GlyphNode = ${formatNode(node)};
  let props: GlyphComponentProps = $props();
</script>

<Glyph {node} name="${name}" {...props} />
`;
}

/** The barrel our sources import instead of \`@lucide/svelte\`. */
function barrel(rows) {
  const lines = [
    "// Generated by scripts/generate-lucide-icons.mjs — do not edit by hand.",
    "//",
    "// The glyph components the package renders, exported under the same lucide",
    "// component names our sources use. They are our own components with the path",
    "// data inlined, so no consumer has to parse or preprocess @lucide/svelte's",
    "// 1667 `lang=\"ts\"` sources (see the script).",
    ""
  ];
  let section = "";
  for (const [name, file] of rows) {
    const folder = file.includes("/") ? file.slice(0, file.indexOf("/")) : "";
    if (folder !== section) {
      section = folder;
      if (folder) lines.push(`// ${folder}/`, "");
    }
    lines.push(`export { default as ${name} } from "./${file}";`);
  }
  return `${lines.join("\n")}\n`;
}

function main() {
  const dist = lucideDist();
  const map = exportMap(dist);
  const resolved = NAMES.map((name) => {
    const target = map.get(name);
    if (!target) throw new Error(`lucide exports no component named ${name}`);
    return { name, file: canonicalFile(target) };
  });

  const glyphs = new Map();
  for (const { file } of resolved) {
    if (glyphs.has(file)) continue;
    glyphs.set(file, glyphSource(file));
  }

  // Clear generated components (Glyph.svelte is hand-written and stays).
  mkdirSync(OUT_DIR, { recursive: true });
  for (const entry of readdirSync(OUT_DIR)) {
    if (entry !== "Glyph.svelte" && entry.endsWith(".svelte")) rmSync(join(OUT_DIR, entry));
  }

  const byFile = new Map();
  for (const [file, { node, name }] of glyphs) {
    const relativePath = `${name}.svelte`;
    writeFileSync(join(OUT_DIR, relativePath), component(name, node));
    byFile.set(file, relativePath);
  }

  writeFileSync(
    join(OUT_DIR, "index.ts"),
    barrel(resolved.map(({ name, file }) => [name, byFile.get(file)]).sort(([a], [b]) => a.localeCompare(b)))
  );

  console.log(`wrote ${glyphs.size} glyph component(s) and index.ts -> ${relative(PACKAGE_DIR, OUT_DIR)}`);
}

main();
