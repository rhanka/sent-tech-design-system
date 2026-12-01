// Opaque child bootstrap entry (L1b). Loaded by the static frame document
// with a session nonce. Completes the opaque-child port handshake during
// bootstrap before running island code, provisions Blob URLs plus one
// nonce-authorized import map from verified bytes, loads Elements once per
// frame, mounts/unmounts islands, applies envelope properties, awaits ready,
// and converts element events to typed intents.
//
// Test-only introspection (inspect-*) ships only in the test bootstrap
// variant built with __CK_TEST_HOOKS__ true; the production bundle compiled
// with the flag false contains no inspect code at all.

declare const __CK_TEST_HOOKS__: boolean;

import { FrameHost, verifyFrameMount } from "./frame.js";
import type { FrameMount } from "./frame.js";

// Closed-shape copy of the pack intent validator. The bootstrap must not
// import pack modules: B serves this file publicly, and private pack bytes
// never travel over a public route. The child enforces the same shape again
// from the provisioned closure before dispatching.
function isIntentDetail(value: unknown): value is {
  event: "intent";
  name: "select" | "choose-option";
  target: string;
  context: Record<string, unknown>;
} {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record["event"] === "intent" &&
    (record["name"] === "select" || record["name"] === "choose-option") &&
    typeof record["target"] === "string" &&
    typeof record["context"] === "object" &&
    record["context"] !== null
  );
}

interface Provision {
  files: Record<string, Uint8Array>;
  imports: Record<string, string>;
}

let boundPort: MessagePort | undefined;
const host = new FrameHost({
  createObjectUrl: (bytes: Uint8Array, mime: string): string => URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })),
  revokeObjectUrl: (url: string): void => URL.revokeObjectURL(url),
  installImportMap: installImportMapOnce,
  importModule: importModuleTracked,
});

function installImportMapOnce(nonce: string, map: Record<string, string>): void {
  const existing = document.querySelector('script[type="importmap"]');
  if (existing !== null) throw new Error("import map already installed");
  // The import map authorization must match the document CSP, which carries
  // the per-request server nonce on this bootstrap script tag. The session
  // nonce only scopes the port binding and is the fallback here.
  const own = document.querySelector('script[src$="/dist/frame-bootstrap.js"]') as HTMLScriptElement | null;
  const cspNonce = own?.nonce ?? own?.getAttribute("nonce") ?? "";
  const tag = document.createElement("script");
  tag.setAttribute("type", "importmap");
  tag.setAttribute("nonce", cspNonce === "" ? nonce : cspNonce);
  tag.textContent = JSON.stringify({ imports: map });
  document.head.append(tag);
}

function importModuleTracked(url: string): Promise<unknown> {
  host.noteImport(url);
  return import(/* @vite-ignore */ url);
}

let sessionNonce = "";
let sessionEpoch = -1;
let provisionedDigest = "";
let elementsLoads = 0;
let container: HTMLElement | undefined;
let mountedId = 0;

function mountNode(): HTMLElement {
  if (container === undefined) {
    container = document.getElementById("island") as HTMLElement | null ?? document.body;
  }
  return container;
}

function fail(id: number, code: string, message: string): void {
  boundPort?.postMessage({ v: 1, id, op: "mountError", code, diagnostic: { code, message, path: "Island.mjs" } });
}

async function onMount(mount: FrameMount): Promise<void> {
  const problem = verifyFrameMount(mount, { digest: provisionedDigest, epoch: sessionEpoch, nonce: sessionNonce });
  if (problem !== undefined) {
    fail(mount.id, problem, `frame refused mount ${String(mount.id)}: ${problem}`);
    return;
  }
  try {
    if (!host.loaded) {
      const entryUrl = host.packUrl("elements.js");
      if (entryUrl === undefined) throw new Error("pack entry missing");
      await importModuleTracked(entryUrl);
      host.markElementsLoaded();
      elementsLoads += 1;
    }
    const islandUrl = host.stageIsland(mount.code);
    const island = (await importModuleTracked(islandUrl)) as {
      default?: (props?: Record<string, unknown>) => unknown;
    };
    if (typeof island.default !== "function") throw new Error("island has no default component");
    const preactUrl = host.packUrl("preact.js");
    if (preactUrl === undefined) throw new Error("preact missing");
    const preact = (await importModuleTracked(preactUrl)) as {
      h: (...args: unknown[]) => unknown;
      render: (node: unknown, parent: unknown) => void;
    };
    preact.render(preact.h(island.default as (...args: unknown[]) => unknown, mount.props ?? {}), mountNode());
    mountedId = mount.id;
    const envelopes = (mount.props?.["envelopes"] as Record<string, unknown> | undefined) ?? {};
    for (const [id, envelope] of Object.entries(envelopes)) {
      const element = document.getElementById(id) as (HTMLElement & { envelope?: unknown; ready?: Promise<void> }) | null;
      if (element !== null && "envelope" in element) {
        element.envelope = envelope;
        await element.ready;
      }
    }
    boundPort?.postMessage({ v: 1, id: mount.id, op: "mounted" });
  } catch (error) {
    fail(mount.id, "mount-failed", error instanceof Error ? error.message : "mount failed");
  }
}

function onDispose(): void {
  try {
    const node = mountNode();
    node.innerHTML = "";
  } catch {
    /* opaque child teardown is best-effort */
  }
  mountedId = 0;
}

interface PortMessage extends Partial<FrameMount> {
  op?: string;
  kind?: string;
  nonce?: unknown;
  queryId?: unknown;
  selector?: unknown;
  elementId?: unknown;
  envelope?: unknown;
}

const ELEMENT_TAGS = ["st-bar-chart", "st-bpmn-canvas", "st-decision-dossier", "st-time-series-chart"];

function deepQuery(root: ParentNode, selector: string): Element[] {
  const found: Element[] = [...root.querySelectorAll(selector)];
  const walker = root.querySelectorAll("*");
  for (const node of walker) {
    const shadow = (node as HTMLElement).shadowRoot;
    if (shadow !== null) found.push(...deepQuery(shadow, selector));
  }
  return found;
}

/** Test-only introspection: counts, text, clicks and envelopes. */
async function onInspect(message: PortMessage): Promise<void> {
  const id = typeof message.queryId === "number" ? message.queryId : 0;
  const reply = (payload: Record<string, unknown>): void => {
    boundPort?.postMessage({ v: 1, id, op: "inspect-result", ...payload });
  };
  try {
    if (message.op === "inspect-query") {
      const nodes = typeof message.selector === "string" ? deepQuery(mountNode(), message.selector) : [];
      reply({ count: nodes.length, texts: nodes.slice(0, 8).map((node) => (node.textContent ?? "").slice(0, 200)) });
      return;
    }
    if (message.op === "inspect-click") {
      const node = typeof message.selector === "string" ? deepQuery(mountNode(), message.selector)[0] : undefined;
      if (node instanceof Element) {
        // SVG data points are Elements without .click(): dispatch the
        // pointer-equivalent event the real handlers listen for.
        node.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
        reply({ clicked: true });
      } else {
        reply({ clicked: false });
      }
      return;
    }
    if (message.op === "inspect-envelope") {
      const element = typeof message.elementId === "string" ? document.getElementById(message.elementId) : null;
      if (element !== null && "envelope" in element) {
        try {
          (element as unknown as { envelope: unknown }).envelope = message.envelope;
        } catch (error) {
          reply({ ready: false, setError: error instanceof Error ? error.message : "set failed" });
          return;
        }
        const target = element as unknown as { ready?: Promise<void>; state?: unknown; diagnostics?: unknown };
        if (target.ready === undefined || typeof target.ready.then !== "function") {
          reply({ ready: false, setError: "no ready promise" });
          return;
        }
        void target.ready.then(
          () => {
            let state: unknown;
            let diagnostics: unknown;
            try {
              state = target.state;
              diagnostics = JSON.parse(JSON.stringify(target.diagnostics ?? null));
            } catch (error) {
              reply({ ready: true, readError: error instanceof Error ? error.message : "read failed" });
              return;
            }
            try {
              reply({ diagnostics, ready: true, state });
            } catch (error) {
              reply({ ready: true, readError: `reply failed: ${error instanceof Error ? error.message : error}` });
            }
          },
          (error: unknown) => {
            reply({ ready: false, setError: error instanceof Error ? error.message : "ready rejected" });
          },
        );
      } else {
        reply({ ready: false });
      }
      return;
    }
    if (message.op === "inspect-tags") {
      reply({ tags: ELEMENT_TAGS.map((tag) => customElements.get(tag) !== undefined) });
      return;
    }
    if (message.op === "inspect-chunks") {
      // In-pack dynamic imports (the lazy Elements chunks) bypass both the
      // bootstrap importer and the resource timeline (blob: module loads
      // leave no entries), so no count can witness their evaluation from
      // here. Laziness is proven structurally instead: the staged entry
      // references the engine chunks only through dynamic import() (the
      // unit suite asserts this), and the workshop DOM below renders only
      // after the first BPMN mount. This op reports the entry load count.
      reply({ elementsLoads });
      return;
    }
    reply({ unknown: message.op });
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : "inspect failed" });
  }
}

function onPortMessage(event: MessageEvent): void {
  const message = event.data as PortMessage | null;
  if (message === null || typeof message !== "object") return;
  if (message.kind === "frame-bound") {
    if (message.nonce !== sessionNonce) return;
    boundPort = channel.port1;
    boundPort.postMessage({ v: 1, kind: "frame-ready", nonce: sessionNonce });
    return;
  }
  if (message.kind === "frame-provision") {
    const provision = message as unknown as { digest?: unknown; epoch?: unknown; nonce?: unknown } & Provision;
    if (provision.nonce !== sessionNonce) return;
    sessionEpoch = typeof provision.epoch === "number" ? provision.epoch : sessionEpoch;
    provisionedDigest = typeof provision.digest === "string" ? provision.digest : provisionedDigest;
    const imports = provision.imports ?? {};
    host.provision({ digest: provisionedDigest, epoch: sessionEpoch, nonce: sessionNonce }, provision.files, imports);
    // Pack styles ride the same verified bytes: one link per CSS closure file.
    for (const path of Object.keys(provision.files)) {
      if (!path.endsWith(".css")) continue;
      const url = host.packUrl(path);
      if (url === undefined) continue;
      const link = document.createElement("link");
      link.setAttribute("rel", "stylesheet");
      link.setAttribute("href", url);
      document.head.append(link);
    }
    boundPort?.postMessage({ v: 1, kind: "frame-provisioned", nonce: sessionNonce });
    return;
  }
  if (message.op === "mount") {
    void onMount(message as unknown as FrameMount);
    return;
  }
  if (message.op === "dispose") {
    onDispose();
    return;
  }
  if (__CK_TEST_HOOKS__ && typeof message.op === "string" && message.op.startsWith("inspect-")) {
    void onInspect(message);
  }
}

// Bootstrap: announce a fresh nonce/port to the embedder over the wildcard
// target (bare transfer: no pack or source bytes), then wait for binding on
// the transferred port.
const bootstrapNonce = [...crypto.getRandomValues(new Uint8Array(16))]
  .map((byte) => byte.toString(16).padStart(2, "0"))
  .join("");
sessionNonce = bootstrapNonce;
const channel = new MessageChannel();
channel.port1.addEventListener("message", onPortMessage as (event: MessageEvent) => void);
channel.port1.start();
window.parent.postMessage({ v: 1, kind: "frame-bind", nonce: bootstrapNonce }, "*", [channel.port2]);

document.addEventListener("st-intent", (event: Event) => {
  const detail = (event as CustomEvent).detail;
  if (!isIntentDetail(detail)) return;
  boundPort?.postMessage({ v: 1, id: mountedId, op: "intent", detail });
});
