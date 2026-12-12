import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Search } from "./Search.js";

afterEach(cleanup);

describe("Search (Preact)", () => {
  it("keeps the Svelte field anatomy: field wrapper, control label, group span", () => {
    const { container } = render(<Search label="Rechercher" className="extra" />);
    const field = container.querySelector(".st-field") as HTMLElement;
    expect(field.className).toBe("st-field extra");
    const label = field.querySelector("label") as HTMLLabelElement;
    expect(label.className).toBe("st-field__control");
    expect((label.querySelector(".st-field__label") as HTMLElement).textContent).toBe("Rechercher");
    const group = label.querySelector(".st-search") as HTMLElement;
    expect(group.className).toBe("st-search st-search--md");
    expect(label.getAttribute("for")).toBe(
      (group.querySelector(".st-search__control") as HTMLInputElement).id,
    );
  });

  it("lifts the width cap with the fluid modifier on the field wrapper", () => {
    const { container } = render(<Search label="Rechercher" fluid size="lg" />);
    expect(container.querySelector(".st-field")?.className).toBe("st-field st-search--fluid");
    // Repeated on the group for the React/Vue contract of the emitted tree.
    expect(container.querySelector(".st-search")?.className).toBe("st-search st-search--lg st-search--fluid");
  });

  it("shows the clear button only when the controlled value carries text", () => {
    const onClear = vi.fn();
    const { container, rerender } = render(<Search label="S" value="" onClear={onClear} />);
    expect(container.querySelector(".st-search__clear")).toBeNull();
    rerender(<Search label="S" value="abc" onClear={onClear} />);
    const clear = screen.getByRole("button", { name: "Clear search" });
    expect(clear.className).toBe("st-search__clear");
    fireEvent.click(clear);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  // Review r3, P2-1: a <button> nested in a <label> contributes its accessible
  // name to the label's text alternative, so the input was announced as
  // "S Clear search". The button is a sibling of the label; the port-only rules
  // of src/styles.css keep it over the field box. The accessible name itself is
  // asserted in tests/browser/search-a11y.browser.test.mjs, where a real
  // Chromium computes it.
  it("renders the clear button outside the label, so it cannot name the input", () => {
    const { container } = render(<Search label="S" value="abc" onClear={() => {}} />);
    const field = container.querySelector(".st-field") as HTMLElement;
    const label = field.querySelector("label") as HTMLLabelElement;
    const clear = screen.getByRole("button", { name: "Clear search" });
    expect(label.contains(clear)).toBe(false);
    expect(field.contains(clear)).toBe(true);
    expect(clear.getAttribute("aria-label")).toBe("Clear search");
    // The label still names the input through `for`.
    expect(label.getAttribute("for")).toBe(
      (label.querySelector(".st-search__control") as HTMLInputElement).id,
    );
  });
});
