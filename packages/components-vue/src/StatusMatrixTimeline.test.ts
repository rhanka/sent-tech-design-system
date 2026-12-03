import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import StatusMatrixTimeline from "./StatusMatrixTimeline.vue";
import {
  TIMELINE_MARKS,
  buildStatusMatrixTimelineModel,
  nextTimelineScrollLeft,
} from "./timelineStatus.js";
import type { TimelineEntry, TimelineLane, TimelineMoment } from "./timelineStatus.js";

const moments: TimelineMoment[] = [
  { id: "m-1-arrows", number: 1, date: "2026-10-16", label: "Arrow heads at the centre", description: "Align each head with its shaft" },
  { id: "m-2-model", number: 2, date: "2026-10-18", label: "Split the model" },
  { id: "m-3-cards", number: 3, date: "2026-11-05", label: "Card geometry" },
  { id: "m-4-legend", number: 4, date: "2026-11-27", label: "One legend" },
];

const lanes: TimelineLane[] = [
  { id: "arrows", name: "Arrows", href: "#state-arrows" },
  { id: "cards", name: "Cards" },
];

const entries: TimelineEntry[] = [
  { lane: "arrows", moment: "m-1-arrows", status: "rule", caption: "Branch at the centre" },
  { lane: "arrows", moment: "m-2-model", status: "rejected" },
  { lane: "arrows", moment: "m-4-legend", status: "validated" },
  { lane: "cards", moment: "m-3-cards", status: "partial" },
];

const el = (wrapper: { element: Element }) => wrapper.element as HTMLElement;
const query = (root: HTMLElement, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));

describe("StatusMatrixTimeline (Vue)", () => {
  it("renders one lane header per lane, in the given order", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries } }));
    const headers = query(root, ".st-statusMatrixTimeline__lane");
    expect(headers.map((h) => h.textContent?.trim())).toEqual(["Arrows", "Cards"]);
  });

  it("groups consecutive moments by month and prints their numbers as anchors", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries } }));
    const months = query(root, ".st-statusMatrixTimeline__month");
    expect(months.map((m) => m.textContent?.trim())).toEqual(["Octobre", "Novembre"]);
    expect(months.map((m) => m.getAttribute("colspan"))).toEqual(["2", "2"]);
    expect(query(root, ".st-statusMatrixTimeline__moment").map((m) => m.getAttribute("href"))).toEqual([
      "#m-1-arrows",
      "#m-2-model",
      "#m-3-cards",
      "#m-4-legend",
    ]);
  });

  it("prints one cell per lane/moment pair with its status mark", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries } }));
    expect(query(root, ".st-statusMatrixTimeline__cell")).toHaveLength(8);
    const mark = (lane: string, moment: string) =>
      root.querySelector<HTMLElement>(
        `[data-lane="${lane}"][data-moment="${moment}"] .st-statusMatrixTimeline__mark`,
      );
    expect(mark("arrows", "m-1-arrows")?.textContent?.trim()).toBe(TIMELINE_MARKS.rule);
    expect(mark("arrows", "m-2-model")?.textContent?.trim()).toBe(TIMELINE_MARKS.rejected);
    expect(mark("arrows", "m-4-legend")?.textContent?.trim()).toBe(TIMELINE_MARKS.validated);
    expect(mark("cards", "m-3-cards")?.textContent?.trim()).toBe(TIMELINE_MARKS.partial);
  });

  it("fills empty slots with the decorative dot and links the non-empty cells", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries } }));
    const empty = root.querySelector<HTMLElement>('[data-lane="cards"][data-moment="m-1-arrows"]');
    expect(empty?.querySelector("a")).toBeNull();
    expect(empty?.querySelector(".st-statusMatrixTimeline__slot")?.getAttribute("aria-hidden")).toBe("true");

    const link = root.querySelector<HTMLAnchorElement>('[data-lane="arrows"][data-moment="m-1-arrows"] a');
    expect(link?.getAttribute("href")).toBe("#m-1-arrows");
    expect(link?.getAttribute("aria-label")).toBe("Moment 1, 16 octobre · Arrows — Règle posée");
    const descriptionId = link?.getAttribute("aria-describedby");
    expect(root.querySelector('[id="' + descriptionId + '"]')?.textContent).toBe("Align each head with its shaft");
  });

  it("honours an explicit cell href over the moment anchor", () => {
    const root = el(
      mount(StatusMatrixTimeline, {
        props: { moments, lanes, entries: [{ lane: "cards", moment: "m-3-cards", status: "rule", href: "#custom" }] },
      }),
    );
    expect(root.querySelector('[data-lane="cards"][data-moment="m-3-cards"] a')?.getAttribute("href")).toBe("#custom");
  });

  it("keeps a status-less entry static: an image with an accessible name, never a link", () => {
    const root = el(
      mount(StatusMatrixTimeline, {
        props: { moments, lanes, entries: [{ lane: "cards", moment: "m-4-legend", status: "none" }] },
      }),
    );
    const cell = root.querySelector<HTMLElement>('[data-lane="cards"][data-moment="m-4-legend"]');
    expect(cell?.querySelector("a")).toBeNull();
    expect(cell?.querySelector('[role="img"]')?.getAttribute("aria-label")).toContain("Aucun statut");
  });

  it("exposes a labelled table with a focusable scroller", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries, label: "Decisions" } }));
    expect(root?.querySelector("table")).toBeTruthy();
    expect(root.getAttribute("aria-label")).toBe("Decisions");
    expect(root.querySelector(".st-statusMatrixTimeline__viewport")?.getAttribute("tabindex")).toBe("0");
  });

  it("prints exactly one legend of the five statuses, unless disabled", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries, legend: true } }));
    expect(root.querySelectorAll("ul.st-statusMatrixTimeline__legend")).toHaveLength(1);
    expect(query(root, ".st-statusMatrixTimeline__legendItem").map((i) => i.getAttribute("data-status"))).toEqual([
      "validated",
      "rejected",
      "rule",
      "partial",
      "none",
    ]);
    const off = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries, legend: false } }));
    expect(off.querySelector(".st-statusMatrixTimeline__legend")).toBeNull();
  });

  it("opens and closes the icon legend with a labelled button", async () => {
    const wrapper = mount(StatusMatrixTimeline, { props: { moments, lanes, entries, legend: "icon", locale: "en" } });
    const toggle = wrapper.get('button[aria-label="Status legend"]');
    const legend = 'ul[aria-label="Status legend"]';
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find(legend).exists()).toBe(false);

    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(wrapper.get(legend).element.children).toHaveLength(5);

    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find(legend).exists()).toBe(false);
  });

  it("switches the spoken copy to English through locale", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries, locale: "en" } }));
    expect(query(root, ".st-statusMatrixTimeline__month").map((m) => m.textContent?.trim())).toEqual([
      "October",
      "November",
    ]);
    expect(root.querySelector('[data-lane="arrows"][data-moment="m-1-arrows"] a')?.getAttribute("aria-label")).toBe(
      "Moment 1, October 16 · Arrows — Rule stated",
    );
  });

  it("keeps the same cells, links, titles and labels as the Svelte host", () => {
    const root = el(mount(StatusMatrixTimeline, { props: { moments, lanes, entries } }));
    const normalized = Array.from(root.querySelectorAll<HTMLElement>(".st-statusMatrixTimeline__cell")).map((cell) => ({
      status: cell.getAttribute("data-status"),
      lane: cell.getAttribute("data-lane"),
      moment: cell.getAttribute("data-moment"),
      text: cell.textContent?.trim(),
      href: cell.querySelector("a")?.getAttribute("href") ?? null,
      title:
        cell.querySelector<HTMLElement>(".st-statusMatrixTimeline__mark")?.getAttribute("title") ??
        cell.querySelector("a")?.getAttribute("title") ??
        null,
    }));
    // 8 cells, 4 links (one per declared status), 4 decorative dots.
    expect(normalized.filter((cell) => cell.href !== null)).toHaveLength(4);
    expect(normalized.filter((cell) => cell.text === TIMELINE_MARKS.none)).toHaveLength(4);
    expect(normalized[0]).toMatchObject({
      status: "rule",
      lane: "arrows",
      moment: "m-1-arrows",
      text: TIMELINE_MARKS.rule,
      href: "#m-1-arrows",
      title: "1 · 16 octobre — Branch at the centre",
    });
  });
});

describe("Vue timelineStatus model", () => {
  it("resolves the same model as the matrix component renders", () => {
    const model = buildStatusMatrixTimelineModel({ moments, lanes, entries });
    expect(model.columns).toBe(4);
    expect(model.groups.map((group) => group.label)).toEqual(["Octobre", "Novembre"]);
    expect(model.rows.map((row) => row.cells.map((cell) => cell.status))).toEqual([
      ["rule", "rejected", "none", "validated"],
      ["none", "none", "partial", "none"],
    ]);
  });

  it("clamps the horizontal scroller", () => {
    expect(nextTimelineScrollLeft("ArrowRight", 0, 40, 200)).toBe(40);
    expect(nextTimelineScrollLeft("ArrowLeft", 0, 40, 200)).toBe(0);
    expect(nextTimelineScrollLeft("End", 0, 40, 200)).toBe(200);
    expect(nextTimelineScrollLeft("Home", 120, 40, 200)).toBe(0);
    expect(nextTimelineScrollLeft("Tab", 10, 40, 200)).toBeNull();
  });
});
