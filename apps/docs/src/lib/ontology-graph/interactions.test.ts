// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import ReadingRoom from "../../routes/components/ontology-graph/+page.svelte";
import { load } from "./fixture.server";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(phone = false) {
  vi.stubGlobal("matchMedia", (query: string) =>
    Object.assign(new EventTarget(), { matches: phone && query.includes("max-width") }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const data = load();
  const openPicker = vi.fn();
  const view = render(ReadingRoom, {
    props: { data }, context: new Map([["docs:openThemePicker", openPicker]])
  });
  const get = (selector: string) => {
    const el = view.container.querySelector<HTMLElement>(selector);
    if (!el) throw new Error("Missing " + selector);
    return el;
  };
  const viewport = get(".viewport");
  viewport.scrollIntoView = vi.fn();
  get(".details").scrollIntoView = vi.fn();
  const button = (name: string) => view.getByRole("button", { name });
  const stop = () => {
    const selector = '.drawing [tabindex="0"]';
    expect(view.container.querySelectorAll(selector)).toHaveLength(1);
    return get(selector);
  };
  await tick();
  return { get, button, stop, data, openPicker, view };
}

it("roves without changing the current item until activation", async () => {
  const { get, stop } = await mount();
  const book = stop();
  expect(book.getAttribute("aria-label")).toContain("Book");
  book.focus();
  await fireEvent.keyDown(book, { key: "Home" });
  expect(stop().getAttribute("aria-label")).toBe("Class · Work");
  expect(document.activeElement).toBe(stop());
  expect(book.getAttribute("aria-current")).toBe("true");
  await fireEvent.keyDown(stop(), { key: "Enter" });
  expect(get(".st-entityInspector__title").textContent).toBe("Work");
  const work = stop();
  await fireEvent.keyDown(work, { key: "ArrowRight" });
  expect(stop()).not.toBe(work);
  await fireEvent.keyDown(stop(), { key: " ", repeat: true });
  expect(work.getAttribute("aria-current")).toBe("true");
  await fireEvent.keyDown(stop(), { key: " " });
  expect(get(".drawing [aria-current]")).toBe(stop());
});

it("follows an endpoint and returns to the exact originating action", async () => {
  const { get, button, openPicker } = await mount();
  await fireEvent.click(button("Docs theme"));
  expect(openPicker).toHaveBeenCalledOnce();
  await fireEvent.click(button("Explore holds"));
  expect(get("[data-entity-card-title]").textContent).toBe("holds");
  expect(get(".details").textContent).toContain("Domain · Library");
  expect(get(".details").textContent).toContain("Range · Book");
  await fireEvent.click(button("Explore Library"));
  expect(get(".st-entityInspector__title").textContent).toBe("Library");
  await fireEvent.click(get(".toolbar > button"));
  expect(get("[data-entity-card-title]").textContent).toBe("holds");
  expect(document.activeElement).toBe(button("Explore Library"));
});

it("preserves a masked selection until Show or Clear", async () => {
  const { get, button, view } = await mount();
  const toggle = view.getByRole("checkbox", { name: "Datatypes" });
  await fireEvent.click(get('[data-kind="terminal"]'));
  await fireEvent.click(toggle);
  expect(view.container.querySelector(".drawing [aria-current]")).toBeNull();
  expect(get("[data-entity-card-title]").textContent).toBe("xsd:string");
  await fireEvent.click(button("Show"));
  expect(get(".drawing [aria-current]").dataset.kind).toBe("terminal");
  await fireEvent.click(toggle);
  await fireEvent.click(button("Clear"));
  expect(view.container.querySelector(".details")).toBeNull();
  await fireEvent.click(toggle);
  expect(view.container.querySelector(".drawing [aria-current]")).toBeNull();
});

it("opens phone details and restores graph focus at the chosen zoom", async () => {
  const { get, button, data } = await mount(true);
  const panel = get(".st-appShell__contextPanel .st-appShell__panelDisclosure");
  expect(panel.getAttribute("aria-expanded")).toBe("false");
  await fireEvent.click(button("Read"));
  await fireEvent.click(button("Zoom in"));
  const zoomWidth = data.scenes.en.width * 1.25;
  expect(Number(get(".drawing").getAttribute("width"))).toBe(zoomWidth);
  const hit = get('[data-kind="object"]');
  await fireEvent.click(hit);
  expect(panel.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(get(".details"));
  await fireEvent.click(button("Back to graph"));
  expect(panel.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(hit);
  expect(Number(get(".drawing").getAttribute("width"))).toBe(zoomWidth);
  await fireEvent.click(button("Zoom out"));
  expect(get(".percent").textContent).toBe("100%");
});
