import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import StatusMatrixTimeline from "./lib/StatusMatrixTimeline.svelte";
import {
  TIMELINE_MARKS,
  nextTimelineScrollLeft,
  timelineMonthGroups
} from "./lib/timelineStatus.js";
import type { TimelineEntry, TimelineLane, TimelineMoment } from "./lib/timelineStatus.js";

const moments: TimelineMoment[] = [
  { id: "m-1-arrows", number: 1, date: "2026-10-16", label: "Arrow heads at the centre", description: "Align each head with its shaft" },
  { id: "m-2-model", number: 2, date: "2026-10-18", label: "Split the model" },
  { id: "m-3-cards", number: 3, date: "2026-11-05", label: "Card geometry" },
  { id: "m-4-legend", number: 4, date: "2026-11-27", label: "One legend" }
];

const lanes: TimelineLane[] = [
  { id: "arrows", name: "Arrows", href: "#state-arrows" },
  { id: "cards", name: "Cards" }
];

const entries: TimelineEntry[] = [
  { lane: "arrows", moment: "m-1-arrows", status: "rule", caption: "Branch at the centre" },
  { lane: "arrows", moment: "m-2-model", status: "rejected" },
  { lane: "arrows", moment: "m-4-legend", status: "validated" },
  { lane: "cards", moment: "m-3-cards", status: "partial" }
];

const query = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll<HTMLElement>(selector));

describe("StatusMatrixTimeline", () => {
  it("renders one lane header per lane, in the given order", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const headers = query(container, ".st-statusMatrixTimeline__lane");
    expect(headers).toHaveLength(2);
    expect(headers[0].textContent?.trim()).toBe("Arrows");
    expect(headers[1].textContent?.trim()).toBe("Cards");
  });

  it("groups consecutive moments by month in the header bands", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const months = query(container, ".st-statusMatrixTimeline__month");
    expect(months.map((m) => m.textContent?.trim())).toEqual(["Octobre", "Novembre"]);
    expect(months.map((m) => m.getAttribute("colspan"))).toEqual(["2", "2"]);
  });

  it("prints the moment numbers in their own header row, each linking to its anchor", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const numbers = query(container, ".st-statusMatrixTimeline__moment");
    expect(numbers.map((n) => n.textContent?.trim())).toEqual(["1", "2", "3", "4"]);
    expect(numbers.map((n) => n.getAttribute("href"))).toEqual([
      "#m-1-arrows",
      "#m-2-model",
      "#m-3-cards",
      "#m-4-legend"
    ]);
  });

  it("prints one cell per lane/moment pair with its status mark", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const cells = query(container, ".st-statusMatrixTimeline__cell");
    expect(cells).toHaveLength(lanes.length * moments.length);

    const markOf = (lane: string, moment: string) =>
      container.querySelector<HTMLElement>(
        `[data-lane="${lane}"][data-moment="${moment}"] .st-statusMatrixTimeline__mark`
      );

    expect(markOf("arrows", "m-1-arrows")?.closest("td")?.getAttribute("data-status")).toBe("rule");
    expect(markOf("arrows", "m-1-arrows")?.textContent?.trim()).toBe(TIMELINE_MARKS.rule);
    expect(markOf("arrows", "m-2-model")?.textContent?.trim()).toBe(TIMELINE_MARKS.rejected);
    expect(markOf("arrows", "m-4-legend")?.textContent?.trim()).toBe(TIMELINE_MARKS.validated);
    expect(markOf("cards", "m-3-cards")?.textContent?.trim()).toBe(TIMELINE_MARKS.partial);
  });

  it("fills every empty slot with the decorative dot and no link", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const empty = container.querySelector<HTMLElement>(
      '[data-lane="cards"][data-moment="m-1-arrows"]'
    );
    expect(empty?.querySelector("a")).toBeNull();
    expect(empty?.querySelector(".st-statusMatrixTimeline__slot")?.textContent?.trim()).toBe(
      TIMELINE_MARKS.none
    );
    expect(
      empty?.querySelector(".st-statusMatrixTimeline__slot")?.getAttribute("aria-hidden")
    ).toBe("true");
  });

  it("links each non-empty cell to its moment anchor and keeps a spoken aria label", () => {
    const { container, getByRole } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    const link = container.querySelector<HTMLAnchorElement>(
      '[data-lane="arrows"][data-moment="m-1-arrows"] a'
    );
    expect(link?.getAttribute("href")).toBe("#m-1-arrows");
    expect(link?.getAttribute("aria-label")).toBe("Moment 1, 16 octobre · Arrows — Règle posée");
    expect(getByRole("link", {
      name: "Moment 1, 16 octobre · Arrows — Règle posée",
      description: "Align each head with its shaft"
    })).toBe(link);
    // The mark itself is a readable glyph; the visible one stays decorative.
    expect(link?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe(
      TIMELINE_MARKS.rule
    );
  });

  it("honours an explicit cell href over the moment anchor", () => {
    const { container } = render(StatusMatrixTimeline, {
      props: {
        moments,
        lanes,
        entries: [{ lane: "cards", moment: "m-3-cards", status: "rule", href: "#custom" }]
      }
    });
    expect(
      container
        .querySelector('[data-lane="cards"][data-moment="m-3-cards"] a')
        ?.getAttribute("href")
    ).toBe("#custom");
  });

  it("keeps a status-less entry static: an image with an accessible name, never a link", () => {
    const { container } = render(StatusMatrixTimeline, {
      props: { moments, lanes, entries: [{ lane: "cards", moment: "m-4-legend", status: "none" }] }
    });
    const cell = container.querySelector<HTMLElement>(
      '[data-lane="cards"][data-moment="m-4-legend"]'
    );
    expect(cell?.querySelector("a")).toBeNull();
    const img = cell?.querySelector('[role="img"]');
    expect(img?.getAttribute("aria-label")).toContain("Aucun statut");
  });

  it("exposes a labelled table and a focusable scroller", () => {
    const { container } = render(StatusMatrixTimeline, {
      props: { moments, lanes, entries, label: "Timeline of decisions" }
    });
    const root = container.querySelector<HTMLElement>(".st-statusMatrixTimeline");
    expect(root?.querySelector("table")).toBeTruthy();
    expect(root?.getAttribute("aria-label")).toBe("Timeline of decisions");
    const viewport = container.querySelector<HTMLElement>(".st-statusMatrixTimeline__viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("0");
  });

  it("prints the five legend statuses, one legend only, unless disabled", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries, legend: true } });
    const items = query(container, ".st-statusMatrixTimeline__legendItem");
    expect(items.map((item) => item.getAttribute("data-status"))).toEqual([
      "validated",
      "rejected",
      "rule",
      "partial",
      "none"
    ]);
    expect(container.querySelectorAll("ul.st-statusMatrixTimeline__legend")).toHaveLength(1);

    const off = render(StatusMatrixTimeline, { props: { moments, lanes, entries, legend: false } });
    expect(off.container.querySelector(".st-statusMatrixTimeline__legend")).toBeNull();
  });

  it("opens and closes the icon legend with a labelled button", async () => {
    const { getByRole, queryByRole } = render(StatusMatrixTimeline, {
      props: { moments, lanes, entries, legend: "icon", locale: "en" }
    });
    const toggle = getByRole("button", { name: "Status legend" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(queryByRole("list", { name: "Status legend" })).toBeNull();

    await fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(getByRole("list", { name: "Status legend" }).children).toHaveLength(5);

    await fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(queryByRole("list", { name: "Status legend" })).toBeNull();
  });

  it("switches the spoken copy to English through locale", () => {
    const { container } = render(StatusMatrixTimeline, {
      props: { moments, lanes, entries, locale: "en" }
    });
    expect(query(container, ".st-statusMatrixTimeline__month").map((m) => m.textContent?.trim())).toEqual([
      "October",
      "November"
    ]);
    expect(
      container
        .querySelector('[data-lane="arrows"][data-moment="m-1-arrows"] a')
        ?.getAttribute("aria-label")
    ).toBe("Moment 1, October 16 · Arrows — Rule stated");
  });

  it("associates the status cells with native row and column headers", () => {
    const { container } = render(StatusMatrixTimeline, { props: { moments, lanes, entries } });
    expect(container.querySelectorAll("table tbody th[scope=row]")).toHaveLength(lanes.length);
    expect(container.querySelectorAll("table thead th.st-statusMatrixTimeline__momentHead[scope=col]")).toHaveLength(moments.length);
    expect(container.querySelectorAll("table thead th[scope=colgroup]")).toHaveLength(2);
  });
});

describe("timelineStatus helpers", () => {
  it("merges only consecutive months", () => {
    const groups = timelineMonthGroups(
      [
        { id: "a", number: 1, date: "2026-10-01", label: "a" },
        { id: "b", number: 2, date: "2026-11-01", label: "b" },
        { id: "c", number: 3, date: "2026-10-20", label: "c" }
      ],
      "fr"
    );
    expect(groups).toEqual([
      { key: "2026-10", label: "Octobre", start: 0, span: 1 },
      { key: "2026-11", label: "Novembre", start: 1, span: 1 },
      { key: "2026-10", label: "Octobre", start: 2, span: 1 }
    ]);
  });

  it("moves the horizontal scroller by one column and clamps the ends", () => {
    expect(nextTimelineScrollLeft("ArrowRight", 0, 40, 200)).toBe(40);
    expect(nextTimelineScrollLeft("ArrowLeft", 0, 40, 200)).toBe(0);
    expect(nextTimelineScrollLeft("End", 0, 40, 200)).toBe(200);
    expect(nextTimelineScrollLeft("Home", 120, 40, 200)).toBe(0);
    expect(nextTimelineScrollLeft("ArrowUp", 10, 40, 200)).toBeNull();
  });
});
