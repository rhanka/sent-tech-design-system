import { createCarousel } from "./core.js";
import type { CarouselOptions } from "./core.js";

export interface CarouselSlide {
  id: string;
  label: string;
  image?: { src: string; alt: string };
  lockedReason?: string;
}

export interface CarouselLabels {
  carousel: string;
  item: string;
  previous: string;
  next: string;
  position: (number: number, total: number) => string;
}

export interface CarouselPresentationOptions extends CarouselOptions {
  /** Used when a different list is mounted or listKey changes. */
  listKey?: string;
  /** Show individual slide buttons. Defaults to true. */
  dots?: boolean;
  labels?: CarouselLabels;
  /** Set false if the host cannot render its stage, including on context loss. */
  stageAvailable?: boolean;
}

export const carouselLabels: CarouselLabels = {
  carousel: "carousel",
  item: "slide",
  previous: "Previous",
  next: "Next",
  position: (number, total) => `${number} of ${total}`,
};

export function carouselItemLabel(items: readonly CarouselSlide[], index: number, labels = carouselLabels) {
  return `${items[index].label}, ${labels.position(index + 1, items.length)}`;
}

/** The initial state for server rendering and before the browser measures the track. */
export function carouselInitialIndex(count: number, index = 0) {
  return count ? Math.max(0, Math.min(count - 1, Math.round(index) || 0)) : -1;
}

/** Common adapter lifecycle for measurement, focus and presentation state. */
export function mountCarousel(track: HTMLElement, options: () => CarouselOptions) {
  const { index } = options();
  let active = -1;
  function setActive(index: number) {
    active = index;
    const focus = track.ownerDocument.activeElement;
    if (focus !== track && track.contains(focus) && !track.children[index]?.contains(focus)) {
      track.focus({ preventScroll: true });
    }
    Array.from(track.children).forEach((item, i) => {
      item.toggleAttribute("inert", i !== index);
    });
  }

  const controller = createCarousel(track, {
    index,
    get loop() { return options().loop; },
    disabled: index => Boolean(options().disabled?.(index)),
    get instant() { return options().instant; },
    onPosition: (position, wrapped) => options().onPosition?.(position, wrapped),
    onPreview: preview => options().onPreview?.(preview),
    onSettle: index => {
      setActive(index);
      options().onSettle?.(index);
    },
  });
  const view = track.ownerDocument.defaultView;
  let width = track.getBoundingClientRect().width;
  const observer = view && typeof view.ResizeObserver === "function" ? new view.ResizeObserver(() => {
    const measured = track.getBoundingClientRect().width;
    if (measured === width) return;
    width = measured;
    controller.refresh();
  }) : undefined;
  observer?.observe(track);

  return {
    controller,
    refresh() {
      controller.refresh();
      setActive(active);
    },
    destroy() {
      observer?.disconnect();
      controller.destroy();
    },
  };
}
