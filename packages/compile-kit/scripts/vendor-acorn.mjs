// Vendors the pinned acorn ESM bundle next to the compiled kit so the module
// worker can import the admission parser with a relative specifier in every
// runtime: Node resolves it from dist, and browser workers load it over HTTP
// from the same dist directory (bare specifiers do not resolve in workers).
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const bundle = join(dirname(require.resolve("acorn/package.json")), "dist", "acorn.mjs");
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

copyFileSync(bundle, join(dist, "acorn.mjs"));

const admissionPath = join(dist, "admission.js");
const compiled = readFileSync(admissionPath, "utf8");
if (!compiled.includes('from "acorn"')) throw new Error("acorn import not found in dist/admission.js");
writeFileSync(admissionPath, compiled.replaceAll('from "acorn"', 'from "./acorn.mjs"'));
console.log("vendored acorn.mjs for the module worker");
