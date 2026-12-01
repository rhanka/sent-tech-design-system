// Origin-A preview harness (tenant-owned editor shape). Reads the private
// pack through its own same-origin authenticated asset route, binds the
// trusted controller on origin B (exact origin, window, fresh nonce, port),
// forwards verified pack bytes over the bound port, and drives island edits.
// Session cookies and grants never leave A.

const statusEl = document.getElementById("status");

let session = { token: "", tenant: "" };
let digest = "";
let files = {};
let portToB = null;
let nonce = "";
let nextId = 1;
const pending = new Map();

function hex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomNonce() {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

function frameWindow() {
  return document.getElementById("preview").contentWindow;
}

let controllerReady = false;
let readyOrigin = "";
window.addEventListener("message", (event) => {
  if (event.data?.kind === "controller-ready" && event.source === frameWindow()) {
    readyOrigin = event.origin;
    controllerReady = true;
  }
});

async function fetchPack() {
  const manifestRes = await fetch(`/pack/${digest}/pack-manifest.json`, {
    headers: { Authorization: `Bearer ${session.token}`, "X-Tenant": session.tenant },
  });
  if (!manifestRes.ok) throw new Error(`pack manifest denied: ${manifestRes.status}`);
  const manifestBytes = new Uint8Array(await manifestRes.arrayBuffer());
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  const loaded = { "pack-manifest.json": manifestBytes };
  for (const entry of manifest.files) {
    const res = await fetch(`/pack/${digest}/${entry.path}`, {
      headers: { Authorization: `Bearer ${session.token}`, "X-Tenant": session.tenant },
    });
    if (!res.ok) throw new Error(`pack file denied: ${entry.path} ${res.status}`);
    loaded[entry.path] = new Uint8Array(await res.arrayBuffer());
  }
  files = loaded;
  return manifest;
}

window.__editor = {
  async start(options) {
    session = { token: options.token, tenant: options.tenant };
    digest = options.digest;
    const manifest = await fetchPack();
    if (statusEl) statusEl.textContent = "pack loaded";
    return { files: Object.keys(files).length, manifest };
  },

  async bind(bOrigin) {
    const target = document.getElementById("preview").contentWindow;
    if (!target) throw new Error("controller frame missing");
    if (!controllerReady) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("controller ready timeout")), 10000);
        const tick = () => {
          if (controllerReady) {
            clearTimeout(timer);
            resolve();
          } else {
            setTimeout(tick, 50);
          }
        };
        tick();
      });
    }
    // The ready signal carries no bytes, so the origin check happens here:
    // A proceeds only with the controller at the expected origin.
    if (readyOrigin !== bOrigin) throw new Error(`controller origin mismatch: ${readyOrigin}`);
    nonce = randomNonce();
    const channel = new MessageChannel();
    portToB = channel.port1;
    portToB.addEventListener("message", (event) => {
      const message = event.data;
      if (message?.kind === "island-result" && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
      if (message?.kind === "intent") {
        window.__intents = [...(window.__intents ?? []), message.detail];
      }
    });
    portToB.start();
    target.postMessage({ v: 1, kind: "preview-bind", nonce }, bOrigin, [channel.port2]);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("bind timeout")), 10000);
      const listener = (event) => {
        if (event.data?.kind === "preview-bound" && event.data?.nonce === nonce) {
          clearTimeout(timer);
          portToB.removeEventListener("message", listener);
          resolve();
        }
      };
      portToB.addEventListener("message", listener);
    });
    portToB.postMessage({ v: 1, digest, files, kind: "pack", nonce });
    const accepted = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("pack verdict timeout")), 10000);
      const listener = (event) => {
        if (event.data?.kind === "pack-accepted" || event.data?.kind === "pack-refused") {
          clearTimeout(timer);
          portToB.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      portToB.addEventListener("message", listener);
    });
    if (accepted.kind !== "pack-accepted") throw new Error(`pack refused: ${accepted.code ?? "?"}`);
    if (statusEl) statusEl.textContent = "bound";
    return accepted;
  },

  async edit({ props, source, profileId = "preact-htm.v1" }) {
    const id = nextId;
    nextId += 1;
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`edit timeout ${id}`)), 20000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      portToB.postMessage({ v: 1, id, kind: "island-edit", profileId, props, source });
    });
    return reply;
  },

  async controllerHook(kind) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`hook timeout ${kind}`)), 15000);
      const listener = (event) => {
        if (event.data?.kind === `${kind}-result`) {
          clearTimeout(timer);
          portToB.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      portToB.addEventListener("message", listener);
      portToB.postMessage({ v: 1, kind });
    });
  },

  async unmount() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("unmount timeout")), 15000);
      const listener = (event) => {
        if (event.data?.kind === "island-disposed") {
          clearTimeout(timer);
          portToB.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      portToB.addEventListener("message", listener);
      portToB.postMessage({ v: 1, kind: "island-dispose" });
    });
  },

  async dispose() {
    portToB?.postMessage({ v: 1, kind: "session-replace", nonce: randomNonce() });
  },

  async inspect(kind, payload = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`inspect timeout ${kind}`)), 15000);
      const listener = (event) => {
        if (event.data?.kind === `${kind}-result`) {
          clearTimeout(timer);
          portToB.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      portToB.addEventListener("message", listener);
      portToB.postMessage({ v: 1, kind, ...payload });
    });
  },

  intents() {
    return window.__intents ?? [];
  },
};
