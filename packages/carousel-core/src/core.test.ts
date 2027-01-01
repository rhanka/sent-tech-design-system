// Adapted from STP Games. See NOTICE and LICENSE for attribution.
import { describe, expect, it, vi } from 'vitest';
import { createCarousel } from './core.js';
import type { CarouselOptions, CarouselPreview } from './core.js';
import { previewTravel, slotPose } from './pose.js';

function pointer(track: EventTarget, type: string, x: number, pointerType = 'touch') {
  track.dispatchEvent(Object.assign(new Event(type), {
    pointerType, isPrimary: true, pointerId: 7, clientX: x, clientY: 0,
  }));
}

function setup(options: CarouselOptions = {}, { rtl = false, reduced = false, count = 5 } = {}) {
  const positions = vi.fn<(position: number, wrapped?: number) => void>();
  const settles = vi.fn<(index: number) => void>();
  const frames = new Map<number, FrameRequestCallback>();
  let frame = 0;
  let now = 0;
  let step = 100;
  const children = Array.from({ length: count }, (_, item) => ({
    getBoundingClientRect() { return { left: children.indexOf(this) * step * (rtl ? -1 : 1) }; },
    setAttribute: vi.fn<(name: string, value: string) => void>(),
    item,
    getAttribute: () => String(item),
  }));
  const view = {
    clearTimeout, setTimeout,
    performance: { now: () => now },
    matchMedia: () => ({ matches: reduced }),
    getComputedStyle: () => ({ direction: rtl ? 'rtl' : 'ltr' }),
    requestAnimationFrame(callback: FrameRequestCallback) { frames.set(++frame, callback); return frame; },
    cancelAnimationFrame(id: number) { frames.delete(id); },
  };
  const track = Object.assign(new EventTarget(), {
    children,
    scrollLeft: 0,
    onscrollend: null,
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
    ownerDocument: { defaultView: view },
    scrollTo: vi.fn(({ left, behavior }: ScrollToOptions) => {
      if (behavior === 'instant') track.scrollLeft = left!;
    }),
  });
  const carousel = createCarousel(track as unknown as HTMLElement, {
    ...options,
    get instant() { return options.instant; },
    onPosition: positions, onSettle: settles,
  });
  function paint(time = 0) {
    now = time;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(now));
  }
  function scroll(left: number, end = false) {
    track.scrollLeft = left;
    track.dispatchEvent(new Event('scroll'));
    if (end) track.dispatchEvent(new Event('scrollend'));
  }
  return { carousel, children, frames, positions, settles, track, scroll, paint, resize: (width: number) => { step = width; } };
}

describe('createCarousel', () => {
  it('reports the latest position once per frame and settles once', () => {
    const { carousel, scroll, paint, frames, positions, settles } = setup();
    paint();
    settles.mockClear();
    scroll(125);
    scroll(235);
    expect(carousel.position).toBe(2.35);
    expect(carousel.index).toBe(0);
    expect(frames.size).toBe(1);
    paint();
    expect(positions.mock.calls).toEqual([[0], [2.35]]);
    scroll(200, true);
    scroll(200, true);
    paint();
    expect(carousel.index).toBe(2);
    expect(settles.mock.calls).toEqual([[2]]);
    expect(positions).toHaveBeenLastCalledWith(2);
    paint(600);
    expect(frames.size).toBe(0);
  });

  it('respects the ends and lets a disabled item be shown', () => {
    const { carousel, children, track, scroll } = setup({ disabled: (index) => index === 1 });
    expect(children[1].setAttribute).toHaveBeenCalledWith('aria-disabled', 'true');
    track.scrollTo.mockClear();
    carousel.previous();
    carousel.go(10);
    expect(track.scrollTo).not.toHaveBeenCalled();
    carousel.next();
    expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 100, behavior: 'smooth' });
    carousel.next();
    expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'smooth' });
    scroll(400, true);
    track.scrollTo.mockClear();
    carousel.next();
    expect(track.scrollTo).not.toHaveBeenCalled();
    scroll(100, true);
    expect(carousel.index).toBe(1);
  });

  it('wraps in both directions with loop and keeps physical order', () => {
    const { carousel, track } = setup({ loop: true });
    carousel.previous();
    expect(carousel.index).toBe(4);
    expect(track.scrollLeft).toBe(400);
    carousel.next();
    expect(carousel.index).toBe(0);
    expect(track.scrollLeft).toBe(0);
  });

  it('uses the same logical positions in right-to-left and makes reduced motion instant', () => {
    const { carousel, scroll, track } = setup({ index: 1 }, { rtl: true, reduced: true });
    expect(track.scrollLeft).toBe(-100);
    carousel.go(3, 'smooth');
    expect(track.scrollLeft).toBe(-300);
    expect(carousel.index).toBe(3);
    scroll(-270);
    expect(carousel.position).toBe(2.7);
  });

  it('retains the item across resize and insertion, then recovers from removal', () => {
    const { carousel, children, track, resize, settles } = setup({ index: 2 });
    resize(160);
    carousel.refresh();
    expect(track.scrollLeft).toBe(320);
    expect(settles.mock.calls).toEqual([[2]]);
    children.unshift({ ...children[0], item: 5, getAttribute: () => "5" });
    carousel.refresh();
    expect(carousel.index).toBe(3);
    expect(track.scrollLeft).toBe(480);
    children.splice(3);
    carousel.refresh();
    expect(carousel.index).toBe(2);
    children.splice(0);
    carousel.refresh();
    expect(carousel.index).toBe(-1);
    expect(carousel.position).toBe(0);
  });

  it('keeps the item when the browser snaps at a new size before the refresh', () => {
    const { carousel, track, resize, scroll, settles } = setup({ index: 1 });
    settles.mockClear();
    resize(350);
    scroll(350, true);
    expect(carousel.index).toBe(1);
    expect(track.scrollLeft).toBe(350);
    expect(settles).not.toHaveBeenCalled();
  });

  it('moves once per horizontal wheel gesture and leaves vertical scrolling alone', () => {
    vi.useFakeTimers();
    try {
      const { carousel, track } = setup({ index: 1 }, { reduced: true });
      const wheel = (deltaX: number, deltaY: number) => track.dispatchEvent(Object.assign(
        new Event('wheel', { cancelable: true }), { deltaX, deltaY },
      ));
      expect(wheel(0, 100)).toBe(true);
      expect(carousel.index).toBe(1);
      expect(wheel(70, 0)).toBe(false);
      wheel(25, 0);
      expect(carousel.index).toBe(2);
      vi.advanceTimersByTime(150);
      wheel(-45, 0);
      expect(carousel.index).toBe(1);
      carousel.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does nothing after destroy and cancels pending reports', () => {
    const { carousel, scroll, frames, track, settles, positions } = setup();
    carousel.destroy();
    carousel.go(2, 'instant');
    carousel.next();
    carousel.refresh();
    scroll(300, true);
    expect(carousel.index).toBe(0);
    expect(track.scrollTo).toHaveBeenCalledTimes(1);
    expect(settles.mock.calls).toEqual([[0]]);
    expect(positions).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });
});

it.each([60, 30])('keeps the preview path continuous at %i fps across wraps and reversals', (fps) => {
  const { carousel, positions, paint } = setup({ loop: true, index: 4 });
  const travel = previewTravel();
  let turns = 0;
  let target = 4;
  let previous = 4;
  let frame = 0;
  positions.mockImplementation((at, wrapped = 0) => { turns += wrapped; target = at + 5 * turns; });
  for (; frame <= fps; frame++) {
    if (frame === 1) carousel.next();
    if (frame === 4) carousel.previous();
    if (frame === 6) carousel.next();
    paint();
    const { place } = travel(target, frame * 1000 / fps, false);
    for (const slot of [4, 5]) {
      const before = slotPose(slot - previous, 2.4, 2.7, 0.5, 0.2);
      const after = slotPose(slot - place, 2.4, 2.7, 0.5, 0.2);
      expect(Math.abs(after.angle - before.angle)).toBeLessThan(0.146);
      expect(Math.abs(after.place - before.place)).toBeLessThan(0.64);
      expect(Math.abs(after.size - before.size)).toBeLessThan(0.06);
    }
    expect(place).toBeGreaterThan(3.9);
    expect(place).toBeLessThan(5.12);
    previous = place;
  }
  expect(target).toBe(5);
  expect(previous).toBe(5);
});

it('chooses immediately for a flat stage or reduced motion, including wrap', () => {
  for (const [flat, reduced] of [[true, false], [false, true]]) {
    const { carousel, positions, paint } = setup({ loop: true, index: 4, instant: flat }, { reduced });
    paint();
    carousel.next();
    paint();
    expect(carousel.index).toBe(0);
    expect(positions).toHaveBeenLastCalledWith(0);
    carousel.next();
    paint();
    expect(carousel.index).toBe(1);
    expect(positions).toHaveBeenLastCalledWith(1);
  }
});

it.each([60, 30])('grabs the visible pose and accepts a new choice during a drag at %i fps', fps => {
  const { carousel, positions, track, scroll, paint, settles } = setup();
  carousel.next();
  scroll(42);
  paint();
  pointer(track, 'pointerdown', 80);
  pointer(track, 'pointermove', 68);
  paint();
  expect(carousel.position).toBe(0.42);

  const travel = previewTravel();
  let previous = 0.42;
  let target = previous;
  positions.mockImplementation(at => { target = at; });
  for (let frame = 0; frame <= fps / 2; frame++) {
    if (frame === 1) pointer(track, 'pointermove', 53);
    if (frame === 2) {
      carousel.go(0, 'instant');
      pointer(track, 'pointermove', 35);
    }
    paint();
    const { place } = travel(target, frame * 1000 / fps, false);
    expect(Math.abs(place - previous)).toBeLessThan(0.23);
    previous = place;
  }
  expect(previous).toBe(0);
  expect(settles.mock.calls).toEqual([[0]]);
});

it.each([false, true])('preserves the outgoing pose and velocity when retargeting (wrap: %s)', loop => {
  const previews: CarouselPreview[] = [];
  const { carousel, paint } = setup({
    loop,
    index: loop ? 4 : 0,
    onPreview: preview => previews.push(preview),
  });
  const slot = loop ? 4 : 0;
  const latest = () => previews.at(-1)!;
  const pose = (preview: CarouselPreview) => slotPose(slot - preview.position, 2, 0.7, 0.5, 0.2);
  const lastPaint = () => ({ ...latest() });

  paint(0);
  const resting = lastPaint();
  if (loop) carousel.next();
  else carousel.go(1, 'instant');
  paint(0);
  expect(pose(latest())).toEqual(pose(resting));
  expect(latest().velocity).toBe(resting.velocity);
  expect(latest().settledIndex).toBe(loop ? 0 : 1);

  paint(96);
  const before = lastPaint();
  expect(before.velocity).toBeGreaterThan(0);
  if (loop) carousel.previous();
  else carousel.go(0, 'instant');
  paint(96);
  expect(pose(latest())).toEqual(pose(before));
  expect(latest().velocity).toBe(before.velocity);

  // The first derivative of each rendered transform also survives the retarget.
  const dt = 0.001;
  paint(96 + dt);
  const atSwitch = pose(before);
  const afterSwitch = pose(latest());
  const projected = pose({ ...before, position: before.position + before.velocity * dt });
  for (const key of ['angle', 'place', 'size'] as const) {
    expect((afterSwitch[key] - atSwitch[key]) / dt)
      .toBeCloseTo((projected[key] - atSwitch[key]) / dt, 6);
  }
  paint(336);
  expect(latest()).toEqual({ position: slot, velocity: 0, moving: false, settledIndex: slot });
});

it('settles the track immediately while preserving the preview when the host switches to its fallback', () => {
  const previews = vi.fn<(preview: CarouselPreview) => void>();
  const options: CarouselOptions = { get instant() { return flat; }, onPreview: previews };
  let flat = false;
  // Keep the live option getter used by the browser adapters.
  const { carousel, paint } = setup(options);
  paint(0);
  carousel.go(2);
  paint(80);
  const before = previews.mock.lastCall![0];
  flat = true;
  carousel.syncMotion();
  paint(80);
  expect(previews).toHaveBeenLastCalledWith({ ...before, settledIndex: 2 });
  paint(500);
  expect(previews).toHaveBeenLastCalledWith({ position: 2, velocity: 0, moving: false, settledIndex: 2 });
});

it('keeps the preview velocity when a smooth scroll is interrupted', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, scroll, paint } = setup({ onPreview: preview });
  paint(0);
  carousel.next();
  paint(16);
  scroll(30);
  paint(96);
  const before = preview.mock.lastCall![0];
  expect(before.velocity).toBeGreaterThan(0);
  expect(carousel.position).toBe(0.3);

  carousel.previous();
  paint(96);
  expect(preview.mock.lastCall![0]).toEqual(before);
  paint(97);
  expect(preview.mock.lastCall![0].position).toBeGreaterThan(before.position);
  scroll(0, true);
  paint(336);
  expect(preview).toHaveBeenLastCalledWith({ position: 0, velocity: 0, moving: false, settledIndex: 0 });
});

it('carries the preview pose and velocity across refresh() when slide nodes are recreated during a wrap', () => {
  const previews: CarouselPreview[] = [];
  const { carousel, children, paint } = setup({
    loop: true,
    index: 4,
    onPreview: preview => previews.push(preview),
  });
  const latest = () => previews.at(-1)!;
  const pose = (preview: CarouselPreview) => slotPose(4 - preview.position, 2, 0.7, 0.5, 0.2);

  paint(0);
  carousel.next();
  paint(16);
  paint(96);
  const before = { ...latest() };
  expect(before.velocity).toBeGreaterThan(0);
  expect(before.position).toBeGreaterThan(4);
  expect(before.position).toBeLessThan(5);

  // Frameworks recreate slide nodes when item ids/keys change, then adapters refresh.
  children.splice(0, children.length, ...children.map(item => ({ ...item })));
  carousel.syncMotion();
  carousel.refresh();

  paint(96);
  expect(latest()).toEqual(before);
  expect(pose(latest())).toEqual(pose(before));

  const dt = 0.001;
  paint(96 + dt);
  expect(latest().position).toBeGreaterThan(before.position);
  paint(96 + 240);
  expect(latest()).toEqual({ position: 5, velocity: 0, moving: false, settledIndex: 0 });
});

it('re-bridges the preview to the real track when it is scrolled manually during a smooth go()', () => {
  const previews: CarouselPreview[] = [];
  const { carousel, scroll, paint, track } = setup({
    onPreview: preview => previews.push(preview),
  });
  const latest = () => previews.at(-1)!;

  paint(0);
  carousel.go(2);
  paint(16);
  paint(48);
  const gliding = { ...latest() };
  expect(gliding.velocity).toBeGreaterThan(0);

  pointer(track, 'pointerdown', 0, 'mouse');
  scroll(100);
  expect(carousel.position).toBe(1);
  paint(64);
  expect(latest().position).toBeLessThan(0.5);
  expect(latest().velocity).toBeGreaterThan(0);

  paint(600);
  expect(latest().position).toBe(1);
  expect(latest().velocity).toBe(0);

  scroll(100, true);
  paint(616);
  expect(latest()).toEqual({ position: 1, velocity: 0, moving: false, settledIndex: 1 });
});

it('reports an exact rest position after a fractional CSS scroll snap', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, scroll, paint } = setup({ onPreview: preview }, { reduced: true });
  scroll(299.6, true);
  paint(0);
  expect(carousel.position).toBe(3);
  expect(preview).toHaveBeenLastCalledWith({ position: 3, velocity: 0, moving: false, settledIndex: 3 });
});

it('keeps a backward two-item wrap when sync and node recreation precede the first frame', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ loop: true, onPreview: preview }, { count: 2 });
  paint();
  carousel.previous();
  carousel.syncMotion();
  children.splice(0, 2, ...children.map(item => ({ ...item })));
  carousel.refresh();
  paint(16);
  expect(preview.mock.lastCall![0].position).toBeLessThan(0);
  paint(300);
  expect(preview.mock.lastCall![0]).toEqual({ position: -1, velocity: 0, moving: false, settledIndex: 1 });
});

it('retains the non-loop destination through resize and recreation beyond half the list', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint, resize, scroll } = setup({ onPreview: preview });
  paint();
  carousel.go(4);
  paint(650);
  scroll(280);
  children.splice(0, 5, ...children.map(item => ({ ...item })));
  carousel.refresh();
  resize(120);
  scroll(336);
  paint(666);
  expect(preview.mock.lastCall![0].position).toBeGreaterThan(2);
  scroll(480, true);
  paint(1100);
  expect(preview.mock.lastCall![0]).toEqual({ position: 4, velocity: 0, moving: false, settledIndex: 4 });
});

it('uses the new measurements when a resize scroll precedes the observer', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, paint, resize, scroll } = setup({ index: 2, onPreview: preview });
  paint();
  resize(120);
  scroll(240);
  paint(16);
  carousel.refresh();
  paint(32);
  expect(preview.mock.calls).toEqual([[{ position: 2, velocity: 0, moving: false, settledIndex: 2 }]]);
});

it('keeps native smooth-scroll lag on course and eases a fractional scrollend', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, paint, scroll } = setup({ onPreview: preview });
  paint();
  carousel.next();
  paint(136);
  scroll(4);
  paint(256);
  expect(preview.mock.lastCall![0].position).toBe(1);
  scroll(70, true);
  paint(272);
  const current = preview.mock.lastCall![0];
  expect(current.position).toBeGreaterThan(0.98);
  expect(current.velocity).toBeLessThan(0);
  paint(550);
  expect(preview.mock.lastCall![0]).toEqual({ position: 0.7, velocity: 0, moving: false, settledIndex: 1 });
});

it('takes over on a small manual scroll and flicks relative to the grabbed item', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, track, paint, scroll } = setup({ onPreview: preview });
  paint();
  carousel.go(2);
  scroll(15);
  pointer(track, 'pointerdown', 0, 'mouse');
  scroll(30);
  paint(250);
  expect(preview.mock.lastCall![0].position).toBe(0.3);
  carousel.go(2);
  scroll(15);
  pointer(track, 'pointerdown', 80);
  pointer(track, 'pointermove', 65);
  pointer(track, 'pointerup', 30);
  expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 100, behavior: 'smooth' });
});

it.each([
  ['prepend during navigation', 1, false, 0, 0],
  ['prepend at rest', 2, false, 0, 0],
  ['append after a wrap', 4, true, 5, 0],
  ['remove another item mid-wrap', 4, true, 2, 1],
] as const)('preserves the surviving pose on %s', (scenario, index, loop, at, remove) => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ index, loop, onPreview: preview });
  const latest = () => preview.mock.lastCall![0];
  paint();
  const moving = scenario === 'prepend during navigation' || remove > 0;
  if (moving || loop) carousel.next();
  paint(moving ? 96 : 300);
  const before = latest();
  const slot = scenario === 'append after a wrap' ? 0 : index;
  const item = children[slot];
  const lap = scenario === 'append after a wrap' ? 1 : 0;
  const offset = slot + lap * children.length - before.position;
  if (remove) children.splice(at, remove);
  else children.splice(at, 0, { ...item, getAttribute: () => 'new' });
  carousel.refresh();
  paint(moving ? 96 : 300);
  const after = latest();
  expect(children.indexOf(item) + lap * children.length - after.position).toBeCloseTo(offset, 12);
  expect(after.velocity).toBe(before.velocity);
});

it.each([false, true])('keeps surviving visible objects in place when the stale anchor leaves mid-transition (loop: %s)', loop => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ loop, onPreview: preview });
  const latest = () => preview.mock.lastCall![0];
  paint(0);
  carousel.go(2);
  paint(320);
  const before = { ...latest() };
  expect(before.position).toBeCloseTo(1.4815, 3);
  expect(before.velocity).toBeGreaterThan(0);
  const offsets = new Map(children.map((item, slot) => [item.item, slot - before.position]));
  children.splice(0, 1);
  carousel.refresh();
  paint(320);
  const after = latest();
  expect(after.position).toBeCloseTo(before.position - 1, 12);
  expect(after.velocity).toBe(before.velocity);
  expect(children[0].item).toBe(1);
  expect(0 - after.position).toBeCloseTo(offsets.get(1)!, 12);
  expect(1 - after.position).toBeCloseTo(offsets.get(2)!, 12);
});

it('settles a looping two-item list shrunk to one item mid-wrap at position 0', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ loop: true, index: 1, onPreview: preview }, { count: 2 });
  const latest = () => preview.mock.lastCall![0];
  paint(0);
  carousel.next();
  paint(96);
  const before = { ...latest() };
  expect(before.position).toBeGreaterThan(1);
  expect(before.velocity).toBeGreaterThan(0);
  children.splice(0, 1);
  carousel.refresh();
  paint(96);
  expect(latest().position).toBeCloseTo(before.position - 1, 12);
  expect(latest().velocity).toBe(before.velocity);
  paint(96 + 400);
  expect(latest()).toEqual({ position: 0, velocity: 0, moving: false, settledIndex: 0 });
});

it('stays still when a looping list settled after a wrap shrinks to one item', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ loop: true, index: 1, onPreview: preview }, { count: 2 });
  const latest = () => preview.mock.lastCall![0];
  paint(0);
  carousel.next();
  paint(400);
  expect(latest()).toEqual({ position: 2, velocity: 0, moving: false, settledIndex: 0 });
  children.splice(1, 1);
  carousel.refresh();
  paint(400);
  expect(latest()).toEqual({ position: 0, velocity: 0, moving: false, settledIndex: 0 });
});

it('keeps the surviving item in place when the anchor leaves mid-wrap as the list shrinks to one', () => {
  const preview = vi.fn<(preview: CarouselPreview) => void>();
  const { carousel, children, paint } = setup({ loop: true, index: 1, onPreview: preview }, { count: 2 });
  const latest = () => preview.mock.lastCall![0];
  paint(0);
  carousel.next();
  paint(96);
  const before = { ...latest() };
  expect(before.position).toBeGreaterThan(1);
  expect(before.velocity).toBeGreaterThan(0);
  children.splice(1, 1);
  carousel.refresh();
  paint(96);
  expect(latest().position).toBeCloseTo(before.position - 2, 12);
  expect(0 - latest().position).toBeCloseTo(2 - before.position, 12);
  expect(latest().velocity).toBe(before.velocity);
  expect(latest().moving).toBe(true);
  paint(96 + 400);
  expect(latest()).toEqual({ position: 0, velocity: 0, moving: false, settledIndex: 0 });
});

it.each([false, true])('bounds outgoing displacement and acceleration in random frame sequences (loop: %s)', loop => {
  for (let seed = 1; seed <= 48; seed++) {
    let randomState = seed;
    const random = (limit: number) => {
      randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
      return Math.floor(randomState / 2 ** 32 * limit);
    };
    let sample!: CarouselPreview;
    const options: CarouselOptions = { loop, onPreview: preview => { sample = preview; } };
    const { carousel, children, paint, track, scroll, resize } = setup(options);
    let time = 100;
    let width = 100;
    let outgoing = 0;
    let dragging = false;
    paint(time);
    for (let frame = 0; frame < 180; frame++) {
      const before = sample;
      const calm = options.instant;
      const oldCount = children.length;
      const oldSlot = children.findIndex(item => item.item === outgoing);
      const lap = loop ? Math.round((before.position - oldSlot) / oldCount) : 0;
      const offset = oldSlot + lap * oldCount - before.position;
      const visibleBefore = children.map((item, at) => {
        const entryLap = loop && oldCount ? Math.round((before.position - at) / oldCount) : 0;
        const unwrapped = at + entryLap * oldCount;
        return { id: item.item, oldSlot: at, lap: entryLap, offset: unwrapped - before.position };
      }).filter(entry => Math.abs(entry.offset) < 1);
      let edit: { slot: number; kind: 'insert' | 'remove' } | undefined;
      const operation = random(13);
      switch (operation) {
        case 0: carousel.next(); dragging = false; break;
        case 1: carousel.previous(); dragging = false; break;
        case 2: carousel.go(random(children.length)); dragging = false; break;
        case 3:
          children.splice(0, children.length, ...children.map(item => ({ ...item })));
          carousel.syncMotion();
          carousel.refresh();
          dragging = false;
          break;
        case 4:
          if (children.length < 8) {
            const item = seed * 1000 + frame;
            const at = random(children.length + 1);
            children.splice(at, 0, { ...children[0], item, getAttribute: () => String(item) });
            edit = { slot: at, kind: 'insert' };
            carousel.refresh();
            dragging = false;
          }
          break;
        case 5:
          if (children.length > 2) {
            const at = random(children.length);
            children.splice(at, 1);
            edit = { slot: at, kind: 'remove' };
            carousel.refresh();
            dragging = false;
          }
          break;
        case 6:
          width = 80 + random(160);
          resize(width);
          scroll(width * carousel.index);
          dragging = false;
          break;
        case 7:
          pointer(track, 'pointerdown', 0, 'mouse');
          scroll(random(width * (children.length - 1)));
          break;
        case 8:
          if (!dragging) {
            pointer(track, 'pointerdown', 100);
            pointer(track, 'pointermove', 80);
            dragging = true;
          }
          pointer(track, 'pointermove', random(160));
          break;
        case 9:
          pointer(track, 'pointerup', random(160));
          dragging = false;
          break;
        case 10:
          options.instant = !calm;
          carousel.syncMotion();
          break;
        case 11: scroll(random(width * (children.length - 1)), true); break;
      }
      const elapsed = 4 + random(35);
      time += elapsed;
      paint(time);
      const slot = children.findIndex(item => item.item === outgoing);
      if (slot >= 0) {
        const nextOffset = slot + lap * children.length - sample.position;
        const displacement = nextOffset - offset;
        const acceleration = 0.00035;
        const context = `seed ${seed}, frame ${frame}, operation ${operation}`;
        expect(Math.abs(sample.velocity), context).toBeLessThanOrEqual(0.012);
        expect(Math.abs(sample.velocity - before.velocity), context).toBeLessThanOrEqual(acceleration * elapsed + 1e-9);
        expect(Math.abs(displacement + before.velocity * elapsed), context)
          .toBeLessThanOrEqual(acceleration * elapsed ** 2 / 2 + 1e-9);
        expect(Math.abs(displacement), context).toBeLessThanOrEqual(0.012 * elapsed + 1e-9);
      }
      // Every other visible survivor must be just as continuous. An edit that
      // separates an object from the outgoing anchor legitimately remaps its
      // slot by one (a single position cannot preserve both sides), and a
      // different lap remaps by a whole cycle, so those objects are skipped
      // only while the anchor itself survives to be checked above.
      for (const entry of visibleBefore) {
        if (entry.id === outgoing) continue;
        const entrySlot = children.findIndex(item => item.item === entry.id);
        if (entrySlot < 0) continue;
        if (slot >= 0) {
          if (entry.lap !== lap) continue;
          if (edit) {
            const side = (at: number) => edit!.kind === 'insert' ? at >= edit!.slot : at > edit!.slot;
            if (side(entry.oldSlot) !== side(oldSlot)) continue;
          }
        }
        const entryOffset = entrySlot + entry.lap * children.length - sample.position;
        const entryDisplacement = entryOffset - entry.offset;
        const entryContext = `seed ${seed}, frame ${frame}, operation ${operation}, item ${entry.id}`;
        expect(Math.abs(entryDisplacement + before.velocity * elapsed), entryContext)
          .toBeLessThanOrEqual(0.00035 * elapsed ** 2 / 2 + 1e-9);
        expect(Math.abs(entryDisplacement), entryContext).toBeLessThanOrEqual(0.012 * elapsed + 1e-9);
      }
      if (slot < 0 || !sample.moving) outgoing = children[sample.settledIndex].item;
    }
    carousel.destroy();
  }
});

it('requests the destination, then the neighbour in the travel direction, then the other', () => {
  const onLoadOrder = vi.fn<(indices: readonly number[]) => void>();
  const { carousel, paint } = setup({ loop: true, onLoadOrder });
  paint();
  carousel.previous();
  paint(16);
  carousel.next();
  paint(32);
  carousel.go(2);
  paint(48);
  paint(64);
  expect(onLoadOrder.mock.calls).toEqual([[[0, 1, 4]], [[4, 3, 0]], [[0, 1, 4]], [[2, 3, 1]]]);
});

it('does not wrap prefetches at the ends of a non-looping track', () => {
  const onLoadOrder = vi.fn<(indices: readonly number[]) => void>();
  const { carousel, paint } = setup({ onLoadOrder }, { count: 2 });
  paint();
  carousel.next();
  paint(16);
  expect(onLoadOrder.mock.calls).toEqual([[[0, 1]], [[1, 0]]]);
});

it('reports motion until native scrolling stops, including with reduced motion', () => {
  const onPreview = vi.fn<(preview: CarouselPreview) => void>();
  const { paint, scroll } = setup({ onPreview }, { reduced: true });
  paint();
  scroll(60);
  paint(300);
  expect(onPreview.mock.lastCall![0].moving).toBe(true);
  scroll(100, true);
  paint(320);
  expect(onPreview.mock.lastCall![0].moving).toBe(false);
});
