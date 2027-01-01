import { describe, expect, it } from "vitest";
import { slotPose } from "./pose.js";
import type { CarouselSlide } from "./presentation.js";
import { StageWaiting } from "./waiting.js";

function setup(mode: "image" | "hold" = "image", reduced = false) {
  const items: CarouselSlide[] = [
    { id: "blue", label: "Blue", readiness: "pending", image: { src: "blue.webp", alt: "Blue" } },
    { id: "green", label: "Green", readiness: "pending", image: { src: "green.webp", alt: "Green" } },
  ];
  const waiting = new StageWaiting();
  return { items, update: (index = 0, moving = false, now = 0, requested = index, position = index) =>
    waiting.update(items, { position, moving, settledIndex: index, velocity: 0 }, requested, mode, 1000, now, reduced) };
}

describe("stage readiness", () => {
  it("keeps the still during motion and reveals once at the same pose", () => {
    const { items, update } = setup();
    const before = update(0, false, 0, 0, 2).display!;
    items[0].readiness = "ready";
    expect(update(0, true, 400, 0, 2.2)).toMatchObject({ display: before, reveal: false });
    const rest = update(0, false, 500, 0, 2);
    expect(rest).toMatchObject({ display: { id: "blue", kind: "model", position: 2 }, reveal: true });
    const pose = (position: number) => slotPose(2 - position, 112, 0.25, 0.55, 0.28);
    expect(pose(rest.display!.position)).toEqual(pose(before.position));
    expect(update(0, false, 516, 0, 2).reveal).toBe(false);
  });

  it("ignores a completion for a slide the user has left", () => {
    const { items, update } = setup();
    update();
    expect(update(1, false, 300).display?.id).toBe("green");
    items[0].readiness = "ready";
    expect(update(1, false, 500)).toMatchObject({ display: { id: "green", kind: "image" }, reveal: false });
  });

  it("keeps the picture on failure", () => {
    const { items, update } = setup();
    const before = update().display;
    items[0].readiness = "failed";
    expect(update()).toMatchObject({ display: before, reveal: false, progress: false });
  });

  it("reveals after a full loop back to the same item at a new turn", () => {
    const { items, update } = setup();
    update(0, false, 0, 0, 0);
    items[0].readiness = "ready";
    expect(update(0, true, 100, 0, 1.5).reveal).toBe(false);
    expect(update(0, false, 200, 0, 2)).toMatchObject({ display: { id: "blue", kind: "model", position: 2 }, reveal: true });
  });

  it("switches directly at rest with reduced motion", () => {
    const { items, update } = setup("image", true);
    expect(update().display?.kind).toBe("image");
    items[0].readiness = "ready";
    expect(update()).toMatchObject({ display: { kind: "model" }, reveal: false });
  });

  it.each(["hold", "image"] as const)("holds the outgoing model while the title can advance (%s)", mode => {
    const { items, update } = setup(mode);
    items[0].readiness = "ready";
    if (mode === "image") delete items[1].image;
    const outgoing = update().display;
    expect(update(0, true, 100, 1)).toMatchObject({ display: outgoing, remaining: 1000, progress: true });
    expect(update(1, false, 1100)).toMatchObject({ display: outgoing, remaining: 0, progress: true });
    items[1].readiness = "ready";
    expect(update(1, true, 1300)).toMatchObject({ display: outgoing, remaining: 0, progress: false });
    expect(update(1, false, 1400)).toMatchObject({ display: { id: "green", kind: "model" }, reveal: false });
  });
});
