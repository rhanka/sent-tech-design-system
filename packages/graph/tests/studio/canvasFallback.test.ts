import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createGraphRendererMock, drawBoxLabels2DMock, layoutClientMock } = vi.hoisted(() => ({
  createGraphRendererMock: vi.fn(),
  drawBoxLabels2DMock: vi.fn(),
  layoutClientMock: {
    request: vi.fn(async () => ({ status: "cancelled" })),
    terminate: vi.fn(),
  },
}));

vi.mock("../../src/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/index.js")>();
  return {
    ...actual,
    createGraphRenderer: createGraphRendererMock,
    drawBoxLabels2D: drawBoxLabels2DMock,
  };
});

vi.mock("@sentropic/graph/layout-client", () => ({
  createLayoutClient: vi.fn(() => layoutClientMock),
}));

import {
  CANVAS2D_BACKEND,
  WEBGL2_BACKEND,
  createBackendRenderer,
  isWebglActive,
} from "../../src/scene/index.js";
import { createStudioView } from "../../src/studio/view.js";
import { mountCanvas } from "../../src/studio/canvas/mount.js";

type Listener = (event: any) => void;

class FakeElement {
  tagName: string;
  className = "";
  type = "";
  hidden = false;
  width = 300;
  height = 150;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  children: FakeElement[] = [];
  parentNode: FakeElement | null = null;
  listeners = new Map<string, Listener[]>();
  textContent = "";
  title = "";
  clientWidth = 800;
  clientHeight = 600;
  offsetWidth = 100;
  offsetHeight = 20;
  lockedContextType: string | null = null;
  ctx2d: any = null;
  private doc: FakeDocument;

  constructor(tagName: string, doc: FakeDocument) {
    this.tagName = tagName.toUpperCase();
    this.doc = doc;
  }

  get isConnected() {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur === this.doc.documentElement) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }

  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.remove();
      node.parentNode = this;
      this.children.push(node);
    }
  }

  prepend(...nodes: FakeElement[]) {
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const node = nodes[i];
      node.remove();
      node.parentNode = this;
      this.children.unshift(node);
    }
  }

  replaceChildren(...nodes: FakeElement[]) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }

  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
    this.parentNode = null;
  }

  contains(target: any): boolean {
    if (target === this) return true;
    return this.children.some((child) => child.contains(target));
  }

  querySelector(selector: string): FakeElement | null {
    const cls = selector.startsWith(".") ? selector.slice(1) : null;
    for (const child of this.children) {
      if (cls ? child.className === cls : child.tagName.toLowerCase() === selector.toLowerCase()) {
        return child;
      }
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }

  addEventListener(type: string, handler: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, handler: Listener) {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(type, list.filter((fn) => fn !== handler));
  }

  dispatchEvent(event: any) {
    const evt = {
      ...event,
      target: event?.target ?? this,
      currentTarget: this,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    const list = [...(this.listeners.get(evt.type) ?? [])];
    for (const fn of list) fn(evt);
    return !evt.defaultPrevented;
  }

  click() {
    this.dispatchEvent({ type: "click" });
  }

  focus() {
    this.doc.activeElement = this;
  }

  setPointerCapture() {}

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600 };
  }

  getContext(kind: string) {
    // Enforce context exclusivity: a canvas bound to one context family rejects the other.
    const family = kind === "2d" ? "2d" : "webgl";
    if (this.lockedContextType && this.lockedContextType !== family) return null;
    this.lockedContextType = family;
    if (kind !== "2d") return null;
    if (!this.ctx2d) {
      this.ctx2d = {
        font: "",
        clearRect: vi.fn(),
        measureText: (text: string) => ({ width: text.length * 7 }),
      };
    }
    return this.ctx2d;
  }
}

class FakeDocument {
  documentElement: FakeElement;
  body: FakeElement;
  activeElement: FakeElement | null = null;

  constructor() {
    this.documentElement = new FakeElement("html", this);
    this.body = new FakeElement("body", this);
    this.documentElement.append(this.body);
  }

  createElement(tag: string) {
    return new FakeElement(tag, this);
  }
}

class FakeWindow {
  devicePixelRatio = 1;
  listeners = new Map<string, Listener[]>();
  performance = { now: () => 0 };

  addEventListener(type: string, handler: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, handler: Listener) {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(type, list.filter((fn) => fn !== handler));
  }

  dispatchEvent(event: any) {
    const list = [...(this.listeners.get(event.type) ?? [])];
    for (const fn of list) fn(event);
  }

  matchMedia() {
    return {
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    };
  }

  requestAnimationFrame(cb: (t: number) => void) {
    cb(1000);
    return 1;
  }

  cancelAnimationFrame() {}
  setTimeout(cb: () => void) {
    return setTimeout(cb, 0);
  }
  clearTimeout(id: any) {
    clearTimeout(id);
  }
}

class FakeMutationObserver {
  observe() {}
  disconnect() {}
}

function makeFakeRenderer(backend: string, boxDraws: any[] = []) {
  let camera = { x: 0, y: 0, zoom: 1 };
  let graph: any = null;
  let style: any = null;
  let positions: Float32Array | null = null;
  return {
    boxTextDraws: vi.fn(() => boxDraws),
    snapshot: vi.fn(() => ({ backend, camera })),
    destroy: vi.fn(),
    setGraph: vi.fn((next: any) => {
      graph = next;
      positions = next?.positions ? new Float32Array(next.positions) : null;
    }),
    setStyle: vi.fn((next: any) => {
      style = next;
    }),
    setPositions: vi.fn((next: Float32Array) => {
      positions = new Float32Array(next);
    }),
    setCamera: vi.fn((next: any) => {
      camera = { ...next };
    }),
    fitView: vi.fn(({ viewportWidth, viewportHeight }: any) => {
      camera = { x: 5020, y: 5000, zoom: Math.min(viewportWidth, viewportHeight) / 200 };
    }),
    render: vi.fn(),
    get lastGraph() {
      return graph;
    },
    get lastStyle() {
      return style;
    },
    get lastPositions() {
      return positions;
    },
    get lastCamera() {
      return camera;
    },
  };
}

const smallScene = {
  nodes: [
    { id: "fixture-a", label: "Invented A", x: 5000, y: 5000 },
    { id: "fixture-b", label: "Invented B", x: 5040, y: 5000 },
  ],
  edges: [{ source: "fixture-a", target: "fixture-b" }],
};

const largeScene = {
  nodes: Array.from({ length: 82 }, (_, i) => ({
    id: `fixture-${i}`,
    label: `Invented ${i}`,
    x: 5000 + (i % 10) * 40,
    y: 5000 + Math.floor(i / 10) * 40,
  })),
  edges: Array.from({ length: 82 }, (_, i) => ({
    source: `fixture-${i}`,
    target: `fixture-${(i + 1) % 82}`,
    relation: "invented",
  })),
};

describe("createBackendRenderer", () => {
  it("mode A creates a canvas2d renderer with no fallback", () => {
    const create = vi.fn((_c: any, opts: any) => makeFakeRenderer(opts.backend));
    const out = createBackendRenderer(create, {}, CANVAS2D_BACKEND, 1);
    expect(out.backend).toBe(CANVAS2D_BACKEND);
    expect(out.fellBack).toBe(false);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).toEqual({
      backend: "canvas2d",
      scaleBordersWithZoom: true,
      pixelRatio: 1,
    });
  });

  it("mode B keeps webgl when a WebGL2 context is available", () => {
    const create = vi.fn(() => makeFakeRenderer(WEBGL2_BACKEND));
    const out = createBackendRenderer(create, {}, WEBGL2_BACKEND, 1);
    expect(out.backend).toBe(WEBGL2_BACKEND);
    expect(out.fellBack).toBe(false);
    expect(create).toHaveBeenCalledTimes(1);
    expect(isWebglActive(out.renderer)).toBe(true);
  });

  it("disposes the unsuccessful WebGL renderer once and requests a fresh canvas for fallback", () => {
    const webglAttempt = makeFakeRenderer("none");
    const create = vi.fn(() => webglAttempt);

    const out = createBackendRenderer(create, {}, WEBGL2_BACKEND, 1);

    expect(out.backend).toBe(CANVAS2D_BACKEND);
    expect(out.fellBack).toBe(true);
    expect(out.renderer).toBeNull();
    expect(webglAttempt.destroy).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).toMatchObject({ backend: "webgl", instancedShapes: true });
  });

  it("requests a fresh Canvas2D surface when the WebGL factory throws", () => {
    const create = vi.fn(() => {
      throw new Error("Invented WebGL failure");
    });
    expect(createBackendRenderer(create, {}, WEBGL2_BACKEND, 1)).toEqual({
      renderer: null,
      backend: CANVAS2D_BACKEND,
      fellBack: true,
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("propagates a Canvas2D factory error", () => {
    const error = new Error("Invented Canvas2D failure");
    const create = vi.fn(() => {
      throw error;
    });
    expect(() => createBackendRenderer(create, {}, CANVAS2D_BACKEND, 1)).toThrow(error);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("mountCanvas WebGL fallback", () => {
  let fakeDoc: FakeDocument;
  let fakeWin: FakeWindow;
  let container: FakeElement;
  let cleanup: (() => void) | null = null;
  let view: any = null;

  const surface = () => container.querySelector(".st-studio__canvas")!;
  const overlay = () => container.querySelector(".st-studio__overlay")!;
  const badge = () => container.querySelector(".st-studio__backend")!;
  const labels = () => container.querySelector(".st-studio__labels")!;

  function boot({ scene = smallScene, locale = "en", selectedIds = [] as string[], labelMode, props = {} }: any = {}) {
    container = fakeDoc.createElement("div");
    fakeDoc.body.append(container);
    view = createStudioView({
      dataset: { id: "demo", label: "Demo", revision: "1", scene },
      locale,
      state: { activeView: "workspace", selection: { types: [], communities: [], entities: selectedIds } },
      ...props,
    });
    cleanup = mountCanvas(container as any, view);
    if (labelMode) {
      view.ui.canvas.labelMode = labelMode;
      view.ui.canvas.updateLabels();
    }
    return view.ui.canvas;
  }

  beforeEach(() => {
    fakeDoc = new FakeDocument();
    fakeWin = new FakeWindow();
    vi.stubGlobal("document", fakeDoc);
    vi.stubGlobal("window", fakeWin);
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
    vi.stubGlobal("getComputedStyle", () => ({ color: "#111111", getPropertyValue: () => "" }));
    createGraphRendererMock.mockReset();
    drawBoxLabels2DMock.mockReset();
    layoutClientMock.request.mockClear();
    layoutClientMock.terminate.mockClear();
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    view?.destroy();
    view = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["unavailable", "initialization failure"])(
    "mounts a fresh context-exclusive Canvas2D surface with nonempty payload, single fit, and clickable badge when WebGL is %s",
    (failure) => {
      const badWebgl = makeFakeRenderer("none");
      const good2d = makeFakeRenderer(CANVAS2D_BACKEND);
      createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
        if (opts.backend === WEBGL2_BACKEND) {
          canvas.getContext("webgl2");
          if (failure === "initialization failure") throw new Error("Invented WebGL init failure");
          return badWebgl;
        }
        expect(canvas.getContext("2d")).not.toBeNull();
        return good2d;
      });

      boot();

      expect(createGraphRendererMock).toHaveBeenCalledTimes(2);
      const [firstCanvas, firstOpts] = createGraphRendererMock.mock.calls[0];
      const [secondCanvas, secondOpts] = createGraphRendererMock.mock.calls[1];
      expect(firstOpts.backend).toBe(WEBGL2_BACKEND);
      expect(secondOpts.backend).toBe(CANVAS2D_BACKEND);
      expect(secondCanvas).not.toBe(firstCanvas);
      expect(firstCanvas.lockedContextType).toBe("webgl");
      expect(secondCanvas.lockedContextType).toBe("2d");
      if (failure === "unavailable") expect(badWebgl.destroy).toHaveBeenCalledTimes(1);

      expect(good2d.setGraph).toHaveBeenCalledTimes(1);
      expect(good2d.lastGraph.nodeIds).toHaveLength(2);
      expect(good2d.setStyle).toHaveBeenCalledTimes(1);
      expect(good2d.fitView).toHaveBeenCalledTimes(1);
      expect(good2d.render).toHaveBeenCalledTimes(1);
      expect(badge().tagName).toBe("BUTTON");
      expect(badge().type).toBe("button");
      expect(badge().style.pointerEvents).toBe("auto");
      expect(badge().textContent).toBe("Simplified display");
      expect(surface()).toBe(secondCanvas);
      expect(surface().isConnected).toBe(true);
    },
  );

  it("localizes fallback badge in French", () => {
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      if (opts.backend === WEBGL2_BACKEND) {
        canvas.getContext("webgl2");
        return makeFakeRenderer("none");
      }
      canvas.getContext("2d");
      return makeFakeRenderer(CANVAS2D_BACKEND);
    });

    boot({ locale: "fr" });

    expect(badge().textContent).toBe("Affichage simplifié");
  });

  it.each(["pan", "drag"])(
    "preserves camera, positions, and selection without refit and restores labels on %s context loss",
    (gesture) => {
      const webgl = makeFakeRenderer(WEBGL2_BACKEND, [{ nodeIndex: 0, label: "Box" }]);
      const fallback = makeFakeRenderer(CANVAS2D_BACKEND);
      createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
        if (opts.backend === WEBGL2_BACKEND) {
          canvas.getContext("webgl2");
          return webgl;
        }
        canvas.getContext("2d");
        return fallback;
      });

      const ctx = boot({ scene: largeScene, selectedIds: ["fixture-0"], labelMode: "plain" });
      expect(webgl.fitView).toHaveBeenCalledTimes(1);
      const original = surface();
      // M2: the fake fit leaves most of the scene off-canvas, and
      // off-screen nodes now get no label instead of a clamped pile-up.
      expect(labels().children.length).toBe(ctx.labels.length);
      expect(ctx.labels.length).toBeGreaterThan(0);
      expect(ctx.labels.some((l: any) => l.id === "fixture-0")).toBe(true);

      if (gesture === "pan") {
        ctx.handlePointerDown({ pointerId: 1, clientX: 5, clientY: 5 });
        ctx.handlePointerMove({ clientX: 45, clientY: 25 });
      } else {
        const node0 = ctx.worldToScreen(ctx.payload.renderGraph.positions[0], ctx.payload.renderGraph.positions[1]);
        ctx.handlePointerDown({ pointerId: 1, clientX: node0.x, clientY: node0.y });
        ctx.handlePointerMove({ clientX: node0.x + 30, clientY: node0.y + 15 });
      }
      expect(ctx.labelsHidden).toBe(true);
      expect(labels().children).toHaveLength(0);
      const movedCamera = { ...ctx.camera };
      const movedPositions = new Float32Array(ctx.payload.renderGraph.positions);
      const movedStyle = ctx.payload.style;

      original.dispatchEvent({ type: "webglcontextlost" });

      const replacement = surface();
      expect(replacement).not.toBe(original);
      expect(original.isConnected).toBe(false);
      expect(webgl.destroy).toHaveBeenCalledTimes(1);
      expect(fallback.fitView).not.toHaveBeenCalled();
      expect(fallback.setGraph).toHaveBeenCalledTimes(1);
      expect(fallback.lastGraph.nodeIds).toHaveLength(largeScene.nodes.length);
      expect(fallback.lastPositions).toEqual(movedPositions);
      expect(fallback.lastStyle).toBe(movedStyle);
      expect(fallback.lastCamera).toEqual(movedCamera);
      expect(fallback.render).toHaveBeenCalled();
      expect(ctx.isPanning).toBe(false);
      expect(ctx.draggingNodeId).toBeNull();
      expect(ctx.labelsHidden).toBe(false);
      // Labels are restored after the context loss (on-screen subset, M2).
      expect(labels().children.length).toBe(ctx.labels.length);
      expect(ctx.labels.length).toBeGreaterThan(0);
      expect(ctx.labels.some((l: any) => l.id === "fixture-0")).toBe(true);
      expect(ctx.selectedIds).toEqual(["fixture-0"]);

      // Further pointer movement must not resume the cancelled pan/drag.
      const beforeMoveCam = { ...ctx.camera };
      const beforeMovePos = new Float32Array(ctx.payload.renderGraph.positions);
      ctx.handlePointerMove({ clientX: 200, clientY: 200 });
      expect(ctx.camera).toEqual(beforeMoveCam);
      expect(ctx.payload.renderGraph.positions).toEqual(beforeMovePos);
    },
  );

  it("ignores stale context loss on a replaced canvas and spoofed loss on Canvas2D", () => {
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      if (opts.backend === WEBGL2_BACKEND) {
        canvas.getContext("webgl2");
        return makeFakeRenderer(WEBGL2_BACKEND);
      }
      canvas.getContext("2d");
      return makeFakeRenderer(CANVAS2D_BACKEND);
    });

    boot();
    const original = surface();
    original.dispatchEvent({ type: "webglcontextlost" });
    const canvas2d = surface();
    expect(canvas2d).not.toBe(original);

    // Spoofed loss on already-2D canvas must keep it connected and untouched.
    const callsBeforeSpoof = createGraphRendererMock.mock.calls.length;
    canvas2d.dispatchEvent({ type: "webglcontextlost" });
    expect(surface()).toBe(canvas2d);
    expect(canvas2d.isConnected).toBe(true);
    expect(createGraphRendererMock).toHaveBeenCalledTimes(callsBeforeSpoof);

    // Restore WebGL2 via retry button.
    badge().click();
    const restored = surface();
    expect(restored).not.toBe(canvas2d);
    expect(badge().textContent).toBe("Render: WebGL2 (beta)");

    // Stale loss event on the original WebGL canvas must be ignored.
    const callsBeforeStale = createGraphRendererMock.mock.calls.length;
    original.dispatchEvent({ type: "webglcontextlost" });
    expect(surface()).toBe(restored);
    expect(badge().textContent).toBe("Render: WebGL2 (beta)");
    expect(createGraphRendererMock).toHaveBeenCalledTimes(callsBeforeStale);
  });

  it("ignores context loss and Ctrl+Shift+X after teardown and clears overlay on teardown", () => {
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      canvas.getContext("webgl2");
      return makeFakeRenderer(opts.backend);
    });

    boot();
    const original = surface();
    const ov = overlay();
    ov.ctx2d.clearRect.mockClear();

    cleanup!();
    cleanup = null;
    expect(ov.ctx2d.clearRect).toHaveBeenCalled();

    const callsAfterTeardown = createGraphRendererMock.mock.calls.length;
    original.dispatchEvent({ type: "webglcontextlost" });
    fakeWin.dispatchEvent({ type: "keydown", target: container, ctrlKey: true, shiftKey: true, code: "KeyX", preventDefault: vi.fn() });
    expect(createGraphRendererMock).toHaveBeenCalledTimes(callsAfterTeardown);
  });

  it.each([false, true])(
    "keeps retry button mounted and focused, suppresses duplicate retries, and handles recovery=%s",
    (recovers) => {
      let allowWebgl = false;
      createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
        if (opts.backend === WEBGL2_BACKEND) {
          canvas.getContext("webgl2");
          return makeFakeRenderer(allowWebgl ? WEBGL2_BACKEND : "none");
        }
        canvas.getContext("2d");
        return makeFakeRenderer(CANVAS2D_BACKEND);
      });

      const ctx = boot();
      const btn = badge();
      btn.focus();
      const fallbackCanvas = surface();
      createGraphRendererMock.mockClear();
      allowWebgl = recovers;

      // Reentrant retry during swap must be suppressed.
      const originalReplace = ctx.replaceCanvas;
      ctx.replaceCanvas = () => {
        originalReplace();
        btn.click();
      };
      btn.click();
      ctx.replaceCanvas = originalReplace;

      expect(createGraphRendererMock.mock.calls.map(([, opts]) => opts.backend)).toEqual(
        recovers ? ["webgl"] : ["webgl", "canvas2d"],
      );
      expect(badge()).toBe(btn);
      expect(fakeDoc.activeElement).toBe(btn);
      expect(surface()).not.toBe(fallbackCanvas);
      expect(btn.textContent).toBe(recovers ? "Render: WebGL2 (beta)" : "Simplified display");
    },
  );

  it("supports Ctrl+Shift+X on the studio container", () => {
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      if (opts.backend === WEBGL2_BACKEND) {
        canvas.getContext("webgl2");
        return makeFakeRenderer("none");
      }
      canvas.getContext("2d");
      return makeFakeRenderer(CANVAS2D_BACKEND);
    });

    boot();
    const before = surface();
    const preventDefault = vi.fn();
    fakeWin.dispatchEvent({ type: "keydown", target: container, ctrlKey: true, shiftKey: true, code: "KeyX", preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(surface()).not.toBe(before);
    expect(before.isConnected).toBe(false);
  });

  it("releases reentry flag when replaceCanvas throws so a later retry succeeds", () => {
    const error = new Error("Invented replace failure");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let allowWebgl = false;
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      if (opts.backend === WEBGL2_BACKEND) {
        canvas.getContext("webgl2");
        return makeFakeRenderer(allowWebgl ? WEBGL2_BACKEND : "none");
      }
      canvas.getContext("2d");
      return makeFakeRenderer(CANVAS2D_BACKEND);
    });

    const ctx = boot();
    const originalReplace = ctx.replaceCanvas;
    ctx.replaceCanvas = () => {
      throw error;
    };
    badge().click();
    expect(log).toHaveBeenCalledWith("Failed to initialize render backend", error);
    expect(badge().textContent).toBe("Canvas2D failed — retry");

    ctx.replaceCanvas = originalReplace;
    allowWebgl = true;
    badge().click();
    expect(badge().textContent).toBe("Render: WebGL2 (beta)");
  });

  it.each(["switch", "context loss"])(
    "destroys old renderer once, clears overlay, and announces error after a failed %s",
    (cause) => {
      const error = new Error("Invented Canvas2D failure");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const webgl = makeFakeRenderer(WEBGL2_BACKEND, [{ nodeIndex: 0, label: "Box" }]);
      let fail2d = true;
      createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
        if (opts.backend === WEBGL2_BACKEND) {
          canvas.getContext("webgl2");
          return webgl;
        }
        canvas.getContext("2d");
        if (fail2d) throw error;
        return makeFakeRenderer(CANVAS2D_BACKEND);
      });

      boot();
      const ov = overlay();
      ov.ctx2d.clearRect.mockClear();

      if (cause === "switch") {
        fakeWin.dispatchEvent({ type: "keydown", target: container, ctrlKey: true, shiftKey: true, code: "KeyX", preventDefault: vi.fn() });
      } else {
        surface().dispatchEvent({ type: "webglcontextlost" });
      }

      expect(log).toHaveBeenCalledWith("Failed to initialize render backend", error);
      expect(ov.ctx2d.clearRect).toHaveBeenCalled();
      expect(webgl.destroy).toHaveBeenCalledTimes(1);
      expect(badge().textContent).toBe("Canvas2D failed — retry");
      expect(badge().getAttribute("aria-live")).toBe("assertive");

      fail2d = false;
      badge().click();
      expect(badge().textContent).toBe("Render: WebGL2 (beta)");
      expect(badge().getAttribute("aria-live")).toBe("polite");
      expect(webgl.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it("clears overlay and announces error when initial Canvas2D fallback fails", () => {
    const error = new Error("Invented startup 2D failure");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let allowWebgl = false;
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      if (opts.backend === WEBGL2_BACKEND) {
        canvas.getContext("webgl2");
        return makeFakeRenderer(allowWebgl ? WEBGL2_BACKEND : "none");
      }
      canvas.getContext("2d");
      throw error;
    });

    boot();
    expect(log).toHaveBeenCalledWith("Failed to initialize render backend", error);
    expect(overlay().ctx2d.clearRect).toHaveBeenCalled();
    expect(badge().textContent).toBe("Canvas2D failed — retry");

    allowWebgl = true;
    badge().click();
    expect(badge().textContent).toBe("Render: WebGL2 (beta)");
  });

  it("B2 keeps the moved camera when a window dataset is replaced by the full dataset on a live canvas", () => {
    const webgl = makeFakeRenderer(WEBGL2_BACKEND);
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      canvas.getContext(opts.backend === WEBGL2_BACKEND ? "webgl2" : "2d");
      return webgl;
    });

    const windowScene = {
      nodes: smallScene.nodes,
      edges: [{ source: "fixture-a", target: "fixture-b" }],
      stats: { windowed: true },
    };
    const ctx = boot({ scene: windowScene });
    expect(webgl.fitView).toHaveBeenCalledTimes(1);
    view.controller.dispatch({ type: "open", value: "fixture-a" });

    // Pan the live canvas: the camera moves away from the fit target.
    ctx.handlePointerDown({ pointerId: 1, clientX: 5, clientY: 5 });
    ctx.handlePointerMove({ clientX: 45, clientY: 25 });
    ctx.handlePointerUp({});
    // Moved camera whose viewport still contains the window nodes: the
    // keep-camera rule preserves it for the full scene.
    const movedCamera = { x: 5020, y: 5000, zoom: 2 };
    ctx.camera = movedCamera;
    ctx.applyCamera();
    const savedState = view.controller.model.state;
    const fitCalls = webgl.fitView.mock.calls.length;

    const fullDataset = {
      id: "demo", label: "Demo", revision: "full",
      graph: {
        nodes: [
          ...smallScene.nodes,
          { id: "fixture-c", label: "Invented C", x: 5080, y: 5000 },
        ],
        links: [{ source: "fixture-b", target: "fixture-c" }],
      },
    };
    view.controller.update({ dataset: fullDataset, state: savedState });

    expect(view.controller.model.dataset).toBe(fullDataset);
    expect(view.controller.model.state.selection.entities).toEqual(["fixture-a"]);
    expect(ctx.camera).toEqual(movedCamera);
    expect(webgl.lastCamera).toEqual(movedCamera);
    expect(webgl.fitView.mock.calls.length).toBe(fitCalls);
    expect(webgl.lastGraph.nodeIds).toContain("fixture-c");
  });

  it("fits instead of keeping the empty-scene camera when the real dataset replaces the empty waiting one at the same id", () => {
    const webgl = makeFakeRenderer(WEBGL2_BACKEND);
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      canvas.getContext(opts.backend === WEBGL2_BACKEND ? "webgl2" : "2d");
      return webgl;
    });

    const ctx = boot({ scene: { nodes: [], edges: [], stats: {} } });
    // The empty waiting scene leaves the initial camera at the origin; the
    // real nodes live around (5000, 5000), far outside that viewport.
    ctx.camera = { x: 0, y: 0, zoom: 1 };
    ctx.applyCamera();
    const fitCalls = webgl.fitView.mock.calls.length;

    const realDataset = {
      id: "demo", label: "Demo", revision: "1",
      graph: {
        nodes: smallScene.nodes,
        links: [{ source: "fixture-a", target: "fixture-b" }],
      },
    };
    view.controller.update({ dataset: realDataset, state: view.controller.model.state });

    expect(view.controller.model.dataset).toBe(realDataset);
    expect(webgl.fitView.mock.calls.length).toBeGreaterThan(fitCalls);
    expect(ctx.camera).not.toEqual({ x: 0, y: 0, zoom: 1 });
    expect(webgl.lastCamera).toEqual(ctx.camera);
    expect(webgl.lastGraph.nodeIds).toContain("fixture-a");
  });

  it.each([
    ["moved camera outside the new nodes", { x: 0, y: 0, zoom: 1 }],
    ["non-finite camera", { x: Number.NaN, y: 5000, zoom: 1 }],
    ["zoom above the allowed bounds", { x: 5020, y: 5000, zoom: 1000 }],
    ["zoom below the allowed bounds", { x: 5020, y: 5000, zoom: 0 }],
  ])("fits on dataset replacement at the same id with a %s", (_label, camera) => {
    const webgl = makeFakeRenderer(WEBGL2_BACKEND);
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      canvas.getContext(opts.backend === WEBGL2_BACKEND ? "webgl2" : "2d");
      return webgl;
    });

    const ctx = boot();
    ctx.camera = camera;
    ctx.applyCamera();
    const fitCalls = webgl.fitView.mock.calls.length;

    const fullDataset = {
      id: "demo", label: "Demo", revision: "1",
      graph: {
        nodes: [
          ...smallScene.nodes,
          { id: "fixture-c", label: "Invented C", x: 5080, y: 5000 },
        ],
        links: [{ source: "fixture-b", target: "fixture-c" }],
      },
    };
    view.controller.update({ dataset: fullDataset, state: view.controller.model.state });

    expect(webgl.fitView.mock.calls.length).toBeGreaterThan(fitCalls);
    expect(ctx.camera).not.toEqual(camera);
    expect(Number.isFinite(ctx.camera.x)).toBe(true);
    expect(Number.isFinite(ctx.camera.y)).toBe(true);
    expect(Number.isFinite(ctx.camera.zoom)).toBe(true);
  });

  it("B4 restores the candidate node when the merge tween completes but patch.run fails", async () => {
    const webgl = makeFakeRenderer(WEBGL2_BACKEND);
    createGraphRendererMock.mockImplementation((canvas: FakeElement, opts: any) => {
      canvas.getContext(opts.backend === WEBGL2_BACKEND ? "webgl2" : "2d");
      return webgl;
    });
    // The merge player reads globalThis.requestAnimationFrame; drive it by hand.
    let rafCb: ((t: number) => void) | null = null;
    fakeWin.matchMedia = (query: string) => ({
      matches: !query.includes("prefers-reduced-motion"),
      addEventListener() {}, removeEventListener() {},
    });
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => { rafCb = cb; return 7; });
    vi.stubGlobal("cancelAnimationFrame", () => { rafCb = null; });

    const run = vi.fn(async () => ({ valid: false, stale: false, message: "Rejected" }));
    const ctx = boot({
      props: {
        dataset: {
          id: "demo", label: "Demo", revision: "1", graph: smallScene,
          queue: { items: [{ rowId: "r1", leftId: "fixture-a", rightId: "fixture-b" }], total: 1 },
        },
        patch: { authorized: true, run },
        state: { activeView: "reconciliation" },
      },
    });
    expect(ctx.renderer).toBe(webgl);
    const idxA = ctx.payload.nodeIndexById.get("fixture-a");
    const idxB = ctx.payload.nodeIndexById.get("fixture-b");
    expect(Number.isInteger(idxA) && Number.isInteger(idxB)).toBe(true);
    const originalPositions = new Float32Array(webgl.lastPositions);
    const originalAlpha = webgl.lastStyle.nodeColors[idxA * 4 + 3];

    const pending = view.controller.model.patchActions.run("apply", "accept");
    expect(run).not.toHaveBeenCalled();
    expect(rafCb).not.toBeNull();
    const tick = rafCb!;
    rafCb = null;
    tick(performance.now() + 600); // completes the 520 ms tween: a collapses onto b
    const collapsed = webgl.lastPositions;
    expect(collapsed[idxA * 2]).toBeCloseTo(collapsed[idxB * 2]);
    expect(collapsed[idxA * 2 + 1]).toBeCloseTo(collapsed[idxB * 2 + 1]);
    expect(run).not.toHaveBeenCalled();

    const report = await pending;
    expect(report.failed).toEqual(["r1"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(webgl.lastPositions).toEqual(originalPositions);
    expect(webgl.lastStyle.nodeColors[idxA * 4 + 3]).toBe(originalAlpha);
  });
});
