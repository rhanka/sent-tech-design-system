import { describe, expect, it, vi } from "vitest";
import { mountCarousel } from "./presentation.js";
import type { CarouselSlide } from "./presentation.js";

function fakeElement() {
  const attributes = new Map<string, string>();
  return {
    className: "",
    hidden: false,
    complete: false,
    naturalWidth: 0,
    setAttribute(name: string, value: string) { attributes.set(name, value); },
    getAttribute(name: string) { return attributes.get(name) ?? null; },
    append() {},
    remove() {},
  };
}

function setup() {
  const settles = vi.fn<(index: number) => void>();
  const items: CarouselSlide[] = [
    { id: "alpha", label: "Alpha", readiness: "ready" },
    { id: "beta", label: "Beta", readiness: "pending" },
    { id: "gamma", label: "Gamma", readiness: "ready" },
  ];
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  let now = 0;
  const children = items.map((item, at) => ({
    getBoundingClientRect() { return { left: children.indexOf(this) * 100 }; },
    getAttribute: (name: string) => name === "data-carousel-id" ? item.id : null,
    setAttribute: vi.fn<(name: string, value: string) => void>(),
    toggleAttribute: vi.fn<(name: string, force?: boolean) => void>(),
    contains: () => false,
    at,
  }));
  const view = {
    clearTimeout,
    setTimeout,
    performance: { now: () => now },
    matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    getComputedStyle: () => ({ direction: "ltr" }),
    requestAnimationFrame(callback: FrameRequestCallback) { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id: number) { frames.delete(id); },
    navigator: {},
  };
  const document = {
    defaultView: view,
    activeElement: null,
    createElement: () => fakeElement(),
  };
  const stage = {
    append: vi.fn(),
    removeAttribute: vi.fn(),
    toggleAttribute: vi.fn(),
  };
  const track = Object.assign(new EventTarget(), {
    children,
    scrollLeft: 0,
    onscrollend: null,
    parentElement: stage,
    ownerDocument: document,
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
    contains: () => false,
    focus: vi.fn(),
    getBoundingClientRect: () => ({ width: 300 }),
    scrollTo: vi.fn(({ left, behavior }: ScrollToOptions) => {
      if (behavior === "instant") track.scrollLeft = left!;
    }),
  });
  const mounted = mountCarousel(track as unknown as HTMLElement, () => ({
    items,
    staged: true,
    waiting: "hold",
    holdDelay: 1000,
    onSettle: settles,
  }));
  function paint(time: number) {
    now = time;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback(now));
  }
  function scrollEnd(left: number) {
    track.scrollLeft = left;
    track.dispatchEvent(new Event("scroll"));
    track.dispatchEvent(new Event("scrollend"));
  }
  // Park on beta (pending) at t=240, with its selection deferred by holdDelay.
  function parkOnPending() {
    paint(0);
    expect(settles.mock.calls).toEqual([[0]]);
    mounted.controller.go(1);
    paint(16);
    scrollEnd(100);
    paint(240);
    expect(settles.mock.calls).toEqual([[0]]);
  }
  return { mounted, settles, children, paint, scrollEnd, parkOnPending };
}

describe("mountCarousel waiting=hold", () => {
  it("does not fire onSettle for an abandoned pending item when the user moves back before holdDelay", () => {
    const { mounted, settles, paint, scrollEnd, parkOnPending } = setup();
    try {
      parkOnPending();
      mounted.controller.go(0);
      paint(256);
      expect(settles.mock.calls).toEqual([[0]]);
      scrollEnd(0);
      paint(500);
      expect(settles.mock.calls).toEqual([[0]]);
    } finally {
      mounted.destroy();
    }
  });

  it("advances the selection after holdDelay while parked on the pending item", () => {
    const { mounted, settles, paint, parkOnPending } = setup();
    try {
      parkOnPending();
      mounted.controller.syncMotion();
      paint(1100);
      expect(settles.mock.calls).toEqual([[0], [1]]);
    } finally {
      mounted.destroy();
    }
  });
});
