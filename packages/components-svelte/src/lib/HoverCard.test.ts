/**
 * `HoverCard` — the DS-1…DS-3 frozen contract, DOM half (design §1.E).
 *
 * DS-1  the payload is the only content channel (no ids, no HTML);
 * DS-2  it opens on hover AND on keyboard focus, links itself to the occurrence
 *       element the user is actually on through `aria-describedby`, renders
 *       NOTHING when `described: false`, dismisses on Esc, never opens on a tap,
 *       and stays put while the pointer crosses the gap onto the card itself;
 * DS-3  it paints title, excerpt, property rows, a footer rule with the
 *       provenance line, and a truncation mark when the payload was trimmed.
 */
import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import type { HoverPayload } from "@sentropic/diagram-canvas";
import HoverCard from "./HoverCard.svelte";

const trigger = createRawSnippet(() => ({
  render: () => `<button type="button">Order history</button>`
}));

/** Two focusable descendants: the description must reach the focused one. */
const twoButtons = createRawSnippet(() => ({
  render: () => `<span><button type="button">Order history</button><button type="button">Address</button></span>`
}));

/** A host trigger that already carries a description of its own. */
const withHostHint = createRawSnippet(() => ({
  render: () => `<button type="button" aria-describedby="hint-id">Order history</button>`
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

/**
 * jsdom has no `PointerEvent`: dispatch one whose `pointerType` and
 * `relatedTarget` we control. `pointerover`/`pointerout` bubble, exactly as
 * they do in a browser, so a dispatch on the trigger reaches the wrapper.
 */
const pointer = (
  element: Element,
  type: string,
  pointerType: string,
  relatedTarget: Node | null = null
) => {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  element.dispatchEvent(event);
};

/** Run a body under fake timers: the pointer grace delay is a real timer. */
const withTimers = async (run: () => Promise<void>) => {
  vi.useFakeTimers();
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
};

/** Let the pending hide timer of a pointer that left the surface fire. */
const afterGrace = async () => {
  vi.advanceTimersByTime(500);
  await tick();
};

const hoverSurface = (container: HTMLElement): HTMLElement =>
  container.querySelector(".st-hoverCard__trigger") as HTMLElement;

const card = (container: HTMLElement): HTMLElement | null =>
  container.querySelector('[role="tooltip"]') as HTMLElement | null;

describe("HoverCard — DS-2 mechanics", () => {
  it.each([
    { title: "entity:abc123" },
    { properties: [{ label: "Key", value: "01ARZ3NDEKTSV4RRFFQ69G5FAV" }] },
    { excerpt: "y".repeat(4000) }
  ])("rejects invalid direct payload %# without linking a tooltip", async (invalid) => {
    const { container } = render(HoverCard, { props: { payload: { ...payload, ...invalid }, children: trigger } });
    const button = container.querySelector("button")!;
    await fireEvent.focusIn(button);
    expect(card(container)).toBeNull();
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });

  it("should open on pointer hover and close once the pointer has left for good", async () => {
    await withTimers(async () => {
      const { container } = render(HoverCard, { props: { payload, children: trigger } });
      expect(card(container)).toBeNull();
      pointer(hoverSurface(container), "pointerover", "mouse");
      await tick();
      expect(card(container)).not.toBeNull();
      // Leaving schedules the close; a pointer that comes back cancels it.
      pointer(hoverSurface(container), "pointerout", "mouse");
      await afterGrace();
      expect(card(container)).toBeNull();
    });
  });

  it("should stay open while the pointer crosses the gap onto the card (WCAG 1.4.13)", async () => {
    await withTimers(async () => {
      const { container } = render(HoverCard, { props: { payload, children: trigger } });
      const surface = hoverSurface(container);
      pointer(surface, "pointerover", "mouse");
      await tick();
      const tooltip = card(container);
      expect(tooltip).not.toBeNull();

      // The card sits 8 px away from its anchor: the pointer cannot jump that
      // gap, so leaving the trigger must not close the card on the same frame.
      pointer(surface, "pointerout", "mouse");
      await tick();
      expect(card(container)).not.toBeNull();

      // Reaching the card keeps it open for as long as the pointer stays on it.
      pointer(tooltip as HTMLElement, "pointerover", "mouse");
      await afterGrace();
      await afterGrace();
      expect(card(container)).not.toBeNull();

      // Leaving the card closes it, on the same grace.
      pointer(card(container) as HTMLElement, "pointerout", "mouse");
      await afterGrace();
      expect(card(container)).toBeNull();
    });
  });

  it("should open on keyboard focus and describe the trigger it wraps", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    button.focus();
    await fireEvent.focusIn(button);
    const tooltip = card(container);
    expect(tooltip).not.toBeNull();
    // DS-2: the description is programmatically linked, not just adjacent.
    expect(button.getAttribute("aria-describedby")).toBe(tooltip?.id);
    await fireEvent.focusOut(button);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });

  it("should describe the occurrence element that has focus, not the first one", async () => {
    const { container } = render(HoverCard, { props: { payload, children: twoButtons } });
    const [first, second] = [...container.querySelectorAll("button")] as HTMLButtonElement[];
    second?.focus();
    await fireEvent.focusIn(second as HTMLButtonElement);
    const tooltip = card(container);
    expect(tooltip).not.toBeNull();
    // A card wrapped around several occurrences must describe the one the user
    // is on; a fixed "first focusable" leaves the others announced with nothing.
    expect(second?.getAttribute("aria-describedby")).toBe(tooltip?.id);
    expect(first?.hasAttribute("aria-describedby")).toBe(false);
    await fireEvent.focusOut(second as HTMLButtonElement);
    expect(second?.hasAttribute("aria-describedby")).toBe(false);
  });

  it("should add itself to a host aria-describedby without ever removing the host's own", async () => {
    const { container } = render(HoverCard, { props: { payload, children: withHostHint } });
    const button = container.querySelector("button") as HTMLButtonElement;
    button.focus();
    await fireEvent.focusIn(button);
    const tooltip = card(container);
    expect(tooltip).not.toBeNull();
    // Merged, never overwritten: the host's hint stays announced.
    expect(button.getAttribute("aria-describedby")).toBe(`hint-id ${tooltip?.id}`);
    await fireEvent.focusOut(button);
    // Restored to exactly what the host had, not removed.
    expect(button.getAttribute("aria-describedby")).toBe("hint-id");
  });

  it("should render nothing at all for described:false, even on hover", async () => {
    const { container } = render(HoverCard, {
      props: { payload: { described: false }, children: trigger }
    });
    pointer(hoverSurface(container), "pointerover", "mouse");
    await fireEvent.focusIn(hoverSurface(container));
    expect(card(container)).toBeNull();
    expect(container.querySelector("[data-hoverCard-title]")).toBeNull();
  });

  it("should dismiss on Esc and stay dismissed until the pointer leaves", async () => {
    await withTimers(async () => {
      const { container } = render(HoverCard, { props: { payload, children: trigger } });
      const surface = hoverSurface(container);
      pointer(surface, "pointerover", "mouse");
      await tick();
      expect(card(container)).not.toBeNull();

      await fireEvent.keyDown(window, { key: "Escape" });
      expect(card(container)).toBeNull();
      // Still hovered: an Esc dismissal is not undone by the hover that caused it…
      pointer(surface, "pointerover", "mouse");
      await tick();
      expect(card(container)).toBeNull();
      // …only by leaving and coming back.
      pointer(surface, "pointerout", "mouse");
      await afterGrace();
      pointer(surface, "pointerover", "mouse");
      await tick();
      expect(card(container)).not.toBeNull();
    });
  });

  it("should never open on a touch tap, because a tap selects", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    pointer(hoverSurface(container), "pointerover", "touch");
    await tick();
    expect(card(container)).toBeNull();
  });
});

describe("HoverCard — DS-3 rendering", () => {
  it("should paint title, excerpt, property rows and the provenance footer", async () => {
    const { container } = render(HoverCard, { props: { payload, children: trigger } });
    pointer(hoverSurface(container), "pointerover", "mouse");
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

  it("should paint two property rows that happen to share a label", async () => {
    // Mundane in a real contract (a source and a target both labelled "Source"),
    // and a keyed `each` on the label alone throws `each_key_duplicate`.
    const { container } = render(HoverCard, {
      props: {
        payload: {
          ...payload,
          properties: [
            { label: "Source", value: "Registry X" },
            { label: "Source", value: "Registry Y" }
          ]
        },
        children: trigger
      }
    });
    expect(() => pointer(hoverSurface(container), "pointerover", "mouse")).not.toThrow();
    await tick();
    const values = [...container.querySelectorAll("[data-hoverCard-properties] dd")].map((value) => value.textContent);
    expect(values).toEqual(["Registry X", "Registry Y"]);
  });

  it("should mark a trimmed payload with the mark AND a visually hidden hint", async () => {
    const { container } = render(HoverCard, {
      props: { payload: { ...payload, truncated: true }, children: trigger }
    });
    pointer(hoverSurface(container), "pointerover", "mouse");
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
    pointer(hoverSurface(container), "pointerover", "mouse");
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
    pointer(hoverSurface(container), "pointerover", "mouse");
    await tick();
    expect(container.querySelector("[data-hoverCard-excerpt]")).toBeNull();
    expect(container.querySelector("[data-hoverCard-properties]")).toBeNull();
    expect(container.querySelector("[data-hoverCard-footer]")).toBeNull();
    expect(card(container)).not.toBeNull();
  });
});
