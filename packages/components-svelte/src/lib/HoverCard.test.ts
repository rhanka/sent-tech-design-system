/**
 * `HoverCard` — the DS-1…DS-3 frozen contract, DOM half (design §1.E).
 *
 * DS-1  the payload is the only content channel (no ids, no HTML);
 * DS-2  it opens on hover AND on keyboard focus, links itself to the trigger
 *       through `aria-describedby`, renders NOTHING when `described: false`,
 *       dismisses on Esc and never opens on a tap;
 * DS-3  it paints title, excerpt, property rows, a footer rule with the
 *       provenance line, and a truncation mark when the payload was trimmed.
 */
import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { describe, expect, it } from "vitest";
import type { HoverPayload } from "@sentropic/diagram-canvas";
import HoverCard from "./HoverCard.svelte";

const trigger = createRawSnippet(() => ({
  render: () => `<button type="button">Order history</button>`
}));

const payload: HoverPayload = {
  described: true,
  title: "Order history",
  excerpt: "Deprecated variant, see the successor.",
  properties: [
    { label: "Domain", value: "Finance" },
    { label: "Owner", value: "Data governance office" }
  ],
  provenance: "Registry X · §4.2",
  truncated: false
};

/** jsdom has no `PointerEvent`: dispatch one whose `pointerType` we control. */
const pointer = (element: Element, type: string, pointerType: string) => {
  const event = new Event(type);
  Object.defineProperty(event, "pointerType", { value: pointerType });
  element.dispatchEvent(event);
};

const hoverSurface = (container: HTMLElement): HTMLElement =>
  container.querySelector(".st-hoverCard__trigger") as HTMLElement;

const card = (container: HTMLElement): HTMLElement | null =>
  container.querySelector('[role="tooltip"]') as HTMLElement | null;

describe("HoverCard — DS-2 mechanics", () => {
  it("should open on pointer hover and close on pointer leave", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    expect(card(container)).toBeNull();
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await tick();
    expect(card(container)).not.toBeNull();
    pointer(hoverSurface(container), "pointerleave", "mouse");
    await tick();
    expect(card(container)).toBeNull();
  });

  it("should open on keyboard focus and describe the trigger it wraps", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    await fireEvent.focusIn(hoverSurface(container));
    const tooltip = card(container);
    expect(tooltip).not.toBeNull();
    // DS-2: the description is programmatically linked, not just adjacent.
    expect(button.getAttribute("aria-describedby")).toBe(tooltip?.id);
    await fireEvent.focusOut(hoverSurface(container));
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });

  it("should render nothing at all for described:false, even on hover", async () => {
    const { container } = render(HoverCard, {
      props: { payload: { described: false }, children: trigger }
    });
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await fireEvent.focusIn(hoverSurface(container));
    expect(card(container)).toBeNull();
    expect(container.querySelector("[data-hoverCard-title]")).toBeNull();
  });

  it("should dismiss on Esc and stay dismissed until the pointer leaves", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    const surface = hoverSurface(container);
    pointer(surface, "pointerenter", "mouse");
    await tick();
    expect(card(container)).not.toBeNull();

    await fireEvent.keyDown(window, { key: "Escape" });
    expect(card(container)).toBeNull();
    // Still hovered: an Esc dismissal is not undone by the hover that caused it…
    pointer(surface, "pointerenter", "mouse");
    await tick();
    expect(card(container)).toBeNull();
    // …only by leaving and coming back.
    pointer(surface, "pointerleave", "mouse");
    pointer(surface, "pointerenter", "mouse");
    await tick();
    expect(card(container)).not.toBeNull();
  });

  it("should never open on a touch tap, because a tap selects", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    pointer(hoverSurface(container), "pointerenter", "touch");
    await tick();
    expect(card(container)).toBeNull();
  });
});

describe("HoverCard — DS-3 rendering", () => {
  it("should paint title, excerpt, property rows and the provenance footer", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await tick();
    expect(container.querySelector("[data-hoverCard-title]")?.textContent?.trim()).toBe("Order history");
    expect(container.querySelector("[data-hoverCard-excerpt]")?.textContent).toContain(
      "Deprecated variant, see the successor."
    );
    const rows = [...container.querySelectorAll("[data-hoverCard-properties] dt")].map((term) => term.textContent);
    expect(rows).toEqual(["Domain", "Owner"]);
    // The provenance line sits in its own footer, under a rule.
    expect(container.querySelector("[data-hoverCard-footer] [data-hoverCard-provenance]")?.textContent).toBe(
      "Registry X · §4.2"
    );
    expect(container.querySelector("[data-hoverCard-truncated]")).toBeNull();
  });

  it("should mark a trimmed payload with the mark AND a visually hidden hint", async () => {
    const { container } = render(HoverCard, {
      props: { payload: { ...payload, truncated: true }, children: trigger }
    });
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await tick();
    const tooltip = card(container) as HTMLElement;
    expect(tooltip.getAttribute("data-hoverCard-truncated")).toBe("true");
    expect(container.querySelector("[data-hoverCard-excerpt]")?.textContent).toContain("…");
    // The mark is decorative; the hint is what a screen reader announces.
    expect(container.querySelector("[data-hoverCard-excerpt]")?.textContent).toContain("(truncated)");
  });

  it("should let a host override the truncation mark and its hint", async () => {
    const { container } = render(HoverCard, {
      props: {
        payload: { ...payload, truncated: true },
        labels: { truncatedMark: " [cut]", truncatedHint: "(raccourci)" },
        children: trigger
      }
    });
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await tick();
    const excerpt = container.querySelector("[data-hoverCard-excerpt]")?.textContent ?? "";
    expect(excerpt).toContain("[cut]");
    expect(excerpt).toContain("(raccourci)");
  });

  it("should render a payload with no excerpt and no properties without empty sections", async () => {
    const { container } = render(HoverCard, {
      props: {
        payload: { described: true, title: "Order history", properties: [], truncated: false },
        children: trigger
      }
    });
    pointer(hoverSurface(container), "pointerenter", "mouse");
    await tick();
    expect(container.querySelector("[data-hoverCard-excerpt]")).toBeNull();
    expect(container.querySelector("[data-hoverCard-properties]")).toBeNull();
    expect(container.querySelector("[data-hoverCard-footer]")).toBeNull();
    expect(card(container)).not.toBeNull();
  });
});
