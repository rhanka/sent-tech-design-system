/**
 * `EntityCard` — the interactive DOM twin of the SVG painter (design §1.C).
 *
 * The point of this test is structural AND geometric parity: the DOM and the SVG
 * are two paints of ONE measured model, so they must show the same rows, in the
 * same order, with the same text — laid out on the same lattice (row pitch,
 * header band, body inset, key column, indent step). A card that measured 44
 * rows must not silently paint 12 in one of the two, and a card whose rows come
 * out 4 px taller than the model promised breaks every figure that positions it
 * from `model.height`.
 */
import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import {
  ENTITY_CARD_GEOMETRY,
  ENTITY_CARD_INDENT_STEP,
  measureEntityCard,
  renderEntityCardSvg,
  type EntityCardInput,
  type EntityCardModel,
  type HoverPayload
} from "@sentropic/diagram-canvas";
import EntityCard from "./EntityCard.svelte";

const model = (overrides: Partial<EntityCardInput> = {}): EntityCardModel =>
  measureEntityCard({
    title: "Order history",
    kindLabel: "Data model",
    rows: [
      { id: "field-1", name: "id", type: "uuid", badges: ["PK"] },
      { id: "field-2", name: "customer_id", type: "uuid", badges: ["FK"] },
      {
        id: "group-1",
        label: "Address",
        rows: [{ id: "field-3", name: "street", type: "text", badges: ["NN"] }]
      },
      {
        kind: "subtype",
        id: "subtype-1",
        label: "Person",
        rows: [{ id: "field-4", name: "birth_date", type: "date" }]
      },
      { id: "field-5", name: "note" }
    ],
    ...overrides
  });

/** jsdom has no `PointerEvent`: dispatch a bubbling one we control. */
const pointer = (element: Element, type: string, pointerType = "mouse") => {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  element.dispatchEvent(event);
};

const described = (title: string): HoverPayload => ({
  described: true,
  title,
  properties: [],
  truncated: false
});

/**
 * Row text with whitespace and fold glyphs removed. The SVG paints a `<text>`
 * per column; the DOM paints one span per column. The glyphs are excluded
 * because the SVG's fold mark lives in the header while the DOM's lives in the
 * group button that IS the group row.
 */
const normalise = (value: string | null): string =>
  (value ?? "").replace(/\s+/gu, "").replace(/[+\u2212]/gu, "");

const domRows = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-entity-card-row]")].map((row) => ({
    kind: row.getAttribute("data-entity-card-row"),
    text: normalise(row.textContent)
  }));

const svgRows = (svg: string) => {
  const parsed = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`,
    "image/svg+xml"
  );
  return [...parsed.querySelectorAll("[data-entity-card-row]")].map((row) => ({
    kind: row.getAttribute("data-entity-card-row"),
    text: normalise(row.textContent)
  }));
};

/** The geometry the card root declares for its own lattice. */
const declaredGeometry = (container: HTMLElement): Record<string, number> => {
  const card = container.querySelector("[data-entity-card]") as HTMLElement;
  const style = card.getAttribute("style") ?? "";
  const out: Record<string, number> = {};
  for (const match of style.matchAll(/--st-entityCard-([\w-]+):\s*(-?[\d.]+)px/gu)) {
    out[match[1] as string] = Number(match[2]);
  }
  return out;
};

describe("EntityCard — DOM twin (design §1.C)", () => {
  it("should paint exactly the rows the SVG painter paints, in the same order", () => {
    const measured = model();
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    const painted = domRows(container);
    const reference = svgRows(renderEntityCardSvg(measured, { variant: "erd-crowsfoot" }));
    expect(painted.map((row) => row.kind)).toEqual(reference.map((row) => row.kind));
    expect(painted).toEqual(reference);
  });

  it("should paint every row of a 44-row entity, with no row cap", () => {
    const rows = Array.from({ length: 44 }, (_, index) => ({
      id: `field-${index}`,
      name: `attribute ${index}`,
      type: "text"
    }));
    const measured = model({ rows });
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    expect(container.querySelectorAll('[data-entity-card-row="attribute"]')).toHaveLength(44);
  });

  it("should lay its rows out on the measured lattice, not a CSS guess", () => {
    const measured = model();
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    const geometry = declaredGeometry(container);
    // The twin declares the numbers the measurer used…
    expect(geometry.width).toBe(measured.width);
    expect(geometry.headerHeight).toBe(measured.headerHeight);
    expect(geometry.rowHeight).toBe(ENTITY_CARD_GEOMETRY.rowHeight);
    expect(geometry.padding).toBe(ENTITY_CARD_GEOMETRY.padding);
    expect(geometry.indentStep).toBe(ENTITY_CARD_INDENT_STEP);
    expect(geometry.keyWidth).toBe(measured.keyWidth);
    expect(geometry.fontSize).toBe(ENTITY_CARD_GEOMETRY.fontSize);
    expect(geometry.titleFontSize).toBe(measured.header.titleFontSize);
    expect(geometry.kindWidth).toBe(measured.header.kindWidth);
    // …and `header + rows × pitch` reproduces `model.height` exactly, which is
    // what a figure positioning this card from the model relies on. A subtype
    // paints one DOM row per lattice row, so counting them is enough.
    const paintedRows = container.querySelectorAll("[data-entity-card-row]").length;
    expect(geometry.headerHeight! + paintedRows * geometry.rowHeight!).toBe(measured.height);
  });

  it("should reserve the measured key column, so a badge does not sit against its name", () => {
    const measured = model();
    expect(measured.keyWidth).toBeGreaterThan(0);
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    // Every attribute row carries the same badge gutter, badged or not: names
    // line up in one column, as they do in the painter.
    const rows = [...container.querySelectorAll('[data-entity-card-row="attribute"]')];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.querySelector("[data-entity-card-badges]"), row.getAttribute("data-row-id") ?? "").not.toBeNull();
    }
  });

  it("should fold the tail into ONE overflow row when the view windows the model", () => {
    const rows = Array.from({ length: 44 }, (_, index) => ({ id: `field-${index}`, name: `attribute ${index}` }));
    const measured = model({ rows, maxVisibleRows: 12 });
    const { container } = render(EntityCard, { props: { model: measured, variant: "lineage" } });
    const overflow = container.querySelector('[data-entity-card-row="overflow"]') as HTMLElement;
    expect(overflow).not.toBeNull();
    expect(overflow.textContent).toContain("+33 more");
    expect(measured.hiddenRowCount).toBe(33);
  });

  it("should expand the overflow row in place through the host callback", async () => {
    const onExpandOverflow = vi.fn();
    const rows = Array.from({ length: 44 }, (_, index) => ({ id: `field-${index}`, name: `attribute ${index}` }));
    const measured = model({ rows, maxVisibleRows: 12 });
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "lineage", onExpandOverflow }
    });
    // §1.C: the overflow row expands in place — it is a control, not a caption.
    const expand = container.querySelector("[data-entity-card-overflow-expand]") as HTMLButtonElement;
    expect(expand).not.toBeNull();
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(expand.textContent).toContain("+33 more");
    await fireEvent.click(expand);
    expect(onExpandOverflow).toHaveBeenCalledTimes(1);
  });

  it("should keep the overflow row static when the host wires no expansion", () => {
    const rows = Array.from({ length: 44 }, (_, index) => ({ id: `field-${index}`, name: `attribute ${index}` }));
    const measured = model({ rows, maxVisibleRows: 12 });
    const { container } = render(EntityCard, { props: { model: measured, variant: "lineage" } });
    expect(container.querySelector("[data-entity-card-overflow-expand]")).toBeNull();
    expect(container.querySelector('[data-entity-card-row="overflow"]')?.textContent).toContain("+33 more");
  });

  it("should keep the whole name in the row title, so a measured cut is never silent", () => {
    const longName = "A reference whose display name is much longer than any narrow column allows";
    const measured = model({ rows: [{ id: "field-1", name: longName, type: "text" }] });
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    const name = container.querySelector("[data-entity-card-name]") as HTMLElement;
    expect(name.getAttribute("title")).toBe(longName);
    expect(name.textContent).toContain("…");
  });

  it("reports the entity id when the title is selected", async () => {
    const onSelect = vi.fn();
    const { container } = render(EntityCard, {
      props: { model: model(), variant: "lineage", entityId: "order", occurrence: "order-in-band", onSelect }
    });
    await fireEvent.click(container.querySelector("[data-entity-card-select]")!);
    expect(onSelect).toHaveBeenCalledWith("order");
  });

  it("should expose the group fold as a real button and report it", async () => {
    const onToggleGroup = vi.fn();
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "lineage", onToggleGroup }
    });
    const group = container.querySelector('[data-entity-card-row="group"]') as HTMLElement;
    expect(group.getAttribute("aria-expanded")).toBe("true");
    await fireEvent.click(group);
    expect(onToggleGroup).toHaveBeenCalledWith("group-1", true);
  });

  it("should fold the whole card from the header and keep the rows in the model", async () => {
    const onToggleFold = vi.fn();
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "lineage", onToggleFold }
    });
    const fold = container.querySelector("[data-entity-card-fold]") as HTMLElement;
    expect(fold.getAttribute("aria-expanded")).toBe("true");
    await fireEvent.click(fold);
    expect(onToggleFold).toHaveBeenCalledWith(true);
  });

  it("should paint a folded card as its header alone", () => {
    const measured = model({ collapsed: true });
    const { container } = render(EntityCard, { props: { model: measured, variant: "lineage" } });
    // The model carries no row, so the twin paints none — the SVG does the same.
    expect(container.querySelectorAll("[data-entity-card-row]")).toHaveLength(0);
    const root = container.querySelector("[data-entity-card]") as HTMLElement;
    expect(root.getAttribute("data-entity-card-height")).toBe(String(measured.headerHeight));
    expect(declaredGeometry(container).headerHeight).toBe(measured.headerHeight);
    const fold = container.querySelector("[data-entity-card-fold]") as HTMLElement;
    expect(fold.getAttribute("aria-expanded")).toBe("false");
  });

  it("should mark selection, highlight and dimming with classes, not with inline styling", () => {
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "lineage", selected: true, highlighted: true, dimmed: true }
    });
    const card = container.querySelector("[data-entity-card]") as HTMLElement;
    expect(card.classList.contains("st-entityCard--lineage")).toBe(true);
    expect(card.classList.contains("st-entityCard--selected")).toBe(true);
    expect(card.classList.contains("st-entityCard--highlighted")).toBe(true);
    expect(card.classList.contains("st-entityCard--dimmed")).toBe(true);
    // The one inline style the twin is allowed: the measured lattice, as custom
    // properties. Appearance (colour, outline, opacity) stays in the stylesheet.
    const declarations = (card.getAttribute("style") ?? "")
      .split(";")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => entry.split(":")[0]?.trim() ?? "");
    expect(declarations.length).toBeGreaterThan(0);
    for (const name of declarations) expect(name.startsWith("--st-entityCard-"), name).toBe(true);
  });

  it("should paint the Barker box-in-box for a subtype in the erd-barker variant only", () => {
    const measured = model();
    const barker = render(EntityCard, { props: { model: measured, variant: "erd-barker" } });
    expect(barker.container.querySelector("[data-entity-card-subtype-box]")).not.toBeNull();
    barker.unmount();
    const crowsFoot = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    expect(crowsFoot.container.querySelector("[data-entity-card-subtype-box]")).toBeNull();
  });

  it("should indent a nested row by the measurer's indent step", () => {
    const measured = model();
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    const nested = container.querySelector('[data-entity-card-row="attribute"][data-row-nested="true"]') as HTMLElement;
    expect(nested).not.toBeNull();
    // The indent level is data; the step is the measured geometry the CSS reads.
    expect(nested.getAttribute("style")).toContain("--st-entityCard-indent: 1");
    expect(declaredGeometry(container).indentStep).toBe(ENTITY_CARD_INDENT_STEP);
  });
});

describe("EntityCard — hover wiring (design §1.C/§1.E)", () => {
  it("rejects an identifier from a custom hoverFor", async () => {
    const { container } = render(EntityCard, {
      props: { model: model(), variant: "lineage", occurrence: "occ-1", hoverFor: () => described("entity:abc123") }
    });
    pointer(container.querySelector("[data-entity-card]") as HTMLElement, "pointerover");
    await tick();
    await tick();
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("should call hoverFor lazily on first hover, and cache it per occurrence", async () => {
    const hoverFor = vi.fn(() => described("Order history"));
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "erd-crowsfoot", hoverFor, occurrence: "occ-1" }
    });
    // §1.E: a figure calls hoverFor on first hover/focus, never for every card
    // it mounts — 44 mounted cards must not cost 44 lookups.
    expect(hoverFor).not.toHaveBeenCalled();
    const cardEl = container.querySelector("[data-entity-card]") as HTMLElement;
    pointer(cardEl, "pointerover");
    await tick();
    await tick();
    expect(hoverFor).toHaveBeenCalledTimes(1);
    expect(hoverFor).toHaveBeenCalledWith("erd", "occ-1");
    // The resolved payload is what the card paints.
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain("Order history");
    // Leaving and coming back is the very same lookup.
    pointer(cardEl, "pointerout");
    pointer(cardEl, "pointerover");
    await tick();
    expect(hoverFor).toHaveBeenCalledTimes(1);
  });

  it("should resolve a row's own occurrence when the pointer lands on it", async () => {
    const hoverFor = vi.fn((_view: string, occurrence: string) => described(`Row ${occurrence}`));
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "erd-crowsfoot", hoverFor, occurrence: "occ-1" }
    });
    const row = container.querySelector('[data-entity-card-row="attribute"][data-row-indent="0"]') as HTMLElement;
    pointer(row, "pointerover");
    await tick();
    await tick();
    // §1.C: `hoverFor`/`occurrence` wire §1.E per card AND per row.
    expect(hoverFor).toHaveBeenCalledWith("erd", "occ-1/field-1");
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain("Row occ-1/field-1");
  });

  it("should resolve lazily on keyboard focus too, not only on hover", async () => {
    const hoverFor = vi.fn(() => described("Order history"));
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "erd-crowsfoot", hoverFor, occurrence: "occ-1" }
    });
    expect(hoverFor).not.toHaveBeenCalled();
    const fold = container.querySelector("[data-entity-card-fold]") as HTMLElement;
    fold.focus();
    await fireEvent.focusIn(fold);
    await tick();
    expect(hoverFor).toHaveBeenCalledTimes(1);
  });
});
