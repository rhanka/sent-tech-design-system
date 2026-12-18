/**
 * The « Applicatif » regression at router level: two layer bands, « Métier » over « Applicatif »,
 * and serving links that leave the lower band upwards. The painted tab is an obstacle; the rest
 * of the title band was not, so a link could turn inside the band and ride it beside the tab.
 * The engine now closes the complete title band of a layer frame to travel (`noTravel`): a link
 * crosses the band where no tab is painted, it never runs inside it.
 */
import { entityRef, relationRef, type EntityRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { routeEdges, subdivideChannelTracks, type LayerStack, type Rect, type RouteRequest } from "../../src/index.js";

const SPACING = 15;
const CLEARANCE = 4;
const BAND = 44;
const COLUMNS = [60, 290, 520] as const;

/** One sheet: a corridor of `corridor` between the two bands, `headRoom` between the title band and the first card. */
const sheet = (corridor: number, headRoom: number, foreign: number) => {
  const metier: Rect = { x: 0, y: 0, width: 700, height: 200 };
  const top = metier.height + corridor;
  const appli: Rect = { x: 0, y: top, width: 700, height: BAND + headRoom + 80 + 20 };
  const band: Rect = { x: 0, y: top, width: 700, height: BAND };
  const tab: Rect = { x: 0, y: top, width: 170, height: BAND };
  const cardY = top + BAND + headRoom;
  const rects = new Map<EntityRef, Rect>([[entityRef("metier"), metier], [entityRef("appli"), appli]]);
  // A card outside the stack, level with the title band: its edge gives the search a line inside the band.
  rects.set(entityRef("free"), { x: 760, y: top + foreign + CLEARANCE, width: 80, height: 60 });
  COLUMNS.forEach((x, index) => {
    rects.set(entityRef(`b${String(index)}`), { x, y: 80, width: 120, height: 80 });
    rects.set(entityRef(`a${String(index)}`), { x, y: cardY, width: 120, height: 80 });
  });
  const envelope: Rect = { x: 0, y: 0, width: 700, height: appli.y + appli.height };
  const stack: LayerStack = {
    frames: [entityRef("metier"), entityRef("appli")],
    groups: [{
      frames: [entityRef("metier"), entityRef("appli")],
      envelope,
      corridors: [{ horizontal: true, rect: { x: 0, y: metier.height, width: 700, height: corridor }, tracks: subdivideChannelTracks(metier.height + CLEARANCE, top - CLEARANCE, SPACING) }],
    }],
    labels: [tab],
    envelope,
  };
  /** A serving link: the north side of an application card to the south side of a business card. */
  const serving = (id: string, from: number, to: number, shift: number): RouteRequest => ({
    id: relationRef(id),
    pairKey: [`a${String(from)}`, `b${String(to)}`].sort().join("|"),
    start: { x: COLUMNS[from]! + 60 + shift, y: cardY }, startExit: { x: 0, y: -1 },
    end: { x: COLUMNS[to]! + 60 + shift, y: 160 }, endExit: { x: 0, y: 1 },
    passable: new Set<EntityRef>([entityRef(`a${String(from)}`), entityRef(`b${String(to)}`), entityRef("metier"), entityRef("appli")]),
    envelope,
  });
  const requests = [
    serving("r0", 0, 2, -20), serving("r1", 1, 0, 0), serving("r2", 2, 1, 20), serving("r3", 0, 1, 20),
    serving("r4", 2, 0, -20), serving("r5", 1, 2, 40), serving("r6", 1, 1, -40),
  ];
  const route = (closed: boolean) => routeEdges({
    rects, requests, avoidFallbackInteriors: true, clearance: CLEARANCE, routeSpacing: SPACING, layerStack: stack, barriers: [tab],
    lanes: { xs: [-20, 870], ys: [-20, envelope.height + 20] },
    ...(closed ? { noTravel: { horizontal: [band] }, noTravelClearance: 0 } : {}),
  });
  return { band, tab, route };
};

type Routes = ReadonlyMap<unknown, readonly { readonly x: number; readonly y: number }[]>;
/** Horizontal travel strictly inside the title band, as `relation@y`. */
const rides = (routes: Routes, band: Rect): string[] => {
  const found: string[] = [];
  for (const [id, points] of routes) for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!, b = points[index]!;
    const inside = a.y > band.y + 1e-6 && a.y < band.y + band.height - 1e-6;
    if (Math.abs(a.y - b.y) < 1e-6 && inside && Math.abs(a.x - b.x) > 1) found.push(`${String(id)}@${String(a.y)}`);
  }
  return found;
};
/** Runs that enter the painted tab. */
const tabHits = (routes: Routes, tab: Rect): string[] => {
  const found: string[] = [];
  for (const [id, points] of routes) for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!, b = points[index]!;
    const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), up = Math.min(a.y, b.y), down = Math.max(a.y, b.y);
    if (right > tab.x + 1e-6 && left < tab.x + tab.width - 1e-6 && down > tab.y + 1e-6 && up < tab.y + tab.height - 1e-6) found.push(String(id));
  }
  return found;
};

/** Narrow corridors: the links do not all fit between the bands, and the band offers a line. */
const NARROW = [
  { corridor: 12, headRoom: 8, foreign: 10 },
  { corridor: 12, headRoom: 20, foreign: 22 },
  { corridor: 30, headRoom: 8, foreign: 34 },
] as const;
/** The same, and a corridor wide enough for every link. */
const CASES = [...NARROW, { corridor: 40, headRoom: 30, foreign: 22 }] as const;

describe("archimate@2 layer bands: the complete title band", () => {
  it.each(NARROW)("with the tab alone as obstacle a serving link rides the band (corridor $corridor, head room $headRoom)", ({ corridor, headRoom, foreign }) => {
    const { band, tab, route } = sheet(corridor, headRoom, foreign);
    const routed = route(false);
    expect(rides(routed.routes, band).length).toBeGreaterThan(0);
    expect(tabHits(routed.routes, tab)).toEqual([]);
  });

  it.each(CASES)("with the band closed to travel no link runs inside it, and every link is still drawn (corridor $corridor, head room $headRoom)", ({ corridor, headRoom, foreign }) => {
    const { band, tab, route } = sheet(corridor, headRoom, foreign);
    const routed = route(true);
    expect(rides(routed.routes, band)).toEqual([]);
    expect(tabHits(routed.routes, tab)).toEqual([]);
    expect([...routed.obstructed]).toEqual([]);
    expect(routed.routes.size).toBe(7);
    // Every link still leaves « Applicatif » upwards: it crosses the band, beside the tab.
    for (const points of routed.routes.values()) {
      const crossing = points.slice(1).some((point, index) => {
        const a = points[index]!;
        return Math.abs(a.x - point.x) < 1e-6 && Math.min(a.y, point.y) <= band.y + 1e-6 && Math.max(a.y, point.y) >= band.y + band.height - 1e-6;
      });
      expect(crossing).toBe(true);
    }
  });
});
