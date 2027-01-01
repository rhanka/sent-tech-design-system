import { createCarousel } from "./core.js";
import type { CarouselOptions, CarouselPreview } from "./core.js";
import { StageWaiting } from "./waiting.js";
import type { CarouselReadiness, CarouselStage, CarouselWaiting } from "./waiting.js";

export type { CarouselReadiness, CarouselStage, CarouselWaiting } from "./waiting.js";

export interface CarouselSlide {
  id: string;
  label: string;
  image?: { src: string; alt: string };
  lockedReason?: string;
  /** Omit for a model that is already ready. Pending images must depict the full model at rest. */
  readiness?: CarouselReadiness;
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
  /** Defaults to image. An item without a picture uses hold. */
  waiting?: CarouselWaiting;
  /** Maximum time to defer selection feedback in hold mode, in milliseconds. Defaults to 1000. */
  holdDelay?: number;
  /** Draw only this model in a readiness-managed stage. */
  onStage?: (stage: CarouselStage) => void;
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

/** Track readiness changes independently of slide layout and callback identity. */
export function carouselWaitingKey(items: readonly CarouselSlide[], staged: boolean,
  waiting?: CarouselWaiting, delay?: number) {
  return staged ? JSON.stringify([waiting, delay, items.map(item => [item.readiness, item.image?.src])]) : "";
}

/** Common adapter lifecycle for measurement, focus and presentation state. */
export function mountCarousel(track: HTMLElement, options: () => CarouselPresentationOptions & { items?: readonly CarouselSlide[]; staged?: boolean }) {
  const { index } = options();
  const view = track.ownerDocument.defaultView!;
  const stage = track.parentElement;
  const reduced = view.matchMedia?.("(prefers-reduced-motion: reduce)");
  let waiting = new StageWaiting();
  let overlay: { layer: HTMLDivElement; image: HTMLImageElement; mark: HTMLSpanElement } | undefined;
  let fade: Animation | undefined;
  let timer = 0;
  let requested = index ?? 0;
  let selected = -1;
  let preview: CarouselPreview | undefined;
  let lastStage: CarouselStage | undefined;
  let active = -1;
  function setActive(index: number, refresh = false) {
    const changed = index !== active;
    if (!changed && !refresh) return;
    active = index;
    const focus = track.ownerDocument.activeElement;
    if (focus !== track && track.contains(focus) && !track.children[index]?.contains(focus)) {
      track.focus({ preventScroll: true });
    }
    Array.from(track.children).forEach((item, i) => {
      item.toggleAttribute("inert", i !== index);
    });
    if (changed) options().onSettle?.(index);
  }

  function updateStage() {
    view.clearTimeout(timer);
    const { items, staged, waiting: mode = "image", holdDelay = 1000, onStage } = options();
    if (!stage || !staged || !items?.some(item => item.readiness !== undefined)) {
      if (overlay) {
        fade?.cancel();
        fade = undefined;
        overlay.layer.remove();
        overlay = undefined;
        stage?.removeAttribute("data-carousel-awaiting-model");
        waiting = new StageWaiting();
        lastStage = undefined;
        onStage?.({ modelId: null, position: 0 });
      }
      setActive(selected);
      return;
    }
    if (!preview) return;
    if (!overlay) {
      const layer = track.ownerDocument.createElement("div");
      layer.className = "st-carousel__waiting";
      layer.setAttribute("aria-hidden", "true");
      const image = track.ownerDocument.createElement("img");
      image.className = "st-carousel__still";
      image.alt = "";
      image.hidden = true;
      const mark = track.ownerDocument.createElement("span");
      mark.className = "st-carousel__progress";
      layer.append(image, mark);
      stage.append(layer);
      overlay = { layer, image, mark };
    }
    const { display, reveal, remaining, progress } = waiting.update(
      items, preview, requested, mode, Math.max(0, holdDelay), view.performance.now(), Boolean(reduced?.matches),
    );
    const next = { modelId: display?.kind === "model" ? display.id : null, position: display?.position ?? 0 };
    if (fade && next.modelId !== lastStage?.modelId) {
      fade.cancel();
      fade = undefined;
    }
    if (!lastStage || next.modelId !== lastStage.modelId || next.position !== lastStage.position) {
      lastStage = next;
      onStage?.(next);
    }
    stage.toggleAttribute("data-carousel-awaiting-model", next.modelId === null);
    const { image, mark } = overlay;
    mark.hidden = !progress;
    if (display?.kind === "image" && display.image) {
      fade?.cancel();
      fade = undefined;
      if (image.getAttribute("src") !== display.image.src) image.src = display.image.src;
      image.hidden = false;
    } else if (reveal && !image.hidden && image.complete && image.naturalWidth && image.animate) {
      const transition = image.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
      fade = transition;
      transition.onfinish = () => {
        image.hidden = true;
        transition.cancel();
        fade = undefined;
      };
    } else if (!fade || reduced?.matches) {
      fade?.cancel();
      fade = undefined;
      image.hidden = true;
    }
    if (remaining > 0 && Number.isFinite(remaining) && items[active]) timer = view.setTimeout(() => controller.syncMotion(), remaining);
    else if (selected !== active &&
      (selected === requested || (preview && !preview.moving && selected === preview.settledIndex))) setActive(selected);
  }

  const controller = createCarousel(track, {
    index,
    get loop() { return options().loop; },
    disabled: index => Boolean(options().disabled?.(index)),
    get instant() { return options().instant; },
    onPosition: (position, wrapped) => options().onPosition?.(position, wrapped),
    onLoadOrder: order => {
      requested = order[0] ?? -1;
      options().onLoadOrder?.(order);
    },
    onPreview: sample => {
      preview = sample;
      options().onPreview?.(sample);
      updateStage();
    },
    onSettle: index => {
      selected = index;
      const current = options();
      if (!stage || !current.staged || !current.items?.some(item => item.readiness !== undefined)) setActive(index);
    },
  });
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
      setActive(active, true);
    },
    destroy() {
      observer?.disconnect();
      view.clearTimeout(timer);
      fade?.cancel();
      overlay?.layer.remove();
      stage?.removeAttribute("data-carousel-awaiting-model");
      controller.destroy();
    },
  };
}
