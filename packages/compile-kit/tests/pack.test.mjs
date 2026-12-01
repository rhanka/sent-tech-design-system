// L1b acceptance: private delivery, headers, stable pack mapping, sessions.
// Node-only. Browser frame checks run in scripts/frame-check.mjs and the
// per-lot sampler; their medians land in reports/compile-kit-l1b-sample.json.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

const pack = await import("../dist/pack.js");
const assetRoute = await import("../dist/asset-route.js");
const session = await import("../dist/session.js");
const controller = await import("../dist/controller.js");
const frame = await import("../dist/frame.js");
const kitIdentity = await import("../dist/kit-identity.js");

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function readPack(file) {
  return readFileSync(join(dist, "pack", file));
}

function canonicalJson(value) {
  const sorted = (node) => {
    if (Array.isArray(node)) return node.map(sorted);
    if (node !== null && typeof node === "object") {
      return Object.fromEntries(Object.keys(node).sort().map((key) => [key, sorted(node[key])]));
    }
    return node;
  };
  return Buffer.from(JSON.stringify(sorted(value)), "utf8");
}

describe("private pack closure", () => {
  it("ships stable pack-local files only", () => {
    const onDisk = readdirSync(join(dist, "pack")).sort();
    const manifest = JSON.parse(readPack("pack-manifest.json").toString("utf8"));
    const listed = manifest.files.map((entry) => entry.path).sort();
    assert.deepEqual(onDisk, [...listed, "pack-manifest.json"].sort());
    for (const file of onDisk) {
      assert.ok(!file.endsWith(".map") && !file.endsWith(".tgz"), file);
      assert.ok(pack.isStableChunkName(file), file);
    }
    for (const file of pack.PACK_FILES) readPack(file);
  });

  it("keeps hashed chunk names out of the manifest and the bytes", () => {
    assert.ok(!pack.isStableChunkName("elements-a1b2c3.js"));
    assert.ok(!pack.isStableChunkName("chunk-abcdef12.js"));
    assert.ok(pack.isStableChunkName("elements-chunk-bpmn-canvas.js"));
    assert.ok(pack.isStableChunkName("elements-lib-dist-2.js"));
    const onDisk = readdirSync(join(dist, "pack")).sort();
    for (const file of onDisk) {
      if (!file.endsWith(".js")) continue;
      const source = readPack(file).toString("utf8");
      // Comments document the guard itself; scan code only.
      const code = source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
      assert.ok(!/[-.]([0-9a-f]{6,}|[0-9a-z]{8})\.js/.test(code), file);
      assert.ok(!/from\s+["']react/.test(code), `${file} imports React`);
      assert.ok(!/preact\/compat/.test(code), `${file} imports compat`);
      assert.ok(!/sourceMappingURL=/.test(code), `${file} carries a map`);
      assert.ok(!/(["'])\.\.?\//.test(code), `${file} keeps a relative specifier`);
    }
  });

  it("maps every trusted lazy import to a stable pack-local file", () => {
    const manifest = JSON.parse(readPack("pack-manifest.json").toString("utf8"));
    for (const [source, local] of Object.entries(pack.PACK_LOCAL_CHUNKS)) {
      assert.ok(source.startsWith("dist/browser/"), source);
      assert.ok(pack.isStableChunkName(local), local);
      readPack(local);
      assert.equal(manifest.imports[source], local);
    }
    // Curated lazy members: upstream stem -> stable file -> logical specifier.
    for (const [stem, stable] of Object.entries(pack.PACK_ELEMENT_CHUNKS)) {
      const logical = stable.replace(/\.js$/, "");
      assert.equal(manifest.imports[logical], stable, stem);
      const upstream = Object.keys(manifest.imports).find(
        (key) => key.startsWith("dist/browser/chunks/") && manifest.imports[key] === stable,
      );
      assert.ok(upstream !== undefined && upstream.includes(stem), `${stem} keeps its upstream trace`);
      readPack(stable);
    }
    // Every generated chunk mapping resolves to a staged file.
    for (const [specifier, local] of Object.entries(manifest.imports)) {
      if (specifier.startsWith("dist/browser/chunks/")) readPack(local);
      if (specifier.startsWith("elements-lib-")) readPack(local);
    }
  });

  it("emits JCS pack.json and a verifiable per-file manifest", () => {
    const raw = readPack("pack.json");
    assert.deepEqual(canonicalJson(JSON.parse(raw.toString("utf8"))), raw);
    const manifest = JSON.parse(readPack("pack-manifest.json").toString("utf8"));
    for (const entry of manifest.files) {
      assert.equal(sha(readPack(entry.path)), entry.sha256);
    }
    const visibility = JSON.parse(raw.toString("utf8")).visibility;
    assert.equal(visibility, "private");
  });

  it("pins one shared Preact/signals/htm instance", () => {
    assert.equal(kitIdentity.PACK_JSON.toolPins.preact, "10.29.8");
    assert.equal(kitIdentity.PACK_JSON.toolPins["@preact/signals"], "2.11.4");
    assert.equal(kitIdentity.PACK_JSON.toolPins.htm, "3.1.1");
    const map = JSON.parse(readPack("pack-manifest.json").toString("utf8")).imports;
    assert.equal(map["preact"], "preact.js");
    assert.equal(map["preact/jsx-runtime"], "jsx-runtime.js");
    assert.equal(map["@preact/signals"], "signals.js");
    assert.equal(map["htm"], "htm.js");
    const preactTargets = Object.values(map).filter((path) => path === "preact.js");
    assert.equal(preactTargets.length, 1);
    readPack("jsx-runtime.js");
  });

  it("exposes the admitted exports and no React", () => {
    assert.deepEqual(kitIdentity.PACK_JSON.exports["@sentropic/design-system-preact"], ["Badge", "Button", "DataTable", "KpiCard"]);
    assert.deepEqual(kitIdentity.PACK_JSON.exports["@sentropic/dataviz-preact"], ["ScoreCard", "createDashboardStore"]);
    const ds = readPack("ds-preact.js").toString("utf8");
    // Real DS output: the class names the real components render.
    assert.ok(ds.includes("st-button") && ds.includes("st-badge"), "real Button/Badge markup");
    assert.ok(ds.includes("st-kpiCard") && ds.includes("st-dataTable"), "real KpiCard/DataTable markup");
    assert.ok(ds.includes("st-badge--${shape}"), "real Badge shape/size API, not the tone-only reimplementation");
    assert.ok(!ds.includes("data-bar"), "no reimplemented chart markup in the DS module");
    const dataviz = readPack("dataviz-preact.js").toString("utf8");
    assert.ok(dataviz.includes("ScoreCard") && dataviz.includes("createDashboardStore"), "real dataviz names");
    assert.ok(
      dataviz.includes('@sentropic/design-system-preact"') || dataviz.includes("@sentropic/design-system-preact'"),
      "ScoreCard renders through the real DS pack module",
    );
    const elements = readPack("elements.js").toString("utf8");
    assert.ok(elements.includes("st-bar-chart"), "real st-bar-chart registration");
    assert.ok(elements.includes("st-element__root"), "real element root markup");
    assert.ok(!elements.includes("data-bar"), "no reimplemented bar markup in the closure");
    const styles = readPack("ds-styles.css").toString("utf8");
    const shipped = readFileSync(join(root, "..", "components-react", "src", "styles.css"), "utf8");
    assert.equal(styles, shipped);
    assert.ok(styles.includes(".st-button") && styles.includes(".st-badge"));
  });

  it("loads every engine chunk lazily through dynamic import only", () => {
    const entry = readPack("elements.js").toString("utf8");
    for (const stable of Object.values(pack.PACK_ELEMENT_CHUNKS)) {
      const logical = stable.replace(/\.js$/, "");
      assert.ok(entry.includes(`import("${logical}")`), `${logical} loads dynamically`);
    }
    const code = entry
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
    const staticRefs = [...code.matchAll(/(?:from\s*["']|import\s*["'])([^"']+)["']/g)].map((m) => m[1]);
    for (const specifier of staticRefs) {
      assert.ok(!specifier.startsWith("elements-chunk-") && !specifier.startsWith("elements-lib-"), `no static chunk import: ${specifier}`);
    }
  });

  it("keeps test introspection out of the shipped bootstrap", () => {
    const shipped = readFileSync(join(dist, "frame-bootstrap.js"), "utf8");
    assert.ok(!shipped.includes("inspect-"), "production bootstrap carries no inspect-* ops");
    const test = readFileSync(join(dist, "frame-bootstrap-test.js"), "utf8");
    assert.ok(test.includes("inspect-query"), "test bootstrap carries the inspect ops");
  });
});

describe("authenticated delivery", () => {
  const sessions = new Map([["token-a", { allowedDigests: ["digest-a"], principal: "editeur", tenant: "tenant-a" }]]);
  const load = (digest, file) => (digest === "digest-a" && file === "pack.json" ? new Uint8Array([1]) : undefined);
  const base = { digest: "digest-a", file: "pack.json", host: "a.test", origin: undefined, tenant: "tenant-a", token: "token-a" };

  it("authorizes the same-origin session read", () => {
    const verdict = assetRoute.authorizePackRead(base, sessions, load);
    assert.equal(verdict.status, 200);
    assert.ok(verdict.body instanceof Uint8Array);
  });

  it("denies anonymous, wrong-tenant, unknown-digest and cross-origin reads with zero bytes", () => {
    assert.equal(assetRoute.authorizePackRead({ ...base, token: undefined }, sessions, load).status, 401);
    assert.equal(assetRoute.authorizePackRead({ ...base, token: "nope" }, sessions, load).status, 401);
    assert.equal(assetRoute.authorizePackRead({ ...base, tenant: "tenant-b" }, sessions, load).status, 403);
    assert.equal(assetRoute.authorizePackRead({ ...base, digest: "digest-x" }, sessions, load).status, 403);
    assert.equal(
      assetRoute.authorizePackRead({ ...base, host: "a.test", origin: "http://evil.test" }, sessions, load).status,
      403,
    );
    for (const verdict of [
      assetRoute.authorizePackRead({ ...base, token: undefined }, sessions, load),
      assetRoute.authorizePackRead({ ...base, tenant: "tenant-b" }, sessions, load),
    ]) {
      assert.equal(verdict.body, undefined);
    }
  });

  it("denies opaque-origin reads with zero bytes", () => {
    // Sandboxed iframes send `Origin: null`: an opaque origin never matches
    // the serving host, even with a known digest and valid credentials.
    const verdict = assetRoute.authorizePackRead({ ...base, host: "a.test", origin: "null" }, sessions, load);
    assert.equal(verdict.status, 403);
    assert.equal(verdict.body, undefined);
  });

  it("sends private headers and never a CORS allowance", () => {
    const headers = pack.packResponseHeaders();
    pack.assertPrivateHeaders(headers);
    pack.assertPrivateHeaders(assetRoute.packReadHeaders());
    assert.throws(() => pack.assertPrivateHeaders({ ...headers, "Access-Control-Allow-Origin": "*" }), /omit/);
    assert.throws(() => pack.assertPrivateHeaders({ ...headers, "Cache-Control": "public" }), /private, no-store/);
    assert.throws(
      () => pack.assertPrivateHeaders({ ...headers, "Cross-Origin-Resource-Policy": "cross-origin" }),
      /same-origin/,
    );
  });

  it("keeps private bytes out of public trees", () => {
    assert.ok(pack.isPublicOutputPath("dist/pack/preact.js"));
    assert.ok(pack.isPublicOutputPath("dist/pack/elements-chunk-bpmn-canvas.js"));
    assert.ok(pack.isPublicOutputPath("dist/public/pack.tgz"));
    assert.ok(pack.isPublicOutputPath("dist/.runtime/preact.js"));
    assert.ok(!pack.isPublicOutputPath("dist/worker.js"));
    assert.ok(!pack.isPublicOutputPath("preview/editor.js"));
  });

  it("serves only the public dist closure on origin B", async () => {
    const servers = await import("../scripts/preview-servers.mjs");
    for (const testHooks of [false, true]) {
      const files = new Set(servers.publicDistFiles(testHooks));
      for (const root of ["controller.js", "codec.js", "worker.js", "frame.js", "frame-bootstrap.js"]) {
        assert.ok(files.has(root), `${root} public (testHooks=${String(testHooks)})`);
      }
      // Load-bearing chain members, never pack bytes.
      for (const member of ["session.js", "admission.js", "acorn.mjs"]) {
        assert.ok(files.has(member), `${member} public (testHooks=${String(testHooks)})`);
      }
      for (const hidden of ["index.js", "fixture.js", "asset-route.js", "pack.js"]) {
        assert.ok(!files.has(hidden), `${hidden} hidden (testHooks=${String(testHooks)})`);
      }
      assert.equal(files.has("frame-bootstrap-test.js"), testHooks);
    }
  });

  it("detects a tampered pack file", () => {
    const manifest = JSON.parse(readPack("pack-manifest.json").toString("utf8"));
    const entry = manifest.files.find((item) => item.path === "ds-preact.js");
    const tampered = Buffer.from(readPack("ds-preact.js"));
    tampered[10] ^= 1;
    assert.notEqual(sha(tampered), entry.sha256);
  });
});

describe("two origins and sessions", () => {
  it("binds fresh nonces and drops stale mounts", () => {
    const first = session.freshNonce();
    const second = session.freshNonce();
    assert.equal(first.length, 32);
    assert.notEqual(first, second);
    const current = { digest: "d", epoch: 2, nonce: first };
    assert.ok(session.isFreshSession({ digest: "d", epoch: 2, nonce: first }, current));
    assert.ok(!session.isFreshSession({ digest: "d", epoch: 1, nonce: first }, current));
    assert.ok(!session.isFreshSession({ digest: "other", epoch: 2, nonce: first }, current));
    assert.ok(session.isStaleMount(1, 2));
    assert.ok(!session.isStaleMount(2, 2));
    assert.ok(session.isBarePortTransfer({ kind: "frame-bind", nonce: first }));
    assert.ok(!session.isBarePortTransfer({ code: new Uint8Array([1]), kind: "frame-bind", nonce: first }));
    assert.ok(session.isExpectedSource(["w"], "w"));
    assert.ok(!session.isExpectedSource(["w"], "rogue"));
  });

  it("refuses stale controller mounts and keeps the latest edit", () => {
    const current = { digest: "d", epoch: 3, nonce: "n" };
    const stale = {
      code: new Uint8Array([1]),
      id: 1,
      inputKey: "0".repeat(64),
      outputDigest: "0".repeat(64),
      profileId: "preact-htm.v1",
      session: { digest: "d", epoch: 2, nonce: "n" },
    };
    assert.equal(controller.verifyMount(stale, current).code, "stale-session");
    assert.equal(controller.verifyMount({ ...stale, session: { ...stale.session, digest: "other" } }, current).code, "digest-mismatch");
    assert.ok(controller.isStaleReply(4, 5));
    assert.ok(!controller.isStaleReply(5, 5));
    assert.ok(controller.isBoundParent("w", "w", "http://a", "http://a"));
    assert.ok(!controller.isBoundParent("rogue", "w", "http://a", "http://a"));
    assert.ok(!controller.isBoundParent("w", "w", "http://evil", "http://a"));
  });

  it("drives the controller session lifecycle", () => {
    const posted = [];
    const ctl = new controller.PreviewController(
      {
        postToFrame: (message) => posted.push(message),
        postToParent: () => {},
        revokeFrameUrls: () => {},
        terminateWorker: () => {},
      },
      "nonce-0",
    );
    ctl.noteSent(7);
    assert.ok(ctl.dropStaleReply(6));
    const good = {
      code: new Uint8Array([9]),
      id: 7,
      inputKey: "1".repeat(64),
      outputDigest: "2".repeat(64),
      profileId: "preact-htm.v1",
      session: ctl.currentSession("d"),
    };
    assert.equal(ctl.checkMount(good).code, "ok");
    ctl.replaceSession("nonce-1");
    assert.equal(ctl.checkMount(good).code, "stale-session");
    assert.deepEqual(posted[0], { epoch: 0, op: "dispose", v: 1 });
  });

  it("guards the frame mount and port transfer", () => {
    const current = { digest: "d", epoch: 1, nonce: "n" };
    const mount = {
      code: new TextEncoder().encode("export default 1\n"),
      id: 2,
      inputKey: "1".repeat(64),
      outputDigest: "2".repeat(64),
      profileId: "preact-htm.v1",
      session: { digest: "d", epoch: 1, nonce: "n" },
    };
    assert.equal(frame.verifyFrameMount(mount, current), undefined);
    assert.equal(frame.verifyFrameMount({ ...mount, session: { ...mount.session, epoch: 0 } }, current), "stale-session");
    assert.equal(frame.verifyFrameMount({ ...mount, session: { ...mount.session, digest: "other" } }, current), "digest-mismatch");
    assert.equal(frame.verifyBareTransfer({ kind: "frame-bind", nonce: "n" }), undefined);
    assert.equal(frame.verifyBareTransfer({ kind: "frame-bind" }), "invalid-request");
  });

  it("provisions and disposes frame object URLs", () => {
    const created = [];
    const revoked = [];
    const host = new frame.FrameHost({
      createObjectUrl: (bytes, mime) => {
        created.push(mime);
        return `blob:${created.length}`;
      },
      installImportMap: () => {},
      importModule: async () => ({}),
      revokeObjectUrl: (url) => revoked.push(url),
    });
    host.provision(
      { digest: "d", epoch: 1, nonce: "n" },
      { "elements.js": new Uint8Array([1]) },
      { "dist/browser/elements.js": "elements.js" },
    );
    assert.equal(host.packUrl("elements.js"), "blob:1");
    host.trackIsland("blob:island");
    host.disposeSession();
    assert.deepEqual(revoked.sort(), ["blob:1", "blob:island"].sort());
  });
});

describe("static frame policy", () => {
  it("confines the child and its ancestors to the A/B chain", () => {
    const meta = pack.framePolicyMeta("nonce-1", "http://127.0.0.1:1 http://localhost:2");
    assert.ok(meta.includes("connect-src 'none'"));
    assert.ok(meta.includes("object-src 'none'"));
    assert.ok(meta.includes("form-action 'none'"));
    assert.ok(meta.includes("frame-ancestors http://127.0.0.1:1 http://localhost:2"));
  });

  it("keeps the public bootstrap free of private bytes", () => {
    for (const page of ["preview/frame.html", "preview/controller.html", "preview/editor.html"]) {
      const body = readFileSync(join(root, page), "utf8");
      assert.ok(body.length < 4000, page);
      assert.ok(!body.includes("pack-manifest"), page);
      assert.ok(!body.includes("st-bar-chart"), page);
    }
    const bootstrap = readFileSync(join(dist, "frame-bootstrap.js"), "utf8");
    assert.ok(!bootstrap.includes("dist/pack/"), "bootstrap reads no public pack path");
  });
});
