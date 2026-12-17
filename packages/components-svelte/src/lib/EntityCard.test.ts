/**
 * `EntityCard` — the interactive DOM twin of the SVG painter (design §1.C).
 *
 * The point of this test is structural parity: the DOM and the SVG are two
 * paints of ONE measured model, so they must show the same rows, in the same
 * order, with the same text. A card that measured 44 rows must not silently
 * paint 12 in one of the two.
 */
import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import {
  measureEntityCard,
  renderEntityCardSvg,
  type EntityCardInput,
  type EntityCardModel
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

  it("should fold the tail into ONE overflow row when the view windows the model", () => {
    const rows = Array.from({ length: 44 }, (_, index) => ({ id: `field-${index}`, name: `attribute ${index}` }));
    const measured = model({ rows, maxVisibleRows: 12 });
    const { container } = render(EntityCard, { props: { model: measured, variant: "lineage" } });
    const overflow = container.querySelector('[data-entity-card-row="overflow"]') as HTMLElement;
    expect(overflow).not.toBeNull();
    expect(overflow.textContent).toContain("+33 more");
    expect(measured.hiddenRowCount).toBe(33);
  });

  it("should keep the whole name in the row title, so a measured cut is never silent", () => {
    const longName = "A reference whose display name is much longer than any narrow column allows";
    const measured = model({ rows: [{ id: "field-1", name: longName, type: "text" }] });
    const { container } = render(EntityCard, { props: { model: measured, variant: "erd-crowsfoot" } });
    const name = container.querySelector("[data-entity-card-name]") as HTMLElement;
    expect(name.getAttribute("title")).toBe(longName);
    expect(name.textContent).toContain("…");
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

  it("should mark selection, highlight and dimming with classes, not with inline styles", () => {
    const measured = model();
    const { container } = render(EntityCard, {
      props: { model: measured, variant: "lineage", selected: true, highlighted: true, dimmed: true }
    });
    const card = container.querySelector("[data-entity-card]") as HTMLElement;
    expect(card.classList.contains("st-entityCard--lineage")).toBe(true);
    expect(card.classList.contains("st-entityCard--selected")).toBe(true);
    expect(card.classList.contains("st-entityCard--highlighted")).toBe(true);
    expect(card.classList.contains("st-entityCard--dimmed")).toBe(true);
    expect(card.hasAttribute("style")).toBe(false);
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
    expect(nested.getAttribute("style")).toContain("12px");
  });
});
