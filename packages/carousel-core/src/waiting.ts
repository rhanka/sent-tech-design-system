import type { CarouselPreview } from "./core.js";
import type { CarouselSlide } from "./presentation.js";

export type CarouselReadiness = "ready" | "pending" | "failed";
export type CarouselWaiting = "image" | "hold";

export interface CarouselStage {
  /** The full model the host may draw. Null while a still picture or no model is shown. */
  modelId: string | null;
  /** The logical position of the displayed item's rest pose, including its loop turn. */
  position: number;
}

type Display = {
  id: string;
  position: number;
  kind: "model" | "image";
  image?: CarouselSlide["image"];
};

export class StageWaiting {
  private display?: Display;
  private requested?: string;
  private requestedAt = 0;

  update(items: readonly CarouselSlide[], preview: CarouselPreview, requested: number,
    waiting: CarouselWaiting, delay: number, now: number, reduced: boolean) {
    const destination = items[requested];
    if (this.requested !== destination?.id) {
      this.requested = destination?.id;
      this.requestedAt = now;
    }
    if (this.display && !items.some(item => item.id === this.display?.id)) this.display = undefined;

    const current = items[preview.settledIndex];
    const picture = waiting === "image" || current?.readiness === "failed" ? current?.image : undefined;
    const previous = this.display;
    if (current && !preview.moving) {
      const position = Math.round(preview.position);
      if (current.readiness === "pending" || current.readiness === "failed") {
        if (picture) this.display = { id: current.id, position, kind: "image", image: picture };
      } else {
        this.display = { id: current.id, position, kind: "model" };
      }
    }

    const hold = destination?.readiness === "pending" && (waiting === "hold" || !destination.image);
    const remaining = hold ? Math.max(0, this.requestedAt + delay - now) : 0;
    const display = this.display;
    const reveal = !reduced && previous?.kind === "image" && display?.kind === "model" &&
      previous.id === display.id &&
      (previous.position === display.position ||
        (items.length > 0 && (display.position - previous.position) % items.length === 0));
    return { display, reveal, remaining, progress: hold };
  }
}
