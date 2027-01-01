// Adapted from STP Games. See NOTICE and LICENSE for attribution.
import { PreviewMotion } from './pose.js';

export interface CarouselPreview {
  /** Logical position, unwrapped in a loop and rebased if the outgoing item moves within the list. */
  position: number;
  /** Logical slots per millisecond. */
  velocity: number;
  moving: boolean;
  settledIndex: number;
}

export interface CarouselOptions {
  index?: number;
  loop?: boolean;
  disabled?: (index: number) => boolean;
  instant?: boolean;
  onPosition?: (position: number, wrapped?: number) => void;
  onPreview?: (preview: CarouselPreview) => void;
  /** Current destination followed by its neighbours in travel order. */
  onLoadOrder?: (indices: readonly number[]) => void;
  onSettle?: (index: number) => void;
}

export interface CarouselController {
  go(index: number, how?: 'smooth' | 'instant'): void;
  next(): void;
  previous(): void;
  readonly index: number;
  readonly position: number;
  refresh(): void;
  reset(index: number): void;
  syncMotion(): void;
  destroy(): void;
}

export function createCarousel(track: HTMLElement, options: CarouselOptions = {}): CarouselController {
  const view = track.ownerDocument.defaultView!;
  const reducedMotion = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const hasScrollEnd = 'onscrollend' in track;
  let items: Element[] = [];
  let identities: (string | Element)[] = [];
  let anchor = -1;
  let index = -1;
  let target: number | undefined;
  let step = 1;
  let direction = 1;
  let frame = 0;
  let timer = 0;
  let wheelTimer = 0;
  let padFrame = 0, padDirection = 0;
  let lastPosition = NaN;
  let travelDirection = 1;
  let lastLoadOrder: { indices: number[]; ids: (string | Element)[] } | undefined;
  let wrapped = 0;
  let turn = 0;
  const motion = new PreviewMotion(0);
  let lastReport: CarouselPreview | undefined;
  let emitPreview = false;
  let scrolling = false;
  const instant = () => Boolean(reducedMotion?.matches || options.instant);
  let destroyed = false;
  let touch: { id: number; x: number; y: number; from: number; position: number; grabbed: number; dragging: boolean } | undefined;

  const clamp = (value: number) => Math.max(0, Math.min(value, items.length - 1));
  const position = () => {
    const raw = clamp(direction * track.scrollLeft / step);
    const slot = Math.round(raw);
    return Math.abs(raw - slot) < Math.min(1 / step, 0.01) ? slot : raw;
  };
  function retarget(value: number, trackDirection = true) {
    if (trackDirection && value !== motion.target) travelDirection = Math.sign(value - motion.target);
    motion.retarget(value, view.performance.now());
  }

  function reportLoadOrder() {
    if (!options.onLoadOrder) return;
    const current = target ?? Math.round(position());
    const order = [current, current + travelDirection, current - travelDirection]
      .map(slot => options.loop && items.length ? (slot + items.length) % items.length : slot)
      .filter((slot, at, slots) => slot >= 0 && slot < items.length && slots.indexOf(slot) === at);
    const ids = order.map(slot => identities[slot]);
    if (ids.length === lastLoadOrder?.ids.length &&
        ids.every((id, at) => id === lastLoadOrder?.ids[at] && order[at] === lastLoadOrder.indices[at])) return;
    lastLoadOrder = { indices: order, ids };
    emitPreview = true;
    options.onLoadOrder(order);
  }
  const logical = (value: number) => value + turn * items.length;
  function reportPosition() {
    if (frame || destroyed) return;
    frame = view.requestAnimationFrame(now => {
      frame = 0;
      const next = position();
      const turns = wrapped;
      wrapped = 0;
      if (next !== lastPosition || turns) {
        lastPosition = next;
        if (turns) options.onPosition?.(next, turns);
        else options.onPosition?.(next);
      }
      if (destroyed) return;
      reportLoadOrder();
      if (destroyed) return;
      const calm = Boolean(reducedMotion?.matches);
      if (calm) {
        turn = 0;
        retarget(target ?? position(), false);
      }
      motion.advance(now, calm);
      if (!motion.moving && target === undefined && !touch?.dragging) anchor = index;
      const preview = {
        position: motion.position,
        velocity: motion.velocity,
        moving: scrolling || !!touch?.dragging || (!calm && (motion.moving || target !== undefined)),
        settledIndex: index,
      };
      if (emitPreview || !lastReport || preview.position !== lastReport.position ||
          preview.velocity !== lastReport.velocity || preview.moving !== lastReport.moving ||
          preview.settledIndex !== lastReport.settledIndex) {
        emitPreview = false;
        lastReport = preview;
        options.onPreview?.(preview);
      }
      if (motion.moving) reportPosition();
    });
  }

  function settle(item: number) {
    target = undefined;
    reportPosition();
    updateSelection(item);
  }

  function updateSelection(item: number) {
    if (item === index) return;
    index = item;
    options.onSettle?.(index);
  }

  function move(position: number, behavior: ScrollBehavior) {
    const left = position * step * direction;
    if (behavior === 'instant') scrolling = false;
    if (typeof track.scrollTo === 'function') track.scrollTo({ left, behavior });
    else track.scrollLeft = left;
    reportPosition();
  }

  function go(item: number, how: 'smooth' | 'instant' = 'smooth') {
    if (destroyed || !Number.isInteger(item) || item < 0 || item >= items.length) return;
    clearTouch();
    retarget(logical(item));
    if (how === 'instant' || instant() || Math.abs(position() - item) * step < 1) {
      move(item, 'instant');
      settle(item);
    } else {
      target = item;
      move(item, 'smooth');
    }
  }

  function advance(delta: number) {
    const item = (target ?? index) + delta;
    if (item >= 0 && item < items.length) go(item);
    else if (options.loop && items.length > 1) wrap(item);
  }

  function wrap(item: number) {
    const delta = item < 0 ? -1 : 1;
    if (!reducedMotion?.matches) turn += delta;
    if (!instant()) wrapped += delta;
    go(item < 0 ? items.length - 1 : 0, 'instant');
    travelDirection = delta;
  }

  function measure() {
    if (items.length < 2) return 1;
    return Math.abs(items[1].getBoundingClientRect().left - items[0].getBoundingClientRect().left) || 1;
  }

  function stop() {
    if (touch?.dragging) return;
    scrolling = false;
    // The browser snaps again at the new size before anyone calls refresh: keep the item, not the old distance.
    if (Math.abs(measure() - step) > 0.5) return refresh();
    retarget(logical(position()), false);
    settle(items.length ? Math.round(position()) : -1);
    reportPosition();
  }

  function scroll() {
    if (Math.abs(measure() - step) > 0.5) return refresh();
    // Native smooth scrolling reports intermediate offsets without identifying
    // their source. Follow the track after a pointer grab or after scrollend.
    scrolling = position() !== index || target !== undefined;
    if (target === undefined) retarget(logical(position()));
    reportPosition();
    if (hasScrollEnd) return;
    view.clearTimeout(timer);
    timer = view.setTimeout(stop, 150);
  }

  function key(event: KeyboardEvent) {
    if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    switch (event.key) {
      case 'ArrowLeft': advance(-direction); break;
      case 'ArrowRight': advance(direction); break;
      case 'Home': go(0); break;
      case 'End': go(items.length - 1); break;
      default: return;
    }
    event.preventDefault();
  }

  function wheel(event: WheelEvent) {
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if ((!horizontal && !event.shiftKey) || event.ctrlKey || items.length < 2) return;
    const distance = horizontal ? event.deltaX : event.deltaY;
    if (!distance) return;
    event.preventDefault();
    if (!wheelTimer) advance(direction * Math.sign(distance));
    view.clearTimeout(wheelTimer);
    wheelTimer = view.setTimeout(() => { wheelTimer = 0; }, 140);
  }

  function readPad() {
    const pad = Array.from(view.navigator?.getGamepads?.() ?? []).find(pad => pad?.mapping === 'standard');
    const axis = pad?.axes[0] ?? 0;
    const next = pad?.buttons[14]?.pressed || axis < -0.65 ? -1 : pad?.buttons[15]?.pressed || axis > 0.65 ? 1 : 0;
    if (next && next !== padDirection && track === track.ownerDocument.activeElement) advance(direction * next);
    padDirection = next;
    padFrame = pad && !destroyed ? view.requestAnimationFrame(readPad) : 0;
  }

  function connectPad() {
    if (!padFrame) padFrame = view.requestAnimationFrame(readPad);
  }

  function takeOverScroll() {
    if (target === undefined) return;
    target = undefined;
    retarget(logical(position()));
    reportPosition();
  }

  function startTouch(event: PointerEvent) {
    if (event.pointerType !== 'touch') {
      takeOverScroll();
      return;
    }
    if (!event.isPrimary || items.length < 2) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, from: index,
      position: 0, grabbed: 0, dragging: false };
  }

  function dragTouch(event: PointerEvent) {
    if (event.pointerId !== touch?.id) return;
    const distance = direction * (touch.x - event.clientX);
    if (!touch.dragging) {
      const vertical = Math.abs(event.clientY - touch.y);
      if (vertical >= 10 && vertical > Math.abs(distance)) {
        touch = undefined;
        return;
      }
      if (Math.abs(distance) < Math.max(10, vertical)) return;
      touch.position = position();
      touch.from = Math.round(touch.position);
      takeOverScroll();
      retarget(logical(touch.position));
      touch.grabbed = distance;
      touch.dragging = true;
      track.setPointerCapture(event.pointerId);
      track.setAttribute('data-carousel-dragging', '');
      if (!instant()) move(touch.position, 'instant');
      return;
    }
    // Native touch momentum can pass an adjacent snap point on a fast flick.
    const progress = Math.max(-1, Math.min(1, (distance - touch.grabbed) / step));
    if (!instant()) {
      const grabbed = clamp(touch.position + progress);
      retarget(logical(grabbed));
      move(grabbed, 'instant');
    }
  }

  function clearTouch() {
    const previous = touch;
    touch = undefined;
    if (!previous?.dragging) return;
    track.removeAttribute('data-carousel-dragging');
    if (track.hasPointerCapture(previous.id)) track.releasePointerCapture(previous.id);
  }

  function endTouch(event: PointerEvent) {
    // The transfer from a touched child to the track also emits lostpointercapture.
    if (event.pointerId !== touch?.id || (event.type === 'lostpointercapture' && event.target !== track)) return;
    const { from, x, dragging } = touch;
    clearTouch();
    if (!dragging) return;
    const distance = direction * (x - event.clientX);
    const delta = event.type === 'pointerup' && Math.abs(distance) >= Math.min(48, step * 0.2)
      ? Math.sign(distance) : 0;
    const item = from + delta;
    if (options.loop && item !== clamp(item)) wrap(item);
    else go(clamp(item));
  }

  function refresh() {
    if (destroyed) return;
    clearTouch();
    view.clearTimeout(timer);
    const previousItems = items;
    const previousIdentities = identities;
    const previousStep = step;
    const previousDirection = direction;
    items = Array.from(track.children);
    identities = items.map(item => item.getAttribute('data-carousel-id') ?? item);
    direction = view.getComputedStyle(track).direction === 'rtl' ? -1 : 1;
    step = measure();
    const { disabled } = options;
    if (disabled) items.forEach((item, i) => item.setAttribute('aria-disabled', String(disabled(i))));
    const changed = items.length !== previousItems.length ||
      items.some((item, i) => item !== previousItems[i] || identities[i] !== previousIdentities[i]);
    // Bare tracks retain slot identity when all anonymous nodes are recreated.
    const sameAnonymousSlots = changed && items.length === previousItems.length &&
      previousIdentities.every(id => typeof id !== 'string' && !identities.includes(id)) &&
      identities.every(id => typeof id !== 'string');
    const retain = (at: number) => sameAnonymousSlots ? at : identities.indexOf(previousIdentities[at]);
    const retained = retain(index);
    const current = items.length ? Math.round(clamp(retained >= 0 ? retained : index >= 0 ? index : options.index ?? 0)) || 0 : -1;
    const pending = target === undefined ? undefined : retain(target);
    const destination = pending !== undefined && pending >= 0 ? pending : current;

    if (changed) {
      if (items.length < 2) turn = 0;
      const nextCycle = items.length < 2 ? 0 : items.length;
      const retainedAnchor = retain(anchor);
      const cycle = options.loop && previousItems.length
        ? Math.round((motion.position - anchor) / previousItems.length) : 0;
      if (anchor >= 0 && retainedAnchor >= 0) {
        motion.translate(retainedAnchor - anchor + cycle * (nextCycle - previousItems.length));
        anchor = retainedAnchor;
      } else {
        // The anchor may be a stale, already off-screen item: retaining the
        // surviving object nearest the preview keeps every visible pose.
        let fallback: { at: number; retained: number; lap: number; distance: number; targetDistance: number } | undefined;
        for (let at = 0; at < previousItems.length; at++) {
          const retainedAt = retain(at);
          if (retainedAt < 0) continue;
          const lap = options.loop ? Math.round((motion.position - at) / previousItems.length) : 0;
          const unwrapped = at + lap * previousItems.length;
          const distance = Math.abs(unwrapped - motion.position);
          const targetDistance = Math.abs(unwrapped - motion.target);
          if (!fallback || distance < fallback.distance ||
              (distance === fallback.distance && targetDistance < fallback.targetDistance)) {
            fallback = { at, retained: retainedAt, lap, distance, targetDistance };
          }
        }
        if (fallback && fallback.distance < 1) {
          motion.translate(fallback.retained - fallback.at +
            fallback.lap * (nextCycle - previousItems.length));
          anchor = current;
        } else {
          anchor = current;
          // No surviving object is visible, so no pose remains to retain.
          retarget(logical(Math.max(0, destination)), false);
          motion.jump();
        }
      }
    }

    if (!changed && step === previousStep && direction === previousDirection) {
      reportPosition();
      return;
    }

    if (pending !== undefined && pending >= 0 && !instant()) {
      if (Math.abs(position() - pending) * step < 1) {
        retarget(logical(pending), false);
        move(pending, 'instant');
        settle(pending);
        return;
      }
      target = pending;
      retarget(logical(pending), false);
      move(pending, 'smooth');
      updateSelection(current);
    } else {
      const at = Math.max(0, destination);
      retarget(logical(at), false);
      move(at, 'instant');
      settle(destination);
    }
  }

  const changeMotion = () => {
    if (instant() && target !== undefined) go(target, 'instant');
    emitPreview = true;
    reportPosition();
  };
  reducedMotion?.addEventListener?.('change', changeMotion);
  track.addEventListener('scroll', scroll, { passive: true });
  track.addEventListener('scrollend', stop);
  track.addEventListener('keydown', key);
  track.addEventListener('wheel', wheel, { passive: false });
  if (typeof view.navigator?.getGamepads === 'function') {
    view.addEventListener('gamepadconnected', connectPad);
    connectPad();
  }
  track.addEventListener('pointerdown', startTouch);
  track.addEventListener('pointermove', dragTouch);
  track.addEventListener('pointerup', endTouch);
  track.addEventListener('pointercancel', endTouch);
  track.addEventListener('lostpointercapture', endTouch);
  // Seed the first frame from the initial selection, including an empty track.
  refresh();
  motion.jump();

  return {
    go,
    next: () => advance(1),
    previous: () => advance(-1),
    get index() { return index; },
    get position() { return position(); },
    refresh,
    reset(item) {
      if (destroyed) return;
      wrapped = 0;
      turn = 0;
      go(item, 'instant');
    },
    syncMotion: changeMotion,
    destroy() {
      destroyed = true;
      reducedMotion?.removeEventListener?.('change', changeMotion);
      clearTouch();
      view.cancelAnimationFrame(frame);
      view.clearTimeout(timer);
      view.clearTimeout(wheelTimer);
      view.cancelAnimationFrame(padFrame);
      view.removeEventListener?.('gamepadconnected', connectPad);
      track.removeEventListener('scroll', scroll);
      track.removeEventListener('scrollend', stop);
      track.removeEventListener('keydown', key);
      track.removeEventListener('wheel', wheel);
      track.removeEventListener('pointerdown', startTouch);
      track.removeEventListener('pointermove', dragTouch);
      track.removeEventListener('pointerup', endTouch);
      track.removeEventListener('pointercancel', endTouch);
      track.removeEventListener('lostpointercapture', endTouch);
    },
  };
}
