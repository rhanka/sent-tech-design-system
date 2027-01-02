import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import type { CarouselController, CarouselPreview } from "@sentropic/design-system-carousel-core";
import Carousel, { type CarouselProps } from "./Carousel.svelte";
import CarouselFixture, { type CarouselFixtureProps } from "./CarouselFixture.svelte";

const background = createRawSnippet(() => ({ render: () => `<canvas data-testid="stage"></canvas>` }));

const items = [
  { id: "alpha", label: "Alpha", image: { src: "/alpha.webp", alt: "Alpha" } },
  { id: "beta", label: "Beta", image: { src: "/beta.webp", alt: "Beta" } },
  { id: "gamma", label: "Gamma", image: { src: "/gamma.webp", alt: "Gamma" } },
];

function harness(stageAvailable: boolean) {
  let controller: CarouselController | null = null;
  const props: CarouselProps & CarouselFixtureProps = {
    label: "Ships",
    items,
    background,
    stageAvailable,
  };
  Object.defineProperty(props, "control", {
    get: () => controller,
    set: (value: CarouselController | null) => { controller = value; },
    configurable: true,
  });
  return { props, controller: () => controller };
}

describe("Carousel (svelte)", () => {
  it("renders dots, announcement and the 2D fallback while the stage is unavailable", async () => {
    const { props } = harness(false);
    const { container } = render(Carousel, { props });
    await waitFor(() => expect(container.querySelectorAll(".st-carousel__dots button")).toHaveLength(3));
    expect(container.querySelector("[data-stage='2d']")).toBeTruthy();
    expect(container.querySelectorAll("img.st-carousel__image")).toHaveLength(3);
    expect(container.querySelector(".st-carousel__announcement")?.textContent).toBe("Alpha, 1 of 3");
    expect(container.querySelector("[aria-current='true']")?.getAttribute("aria-label")).toBe("Alpha, 1 of 3");
  });

  it("syncs motion when the stage comes back, not only when it becomes calm", async () => {
    const onPreview = vi.fn<(preview: CarouselPreview) => void>();
    const { props, controller } = harness(false);
    props.onPreview = onPreview;
    const { container } = render(CarouselFixture, { props });
    await waitFor(() => expect(controller()).toBeTruthy());
    await waitFor(() => expect(onPreview).toHaveBeenCalledWith(
      expect.objectContaining({ position: 0, velocity: 0, moving: false, settledIndex: 0 }),
    ));
    onPreview.mockClear();

    await fireEvent.click(container.querySelector("button")!);
    await waitFor(() => expect(container.querySelector("[data-stage='3d']")).toBeTruthy());
    await waitFor(() => expect(onPreview).toHaveBeenCalledWith(
      expect.objectContaining({ position: 0, velocity: 0, moving: false, settledIndex: 0 }),
    ));
  });

  it("routes dot clicks through the shared controller", async () => {
    const { props, controller } = harness(true);
    const { container } = render(Carousel, { props });
    await waitFor(() => expect(controller()).toBeTruthy());
    const go = vi.spyOn(controller()!, "go");
    const dot = container.querySelectorAll(".st-carousel__dots button")[1];
    await fireEvent.click(dot);
    expect(go).toHaveBeenCalledWith(1);
  });
});
