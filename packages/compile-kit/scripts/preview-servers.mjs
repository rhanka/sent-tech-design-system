// Two-origin preview harness (L1b). Serves the trusted editor on origin A
// (127.0.0.1) with its same-origin authenticated asset route, and the
// trusted controller plus the static child document on origin B (localhost).
// B serves only its public closure under /dist/ (static document, bootstrap,
// controller and the sibling modules they import; everything else 404s) with
// no CORS allowance anywhere, and the publicly readable bootstrap carries no
// pack content. Used by the frame acceptance check and the per-lot sampler.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");
const previewDir = join(root, "preview");

export function loadPack() {
  const packDir = join(dist, "pack");
  const files = new Map();
  for (const file of readdirSync(packDir).sort()) {
    files.set(file, readFileSync(join(packDir, file)));
  }
  const digests = JSON.parse(readFileSync(join(dist, "kit-digests.json"), "utf8"));
  const manifest = JSON.parse(files.get("pack-manifest.json").toString("utf8"));
  return { digest: digests.runtimePackDigest, files, manifest };
}

const MIME = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".txt": "text/plain",
};

function mimeOf(path) {
  const dot = path.lastIndexOf(".");
  return MIME[path.slice(dot)] ?? "application/octet-stream";
}

export function privateHeaders() {
  return {
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

/**
 * Public module closure served from origin B: the static document, the
 * bootstrap and the controller plus exactly the sibling modules they import
 * (relative graph, computed from dist). Everything else under /dist/
 * (pack copies, runtime copies, maps, unlisted modules) is denied. No
 * Access-Control-Allow-Origin is ever emitted on B: every legitimate
 * consumer loads same-origin.
 */
export function publicDistFiles(testHooks = false) {
  const roots = new Set(["controller.js", "codec.js", "worker.js", "frame.js", "frame-bootstrap.js"]);
  if (testHooks) roots.add("frame-bootstrap-test.js");
  const known = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const file = queue.pop();
    if (known.has(file) || file.includes("/") || file.includes("\\") || file.startsWith(".")) continue;
    let source;
    try {
      source = readFileSync(join(dist, file), "utf8");
    } catch {
      continue;
    }
    known.add(file);
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
    for (const match of code.matchAll(/(?:from\s*|import\s*\(?\s*)["'](\.[^"']+)["']/g)) {
      const target = match[1].split("/").pop();
      if (target !== undefined && !known.has(target)) queue.push(target);
    }
  }
  return known;
}

export async function createPreview({ pack, sessions, testHooks = false }) {
  const { authorizePackRead } = await import("../dist/asset-route.js");
  const { framePolicyMeta } = await import("../dist/pack.js");
  const ledger = [];
  let offline = false;
  let frameNonce = randomBytes(16).toString("hex");

  const editorTemplate = readFileSync(join(previewDir, "editor.html"), "utf8");
  const editorJs = readFileSync(join(previewDir, "editor.js"), "utf8");
  const controllerTemplate = readFileSync(join(previewDir, "controller.html"), "utf8");
  const controllerJs = readFileSync(join(previewDir, "controller-page.js"), "utf8");
  const frameTemplate = readFileSync(join(previewDir, "frame.html"), "utf8");

  const servers = {};
  let aOrigin = "";
  let bOrigin = "";
  const publicDist = publicDistFiles(testHooks);
  const prodBootstrap = readFileSync(join(dist, "frame-bootstrap.js"));
  const testBootstrap = testHooks ? readFileSync(join(dist, "frame-bootstrap-test.js")) : undefined;

  function record(origin, url, status, bytes) {
    ledger.push({ at: Date.now(), bytes, origin, status, url });
  }

  function deny(res, origin, url, status) {
    record(origin, url, status, 0);
    res.writeHead(status, { ...privateHeaders(), "Content-Type": "text/plain" }).end("");
  }

  const serverA = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://a");
    const path = url.pathname;
    if (path === "/editor.html") {
      const body = editorTemplate
        .replaceAll("__B_ORIGIN__", bOrigin)
        .replaceAll("__EXPECT_DIGEST__", pack.digest)
        .replaceAll("__A_ORIGIN__", aOrigin);
      record("A", path, 200, body.length);
      res.writeHead(200, { "Content-Type": "text/html" }).end(body);
      return;
    }
    if (path === "/preview/editor.js") {
      record("A", path, 200, editorJs.length);
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(editorJs);
      return;
    }
    if (path.startsWith("/pack/")) {
      if (offline) {
        deny(res, "A", path, 503);
        return;
      }
      const [, , digest, ...rest] = path.split("/");
      const auth = req.headers.authorization ?? "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : undefined;
      const verdict = authorizePackRead(
        {
          digest,
          file: rest.join("/"),
          host: req.headers.host,
          origin: req.headers.origin,
          tenant: req.headers["x-tenant"],
          token,
        },
        sessions,
        (wanted, file) => (wanted === pack.digest ? pack.files.get(file) : undefined),
      );
      if (verdict.status !== 200 || verdict.body === undefined) {
        deny(res, "A", path, verdict.status);
        return;
      }
      record("A", path, 200, verdict.body.length);
      res.writeHead(200, { ...privateHeaders(), "Content-Type": mimeOf(path) }).end(verdict.body);
      return;
    }
    deny(res, "A", path, 404);
  });

  const serverB = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://b");
    const path = url.pathname;
    if (path === "/controller.html") {
      record("B", path, 200, controllerTemplate.length);
      res.writeHead(200, { "Content-Type": "text/html" }).end(controllerTemplate);
      return;
    }
    if (path === "/preview/controller-page.js") {
      // Public controller code (no pack bytes), loaded same-origin: no CORS
      // allowance anywhere on B.
      record("B", path, 200, controllerJs.length);
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(controllerJs);
      return;
    }
    if (path === "/frame.html") {
      frameNonce = randomBytes(16).toString("hex");
      const ancestors = `${aOrigin} ${bOrigin}`;
      const meta = framePolicyMeta(frameNonce, ancestors).replace(/;? ?frame-ancestors [^;"]+/, "");
      const body = frameTemplate
        .replaceAll("__FRAME_NONCE__", frameNonce)
        .replaceAll("<!-- __FRAME_POLICY_META__ -->", meta);
      record("B", path, 200, body.length);
      res.writeHead(200, {
        "Content-Security-Policy": [
          "default-src 'none'",
          `script-src 'nonce-${frameNonce}' blob:`,
          "style-src 'self' blob: 'unsafe-inline'",
          "connect-src 'none'",
          "object-src 'none'",
          "form-action 'none'",
          `frame-ancestors ${ancestors}`,
        ].join("; "),
        "Content-Type": "text/html",
      }).end(body);
      return;
    }
    if (path.startsWith("/dist/")) {
      const file = path.slice("/dist/".length);
      if (!publicDist.has(file)) {
        deny(res, "B", path, 404);
        return;
      }
      // The test harness serves its test-only bootstrap bytes at the same
      // path the frame document loads; production never sees them.
      if (file === "frame-bootstrap.js" && testBootstrap !== undefined) {
        record("B", path, 200, testBootstrap.length);
        res.writeHead(200, { "Content-Type": "text/javascript" }).end(testBootstrap);
        return;
      }
      try {
        const body = file === "frame-bootstrap.js" ? prodBootstrap : readFileSync(join(dist, file));
        record("B", path, 200, body.length);
        res.writeHead(200, { "Content-Type": mimeOf(path) }).end(body);
      } catch {
        deny(res, "B", path, 404);
      }
      return;
    }
    deny(res, "B", path, 404);
  });

  await new Promise((resolve) => serverA.listen(0, "127.0.0.1", resolve));
  await new Promise((resolve) => serverB.listen(0, "127.0.0.1", resolve));
  // Two distinct hostnames on loopback: A on 127.0.0.1, B on localhost.
  aOrigin = `http://127.0.0.1:${serverA.address().port}`;
  bOrigin = `http://localhost:${serverB.address().port}`;

  return {
    aOrigin,
    bOrigin,
    close() {
      serverA.close();
      serverB.close();
    },
    get ledger() {
      return ledger;
    },
    setOffline(value) {
      offline = value;
    },
  };
}
