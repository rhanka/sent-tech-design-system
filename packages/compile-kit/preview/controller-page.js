// Origin-B preview wiring. Binds origin A (exact origin, parent window,
// fresh nonce, port), verifies the forwarded pack bytes against the expected
// manifest and digest, provisions the opaque child, owns one module worker
// reused across edits, and mounts verified island bytes. Private bytes never
// touch the publicly readable bootstrap: controller.html carries none.

import { PreviewController, isBoundParent, verifyMount } from "/dist/controller.js";
import { frameFiles, sha256Hex } from "/dist/codec.js";

const statusEl = document.getElementById("status");
const expectDigest = new URL(location.href).searchParams.get("expect") ?? "";
// The editor that framed this controller tells B which origin to bind: A
// fills expectA when it serves editor.html, so B pins the exact A origin
// instead of trusting the first window that posts.
const expectAOrigin = new URL(location.href).searchParams.get("expectA") ?? "";

let pinnedAOrigin = "";
let pinnedAWindow = null;
let portToA = null;
let sessionNonce = "";
let provisioned = null;
let portToFrame = null;
let frameNonce = "";
let worker = null;
let workerCount = 0;
const controller = new PreviewController(
  {
    postToParent: (message) => portToA?.postMessage(message),
    postToFrame: (message) => portToFrame?.postMessage(message),
    revokeFrameUrls: () => {},
    terminateWorker: () => worker?.terminate(),
  },
  "boot",
);
const editWaiters = new Map();

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function spawnWorker() {
  worker?.terminate();
  worker = new Worker("/dist/worker.js", { type: "module" });
  workerCount += 1;
  worker.addEventListener("message", (event) => {
    const reply = event.data;
    if (controller.dropStaleReply(reply?.id ?? 0)) return;
    const waiter = editWaiters.get(reply?.id);
    if (waiter) {
      editWaiters.delete(reply.id);
      waiter(reply);
    }
  });
}

function childWindow() {
  return document.getElementById("child").contentWindow;
}

async function verifyPack(digest, files, manifest) {
  const entries = Object.entries(files)
    .map(([path, bytes]) => [path, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const entry of manifest.files) {
    const found = entries.find(([path]) => path === entry.path);
    if (!found) return `missing ${entry.path}`;
    const hash = await sha256Hex(found[1]);
    if (hash !== entry.sha256) return `tampered ${entry.path}`;
  }
  const framed = frameFiles(entries);
  const closure = await sha256Hex(framed);
  if (closure !== digest || digest !== expectDigest) return "digest-mismatch";
  return undefined;
}

async function provisionFrame(files, digest, epoch) {
  const child = childWindow();
  if (!child) throw new Error("child frame missing");
  // The child announces one bare transfer (nonce plus port, no pack or
  // source bytes) over the wildcard target; B answers on the port itself.
  // The listener attaches first, then the child (re)loads, so an early
  // bootstrap announcement can never slip past the bind.
  const transfer = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("frame bind timeout")), 10000);
    const listener = (event) => {
      const message = event.data;
      if (message?.kind !== "frame-bind" || event.source !== child) return;
      if (message?.code !== undefined || message?.pack !== undefined || message?.source !== undefined) return;
      if (typeof message?.nonce !== "string" || event.ports.length === 0) return;
      window.removeEventListener("message", listener);
      clearTimeout(timer);
      resolve({ nonce: message.nonce, port: event.ports[0] });
    };
    window.addEventListener("message", listener);
    document.getElementById("child").src = `/frame.html?bind=${Date.now()}`;
  });
  void child;
  frameNonce = transfer.nonce;
  portToFrame = transfer.port;
  portToFrame.addEventListener("message", onFrameMessage);
  portToFrame.start();
  portToFrame.postMessage({ kind: "frame-bound", nonce: frameNonce, v: 1 });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("frame ready timeout")), 10000);
    const listener = (event) => {
      if (event.data?.kind === "frame-ready" && event.data?.nonce === frameNonce) {
        clearTimeout(timer);
        portToFrame.removeEventListener("message", listener);
        resolve();
      }
    };
    portToFrame.addEventListener("message", listener);
  });
  const manifest = provisioned.manifest;
  portToFrame.postMessage({
    digest,
    epoch,
    files,
    imports: manifest.imports,
    kind: "frame-provision",
    nonce: frameNonce,
    v: 1,
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("provision ack timeout")), 10000);
    const listener = (event) => {
      if (event.data?.kind === "frame-provisioned" && event.data?.nonce === frameNonce) {
        clearTimeout(timer);
        portToFrame.removeEventListener("message", listener);
        resolve();
      }
    };
    portToFrame.addEventListener("message", listener);
  });
}

function onFrameMessage(event) {
  const message = event.data;
  if (message?.op === "mounted" || message?.op === "mountError") {
    const waiter = editWaiters.get(message.id);
    if (waiter) {
      editWaiters.delete(message.id);
      waiter({ mount: message });
    }
    return;
  }
  if (message?.op === "inspect-result") {
    const waiter = editWaiters.get(`inspect-${message.id}`);
    if (waiter) {
      editWaiters.delete(`inspect-${message.id}`);
      waiter(message);
    }
    return;
  }
  if (message?.op === "intent") {
    portToA?.postMessage({ detail: message.detail, kind: "intent", v: 1 });
  }
}

let inspectId = 1;

async function forwardInspect(payload) {
  const queryId = inspectId;
  inspectId += 1;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("inspect timeout")), 10000);
    editWaiters.set(`inspect-${queryId}`, (message) => {
      clearTimeout(timer);
      resolve(message);
    });
    portToFrame.postMessage({ ...payload, queryId, v: 1 });
  });
}

async function onIslandEdit(message) {
  const compileReply = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("worker timeout")), 15000);
    editWaiters.set(message.id, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
    controller.noteSent(message.id);
    worker.postMessage({ id: message.id, op: "compile", request: { profileId: message.profileId, source: message.source }, v: 1 });
  }).catch((error) => ({ error: String(error) }));
  if (compileReply?.error) {
    portToA?.postMessage({ id: message.id, kind: "island-result", status: "error", v: 1 });
    return;
  }
  if (controller.dropStaleReply(compileReply.id)) return;
  const result = compileReply.result;
  if (result?.status !== "ok") {
    portToA?.postMessage({ diagnostics: result.diagnostics, id: message.id, kind: "island-result", status: "refused", v: 1 });
    return;
  }
  const mount = {
    code: result.code,
    css: result.css,
    id: message.id,
    inputKey: result.inputKey,
    outputDigest: result.outputDigest,
    profileId: message.profileId,
    props: message.props,
    session: controller.currentSession(provisioned.digest),
  };
  // The child binds its own window plus a fresh nonce/port: the mount it
  // receives carries the frame session (real pack digest and controller
  // epoch), not the A/B session.
  const frameMount = { ...mount, session: { ...controller.currentSession(provisioned.digest), nonce: frameNonce } };
  const verdict = verifyMount(mount, controller.currentSession(provisioned.digest));
  if (!verdict.ok) {
    portToA?.postMessage({ code: verdict.code, id: message.id, kind: "island-result", status: "refused", v: 1 });
    return;
  }
  const mounted = await new Promise((resolve) => {
    editWaiters.set(message.id, resolve);
    portToFrame.postMessage({ ...frameMount, op: "mount", v: 1 });
  });
  controller.noteMounted(message.id);
  if (mounted?.mount?.op === "mounted") {
    portToA?.postMessage({ id: message.id, inputKey: result.inputKey, kind: "island-result", outputDigest: result.outputDigest, status: "ok", v: 1 });
  } else {
    portToA?.postMessage({ code: mounted?.mount?.code ?? "mount-failed", id: message.id, kind: "island-result", status: "refused", v: 1 });
  }
}

window.addEventListener("message", async (event) => {
  const message = event.data;
  // First contact: bind one parent window and pin its origin, which must be
  // the origin the editor configured when it framed this controller.
  if (message?.kind === "preview-bind") {
    if (portToA !== null) return;
    if (!isBoundParent(event.source, window.parent, event.origin, expectAOrigin)) return;
    if (event.ports.length === 0) return;
    if (typeof message.nonce !== "string" || message.nonce.length !== 32) return;
    pinnedAOrigin = event.origin;
    pinnedAWindow = event.source;
    sessionNonce = message.nonce;
    portToA = event.ports[0];
    portToA.addEventListener("message", onBoundMessage);
    portToA.start();
    portToA.postMessage({ kind: "preview-bound", nonce: sessionNonce, v: 1 });
    setStatus("bound");
    return;
  }
  // Unexpected handshaking window: no source, no port, no bytes. Ignore.
});

async function onBoundMessage(event) {
  const message = event.data;
  if (message?.kind === "pack") {
    if (message.nonce !== sessionNonce) {
      portToA?.postMessage({ code: "stale-session", kind: "pack-refused", v: 1 });
      return;
    }
    const manifest = JSON.parse(new TextDecoder().decode(message.files["pack-manifest.json"]));
    const problem = await verifyPack(message.digest, message.files, manifest);
    if (problem !== undefined) {
      portToA?.postMessage({ code: "tampered-pack", kind: "pack-refused", v: 1 });
      setStatus(`refused ${problem}`);
      return;
    }
    provisioned = { digest: message.digest, files: message.files, manifest };
    spawnWorker();
    try {
      await provisionFrame(message.files, message.digest, controller.currentSession(message.digest).epoch);
      portToA?.postMessage({ kind: "pack-accepted", v: 1 });
      setStatus("provisioned");
    } catch (error) {
      portToA?.postMessage({ code: "frame-failed", kind: "pack-refused", v: 1 });
      setStatus(`frame failed: ${error instanceof Error ? error.message : error}`);
    }
    return;
  }
  if (message?.kind === "island-edit") {
    if (message.nonce !== undefined && message.nonce !== sessionNonce) return;
    await onIslandEdit(message);
    return;
  }
  if (message?.kind === "session-replace") {
    controller.replaceSession(message.nonce ?? sessionNonce);
    portToFrame?.close();
    portToFrame = null;
    provisioned = null;
    setStatus("session replaced");
    return;
  }
  if (message?.kind === "island-dispose") {
    portToFrame?.postMessage({ op: "dispose", v: 1 });
    portToA?.postMessage({ kind: "island-disposed", v: 1 });
    return;
  }
  if (message?.kind === "check-stale") {
    portToA?.postMessage({ kind: "check-stale-result", result: window.__controller.checkStaleMount(), v: 1 });
    return;
  }
  if (message?.kind === "check-tamper") {
    portToA?.postMessage({ kind: "check-tamper-result", result: await window.__controller.checkTamper(), v: 1 });
    return;
  }
  if (message?.kind === "check-workers") {
    portToA?.postMessage({ kind: "check-workers-result", result: window.__controller.workerCount(), v: 1 });
    return;
  }
  if (typeof message?.kind === "string" && message.kind.startsWith("inspect-")) {
    try {
      const result = await forwardInspect({ elementId: message.elementId, envelope: message.envelope, op: message.kind, selector: message.selector });
      portToA?.postMessage({ kind: `${message.kind}-result`, result, v: 1 });
    } catch (error) {
      portToA?.postMessage({ error: String(error), kind: `${message.kind}-result`, v: 1 });
    }
  }
}

// No private bytes here: readiness carries nothing but the signal, posted
// to the configured A origin only (never '*').
if (expectAOrigin !== "") window.parent.postMessage({ kind: "controller-ready", v: 1 }, expectAOrigin);

window.__controller = {
  get expectDigest() {
    return expectDigest;
  },
  workerCount() {
    return workerCount;
  },
  checkStaleMount() {
    if (!provisioned) return "no-session";
    const stale = {
      code: new Uint8Array([1]),
      id: 1,
      inputKey: "0".repeat(64),
      outputDigest: "0".repeat(64),
      profileId: "preact-htm.v1",
      session: { digest: provisioned.digest, epoch: -1, nonce: sessionNonce },
    };
    return verifyMount(stale, controller.currentSession(provisioned.digest)).code;
  },
  async checkTamper() {
    if (!provisioned) return "no-session";
    const files = {};
    for (const [path, bytes] of Object.entries(provisioned.files)) {
      const copy = new Uint8Array(bytes);
      if (path === "ds-preact.js") copy[10] ^= 1;
      files[path] = copy;
    }
    const problem = await verifyPack(provisioned.digest, files, provisioned.manifest);
    return problem ?? "clean";
  },
};
