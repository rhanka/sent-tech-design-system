import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import SwimlaneTimeline from "./SwimlaneTimeline.vue";
import { TIMELINE_MARKS, buildSwimlaneTimelineModel } from "./timelineStatus.js";
import type { TimelineEntry, TimelineLane, TimelineMoment } from "./timelineStatus.js";

const moments: TimelineMoment[] = [
  { id: "m-1", number: 1, date: "2026-10-16", label: "Arrow heads at the centre" },
  { id: "m-2", number: 2, date: "2026-10-18", label: "Split the model" },
  { id: "m-3", number: 3, date: "2026-10-20", label: "Card geometry" },
  { id: "m-4", number: 4, date: "2026-11-05", label: "One legend" },
];

const lanes: TimelineLane[] = [
  {
    id: "arrows",
    name: "Arrows",
    href: "#state-arrows",
    thumbnail: "/arrows.png",
    badge: { tone: "warning", label: "main : partial" },
    validated: "3.5 for a 2 border; 5 when highlighted.",
  },
  { id: "cards", name: "Cards" },
];

const entries: TimelineEntry[] = [
  { lane: "arrows", moment: "m-1", status: "rule", caption: "Branch at the centre", thumbnail: "/branch.png", thumbnailAlt: "Branching diagram" },
  { lane: "arrows", moment: "m-4", status: "validated" },
  { lane: "cards", moment: "m-3", status: "partial" },
];

const el = (wrapper: { element: Element }) => wrapper.element as HTMLElement;
const query = (root: HTMLElement, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));

describe("SwimlaneTimeline (Vue)", () => {
  it("renders one lane section and one shared axis tick per moment", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries } }));
    expect(query(root, "section.st-swimlaneTimeline__lane")).toHaveLength(2);
    const ticks = query(root, ".st-swimlaneTimeline__tick");
    expect(ticks.map((t) => t.querySelector(".st-swimlaneTimeline__tickNumber")?.textContent?.trim())).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(ticks.map((t) => t.getAttribute("href"))).toEqual(["#m-1", "#m-2", "#m-3", "#m-4"]);
  });

  it("prints the lane thumbnail, name, badge and validated summary", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries } }));
    const head = root.querySelector<HTMLElement>('[data-lane="arrows"] .st-swimlaneTimeline__head');
    expect(head?.querySelector("img")?.getAttribute("src")).toBe("/arrows.png");
    expect(head?.querySelector(".st-swimlaneTimeline__name")?.textContent?.trim()).toBe("Arrows");
    const badge = head?.querySelector<HTMLElement>(".st-swimlaneTimeline__badge");
    expect(badge?.textContent?.trim()).toBe("main : partial");
    expect(badge?.classList.contains("st-badge--warning")).toBe(true);
    expect(head?.querySelector(".st-swimlaneTimeline__validated")?.textContent?.trim()).toBe(
      "3.5 for a 2 border; 5 when highlighted.",
    );
    expect(head?.querySelector(".st-swimlaneTimeline__headLink")?.getAttribute("href")).toBe("#state-arrows");
  });

  it("renders a moment card with number, date, thumbnail, status and one-line label", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries } }));
    const card = root.querySelector<HTMLElement>(
      '[data-lane="arrows"] [data-moment="m-1"] .st-swimlaneTimeline__card',
    );
    expect(card?.getAttribute("href")).toBe("#m-1");
    expect(card?.getAttribute("data-status")).toBe("rule");
    expect(card?.querySelector(".st-swimlaneTimeline__number")?.textContent?.trim()).toBe("1");
    expect(card?.querySelector(".st-swimlaneTimeline__date")?.textContent?.trim()).toBe("16 octobre");
    expect(card?.querySelector("img")?.getAttribute("src")).toBe("/branch.png");
    expect(card?.querySelector("img")?.getAttribute("alt")).toBe("Branching diagram");
    expect(
      query(card as HTMLElement, ".st-swimlaneTimeline__status span")
        .map((part) => part.textContent?.trim())
        .join(" "),
    ).toBe(`${TIMELINE_MARKS.rule} Règle posée`);
    expect(card?.querySelector(".st-swimlaneTimeline__label")?.textContent?.trim()).toBe("Branch at the centre");
  });

  it("places each card in its own axis column and prints the wide gaps", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries } }));
    const cell = root.querySelector<HTMLElement>('[data-lane="arrows"] .st-swimlaneTimeline__cell[data-moment="m-4"]');
    expect(cell?.style.getPropertyValue("--st-timeline-column")).toBe("4");
    const gaps = query(root, '[data-lane="arrows"] .st-swimlaneTimeline__gap');
    expect(gaps).toHaveLength(1);
    expect(gaps[0].getAttribute("aria-label")).toBe("Rien sur ce composant entre le 16 octobre et le 5 novembre.");
    expect(gaps[0].style.getPropertyValue("--st-timeline-column")).toBe("2 / span 2");
  });

  it("hides the gaps when asked", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries, showGaps: false } }));
    expect(query(root, ".st-swimlaneTimeline__gap")).toHaveLength(0);
  });

  it("switches to the stacked variant: no axis, no gaps, two cards per row", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries, variant: "stacked" } }));
    expect(root.classList.contains("st-swimlaneTimeline--stacked")).toBe(true);
    expect(root.querySelector(".st-swimlaneTimeline__axis")).toBeNull();
    expect(root.querySelector(".st-swimlaneTimeline__gap")).toBeNull();
    expect(
      root.querySelector<HTMLElement>('[data-lane="arrows"] .st-swimlaneTimeline__cell[data-moment="m-1"]')?.style.getPropertyValue("--st-timeline-column"),
    ).toBe("");
  });

  it("keeps the figure labelled and lets a caption name it", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries, label: "Per-component decisions" } }));
    expect(root.tagName).toBe("FIGURE");
    expect(root.getAttribute("aria-label")).toBe("Per-component decisions");
    const captioned = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries, caption: "Thirty-four moments" } }));
    expect(captioned.querySelector("figcaption")?.textContent?.trim()).toBe("Thirty-four moments");
  });

  it("renders a static card (never a link) when the entry has no status", () => {
    const root = el(
      mount(SwimlaneTimeline, { props: { moments, lanes, entries: [{ lane: "cards", moment: "m-4", status: "none" }] } }),
    );
    const cell = root.querySelector<HTMLElement>('[data-lane="cards"] [data-moment="m-4"]');
    expect(cell?.querySelector("a")).toBeNull();
    const card = cell?.querySelector<HTMLElement>(".st-swimlaneTimeline__card");
    expect(card?.getAttribute("role")).toBe("group");
    expect(card?.getAttribute("aria-label")).toContain("Aucun statut");
  });

  it("speaks English dates and gap sentences through locale", () => {
    const root = el(mount(SwimlaneTimeline, { props: { moments, lanes, entries, locale: "en" } }));
    expect(
      root.querySelector('[data-lane="arrows"] [data-moment="m-1"] .st-swimlaneTimeline__date')?.textContent?.trim(),
    ).toBe("October 16");
    expect(query(root, '[data-lane="arrows"] .st-swimlaneTimeline__gap')[0]?.getAttribute("aria-label")).toBe(
      "Nothing on this component between October 16 and November 5.",
    );
  });
});

describe("Vue swimlane model", () => {
  it("reports one card per entry, in axis order, in the model", () => {
    const model = buildSwimlaneTimelineModel({ moments, lanes, entries });
    const arrows = model.lanes.find((lane) => lane.lane.id === "arrows");
    expect(arrows?.cards.map((card) => card.moment.id)).toEqual(["m-1", "m-4"]);
    expect(arrows?.cards.map((card) => card.column)).toEqual([0, 3]);
    expect(model.columns).toBe(4);
  });

  it("keeps the first declaration of a duplicated lane/moment pair", () => {
    const model = buildSwimlaneTimelineModel({
      moments,
      lanes,
      entries: [
        { lane: "cards", moment: "m-3", status: "validated" },
        { lane: "cards", moment: "m-3", status: "rejected" },
      ],
    });
    const cards = model.lanes.find((lane) => lane.lane.id === "cards")?.cards ?? [];
    expect(cards).toHaveLength(1);
    expect(cards[0].status).toBe("validated");
  });

  it("never reports a gap in the stacked variant", () => {
    const model = buildSwimlaneTimelineModel({ moments, lanes, entries, variant: "stacked" });
    expect(model.lanes.every((lane) => lane.gaps.length === 0)).toBe(true);
  });
});
