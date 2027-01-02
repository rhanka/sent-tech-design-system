import { describe, expect, it } from "vitest";
import { views, stream } from "../examples/archimate/loan.mjs";
import { drawDossierDiagram, dossierDiagramLayout } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";

type Route = readonly { x: number; y: number }[];

// Closed orthogonal segments intersect when their projections overlap on both axes.
function intersects(left: Route, right: Route) {
  return left.slice(1).some((b, i) => right.slice(1).some((d, j) => {
    const a = left[i]!, c = right[j]!;
    return (["x", "y"] as const).every(k =>
      Math.max(a[k], b[k]) >= Math.min(c[k], d[k]) && Math.max(c[k], d[k]) >= Math.min(a[k], b[k]));
  }));
}

const expected = new Map([
  [2, [10, 13, 0]], [3, [9, 4, 0]], [4, [25, 6, 0]], [5, [24, 22, 0]], [6, [18, 17, 0]], [7, [12, 9, 0]],
  [8, [9, 8, 0]], [9, [15, 0, 0]], [10, [34, 24, 0]], [11, [12, 7, 7]], [12, [20, 14, 14]], [13, [16, 12, 0]],
  [22, [19, 11, 11]], [23, [40, 16, 14]], [38, [23, 0, 0]], [39, [23, 18, 6]], [40, [23, 16, 0]], [58, [5, 3, 3]],
]);

describe.each(views)("equipment loan $id", (view) => {
  const { id, scene, title, number } = view;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  it.each([1440, 390])("preserves expanded identities, geometry and relations at %i", targetWidth => {
    const draw = drawDossierDiagram(id, title, { ...layout, targetWidth }, []);
    expect(draw.diagnostics).toEqual([]);
    const { nodes, edges } = draw.scene;
    expect([nodes.length, edges.length, draw.svg.match(/data-scene-label=/g)?.length ?? 0]).toEqual(expected.get(number));
    const ids = Object.values(layout.document.relations).filter(r => r.type !== "groupingContainment").map(r => r.id.slice(9));
    expect([...draw.svg.matchAll(/data-scene-edge="occurrence:r\.([^"]+)"/g)].map(m => m[1]).sort()).toEqual(ids.sort());
    expect(draw.svg).not.toContain("…");
    const rect = (name: string) => nodes.find(n => n.entity === "entity:" + name)!.rect;
    // Enforce the stronger invariant on the whole pilot, including branches
    // and routes without a straight alternative. Check both ends of every
    // orthogonal segment before SVG rounding and arrowhead trimming.
    const { labels } = draw.scene;
    expect(labels).toHaveLength(expected.get(number)![2]!);
    for (const { points, occurrence, archimate } of edges) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!, b = points[i]!;
        expect(a.x === b.x || a.y === b.y, occurrence).toBe(true);
        expect(Math.hypot(b.x - a.x, b.y - a.y), occurrence).toBeGreaterThanOrEqual(16);
        for (const { box, occurrence: owner, onRoute } of labels) {
          if (owner === occurrence && onRoute) continue;
          expect(box.x + box.width + 6 <= Math.min(a.x, b.x) || box.x - 6 >= Math.max(a.x, b.x) ||
            box.y + box.height + 6 <= Math.min(a.y, b.y) || box.y - 6 >= Math.max(a.y, b.y), occurrence).toBe(true);
        }
      }
      const ends = scene.relations["relation:" + occurrence.slice("occurrence:r.".length)]!.endpoints;
      const [source, target] = ends.map(({ target }) => nodes.find(n => n.entity === target));
      if (source && target) {
        const a = source.rect, b = target.rect;
        if (Math.max(a.x, b.x) < Math.min(a.x + a.width, b.x + b.width) ||
            Math.max(a.y, b.y) < Math.min(a.y + a.height, b.y + b.height)) {
          expect(points, occurrence).toHaveLength(2);
        }
      }
      for (const [index, node] of [source, target].entries()) {
        const tip = index ? points.at(-1)! : points[0]!;
        const next = index ? points.at(-2)! : points[1]!;
        if (node) {
          const box = node.rect;
          const type = layout.document.entities[node.entity]!.type;
          const radius = /-(service|event)$/.test(type) ? 32 : /-process$|^value-stream$|^capability$|^course-of-action$/.test(type) ? 20
            : /^(stakeholder|driver|goal|outcome|assessment|requirement|constraint|principle|value)$/.test(type) ? 16 : 0;
          const cross = tip.x === next.x ? Math.min(tip.x - box.x, box.x + box.width - tip.x)
            : Math.min(tip.y - box.y, box.y + box.height - tip.y);
          expect(cross, occurrence).toBeGreaterThanOrEqual(radius);
        }
        if (index ? archimate?.style.target : archimate?.style.source) for (const { box } of labels) {
          expect(Math.max(box.x - tip.x, tip.x - box.x - box.width, box.y - tip.y, tip.y - box.y - box.height),
            occurrence).toBeGreaterThanOrEqual(24);
        }
      }
    }
    for (const { occurrence, box, pill, onRoute } of labels) {
      const points = edges.find(edge => edge.occurrence === occurrence)!.points;
      const centerX = box.x + box.width / 2, centerY = box.y + box.height / 2;
      if (occurrence === "occurrence:r.member.borrower") {
        expect(onRoute).toBeUndefined();
        expect(Math.abs(centerY - points[0]!.y) - box.height / 2).toBeGreaterThanOrEqual(40);
      } else {
        expect(onRoute, occurrence).toBe(true);
        expect(points.slice(1).some((end, index) => {
          const start = points[index]!;
          return start.x === end.x ? centerX === start.x && box.y >= Math.min(start.y, end.y) && box.y + box.height <= Math.max(start.y, end.y)
            : centerY === start.y && box.x >= Math.min(start.x, end.x) && box.x + box.width <= Math.max(start.x, end.x);
        }), occurrence).toBe(true);
      }
      for (const other of labels) if (other.occurrence !== occurrence) {
        expect(box.x + box.width + 6 <= other.box.x || box.x >= other.box.x + other.box.width + 6 ||
          box.y + box.height + 6 <= other.box.y || box.y >= other.box.y + other.box.height + 6, occurrence).toBe(true);
      }
      const shaft = draw.svg.split('data-scene-edge="' + occurrence + '"')[1]!.split("/>")[0]!;
      const tag = draw.svg.split('data-scene-label="' + occurrence + '"')[1]!.split("/>")[0]!;
      expect(tag).toContain(' rx="');
      for (const attr of ['stroke="' + pill!.stroke + '"', 'stroke-width="' + pill!.width + '"']) {
        expect(shaft).toContain(attr);
        expect(tag).toContain(attr);
      }
      for (const { kind, rect: b } of nodes) {
        const outside = box.x + box.width + 6 <= b.x || box.x >= b.x + b.width + 6 ||
          box.y + box.height + 6 <= b.y || box.y >= b.y + b.height + 6;
        const inside = kind === "zone" && box.x >= b.x + 6 && box.y >= b.y + 72 &&
          box.x + box.width + 6 <= b.x + b.width && box.y + box.height + 6 <= b.y + b.height;
        expect(outside || inside, occurrence).toBe(true);
      }
    }
    const cards = nodes.filter(n => n.kind === "card");
    expect(cards.every(n => n.rect.height === ([5, 23].includes(number) ? 195 : 146.25))).toBe(true);
    const route = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
    if (number === 7) {
      // The straight branch to Simple used to cut the next branch to Affordable.
      const starts = ["wait", "simple", "affordable"].map(name => route("once." + name)[0]!.x);
      const ends = ["once", "share", "flexible"].map(name => route(name + ".affordable").at(-1)!.x);
      expect(starts[0]).toBeLessThan(starts[1]!);
      expect(starts[1]).toBeLessThan(starts[2]!);
      expect(route("once.simple")).toHaveLength(2);
      expect(ends[1]! - ends[0]!).toBeGreaterThanOrEqual(rect("affordable").width / 5);
      expect(ends[2]! - ends[1]!).toBeCloseTo(ends[1]! - ends[0]!);
    }
    if (number === 10) {
      const frame = rect("principles");
      expect(frame.x + frame.width).toBe(rect("limits").x);
      expect(frame.width).toBe(rect("limits").width);
      expect(rect("reuse").x).toBeGreaterThan(frame.x);
    }
    if (number === 13) {
      const spine = route("preserve.viable");
      expect(spine).toHaveLength(2);
      for (const [parent, left, right] of [["viable", "renew", "affordable"], ["preserve", "online", "consolidate"]] as const) {
        const box = rect(parent), axis = box.x + box.width / 2;
        expect(spine.every(p => p.x === axis)).toBe(true);
        const west = route(parent + "." + left), east = route(parent + "." + right);
        expect(west).toHaveLength(3);
        expect(west[0]).toEqual({ x: box.x, y: box.y + box.height / 2 });
        expect(east).toEqual(west.map(({ x, y }) => ({ x: 2 * axis - x, y })));
        expect(west.every(p => p.x < axis)).toBe(true);
        expect(west[1]!.x).toBe(west[2]!.x);
        // The spine and both realizations rising from the capabilities stay clear of each fork.
        for (const name of ["preserve.viable", "intake.online", "stock.consolidate"]) {
          const below = route(name);
          expect(intersects(west, below) || intersects(east, below), parent + " fork vs " + name).toBe(false);
        }
      }
    }
    if (number === 9) {
      expect(nodes.filter(node => node.kind === "zone")).toHaveLength(7);
      expect(nodes.every(node => layout.document.entities[node.entity]!.type === "assessment")).toBe(true);
      expect(draw.svg.match(/data-archimate-nested="true"/g)).toHaveLength(7);
      expect(draw.svg.match(/data-archimate-icon="assessment"/g)).toHaveLength(15);
    }
    if (number === 38) {
      const x = (name: string) => rect(name).x + rect(name).width / 2;
      expect(draw.svg).toContain('data-archimate-note="" transform="translate(');
      expect(draw.svg.match(/data-archimate-column="\d+" d="M[\d.]+ -72V/g)).toHaveLength(12);
      expect(draw.svg.match(/data-archimate-column=/g)).toHaveLength(12);
      const columns = [["request"], ["reserve", "find", "booked", "certainty", "stock"],
        ["collect", "wait", "fast", "counter", "packing"], ["use", "safe", "help"], ["back", "refund", "check"]];
      for (const column of columns) expect(new Set(column.map(x)).size).toBe(1);
      const xs = columns.map(([key]) => x(key!));
      expect(new Set(xs).size).toBe(5);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    if (number === 22 || number === 23) {
      expect(draw.svg.match(/data-archimate-shape="chevron"/g)).toHaveLength(3);
      const path = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
      expect(path("demand")).toHaveLength(2);
      expect(path("demand")[1]!.x).toBe(rect("reserve").x + 24);
      expect(path("selection.reserve")[0]!.y).toBe(rect("selection").y);
      expect(Object.values(layout.document.entities).filter(e => e.type === "capability")).toHaveLength(number === 22 ? 6 : 25);
      if (number === 23) {
        const gap = rect("matching").y - rect("intake").y - rect("intake").height;
        expect(gap).toBe(72);
        for (const [group, ...cards] of [["selection", "intake", "advice"], ["desk", "counter", "packing"],
          ["closing", "returns", "check"], ["common", "logistics", "risk", "privacy", "finance", "staff", "supply"]] as const) {
          expect(rect(group).width).toBe(cards.length * rect(cards[0]!).width + (cards.length - 1) * gap + 48);
          cards.slice(1).forEach((card, index) => expect(rect(card).x - rect(cards[index]!).x - rect(card).width).toBe(gap));
        }
        const end = path("strategy.loan").at(-1)!;
        expect(end.y).toBe(rect("loan").y + rect("loan").height);
      }
      for (const [branch, transfer] of [["benefit", "reserve.collect"], ["kit", "collect.back"], ["result", "back.outcome"]] as const) {
        const p = path(branch).at(-1)!;
        expect(p.y).toBe(path(transfer)[0]!.y);
        expect(path(branch)).toHaveLength(2);
        expect(p.x).toBeCloseTo((path(transfer)[0]!.x + path(transfer).at(-1)!.x) / 2);
      }
      const shaft = path("reserve.collect");
      expect(shaft.at(-1)!.x).toBe(rect("collect").x + 24);
    } else expect(draw.svg).not.toContain('data-archimate-shape="chevron"');
    if (number === 58) {
      const child = rect("hold"), parent = rect("inventory");
      expect(child.y).toBeGreaterThanOrEqual(parent.y + 72);
      expect(child.x + child.width).toBeLessThan(parent.x + parent.width);
      const frame = draw.svg.split('data-scene-occurrence="occurrence:e.inventory"')[1]!.split("data-scene-connectors")[0]!;
      expect(frame).toContain("applicationFill");
      expect(frame).toContain("data-archimate-icon=");
      expect(frame).toContain('data-toggle="true"');
      // The two faces only touch in projection. Both required bends must
      // stay rounded even after trimming the fractional arrowhead position.
      expect(rect("accepted").y).toBe(child.y + child.height);
      expect(route("hold.held")).toHaveLength(2);
      expect(route("accepted.hold")).toHaveLength(4);
      const path = draw.svg.split('data-scene-edge="occurrence:r.accepted.hold"')[1]!.split("/>")[0]!;
      expect(path.match(/Q/g)).toHaveLength(2);
      for (const edge of edges.filter(e => e.archimate?.type === "triggering")) {
        for (const bend of edge.points.slice(1, -1)) expect(bend.x).toBeGreaterThanOrEqual(parent.x + parent.width + 16);
      }
    }
    if (number === 39) {
      expect(rect("member").x).toBe(rect("verify").x);
      expect(rect("borrower").x).toBe(rect("queue").x);
      expect(rect("borrower").x - rect("member").x).toBe(rect("handover").x - rect("queue").x);
      for (const [a, b] of [["before", "during"], ["during", "after"]] as const) {
        const trigger = edges.find(edge => edge.occurrence === "occurrence:r." + a + "." + b)!;
        expect(trigger.points).toHaveLength(2);
        expect(trigger.points[0]!.x).toBe(rect(a).x + rect(a).width);
        expect(trigger.points[1]!.x).toBe(rect(b).x);
      }
      const notifications = nodes.filter(node => node.presentation?.concept === "notify");
      expect(notifications).toHaveLength(2);
      expect(draw.svg).toContain("Légende");
    }
    if (number === 40) {
      const path = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
      expect(path("read").at(-1)!.y).toBeCloseTo(rect("slip").y + rect("slip").height - 12);
      expect(path("write").at(-1)!.y).toBeCloseTo(rect("ticket").y + rect("ticket").height - 12);
      expect(path("send.delivery")).toHaveLength(2);
      expect(nodes.filter(n => n.presentation?.bandLayer)).toHaveLength(6);
      const ys = ["slip", "apply", "booking", "prepare", "pick", "inventory"].map(k => rect(k).y);
      expect(new Set(ys).size).toBe(6);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
    }
  });
  it("folds typed parents and groupings without leaving children visible", () => {
    const folded = drawDossierDiagram(id, title, layout, layout.containers);
    expect(folded.diagnostics).toEqual([]);
    const children: string[] = Object.values(layout.document.relations).filter(r => r.type === "groupingContainment")
      .map(r => r.endpoints.find(e => e.role === "child")!.target);
    expect(folded.scene.nodes.map(n => n.entity).sort()).toEqual(Object.keys(scene.entities).filter(k => !children.includes(k)).sort());
  });
});

it("orders a reversed row of principles by the barycentre of its goals", () => {
  const { id, title, scene } = views.find(v => v.number === 7)!;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const composition = layout.hints!.composition!;
  const root = composition.grids!.root!;
  const cells = { ...root.cells, "entity:share": { column: "c3" }, "entity:flexible": { column: "c2" } };
  const hints = { ...layout.hints, composition: { ...composition, grids: { root: { ...root, cells } } } };
  const draw = drawDossierDiagram(id, title, { ...layout, hints }, []);
  expect(draw.diagnostics).toEqual([]);
  const x = (key: string) => draw.scene.nodes.find(n => n.entity === "entity:" + key)!.rect.x;
  expect(x("share")).toBeLessThan(x("flexible"));
  expect(x("share")).toBe(x("affordable"));
});

it("retains grouping padding unless a join or flush card edge is authored", () => {
  const { id, title, scene } = views.find(v => v.number === 10)!;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const presentation = layout.presentation;
  for (const flush of [false, true]) {
    const entities = { ...presentation.entities,
      "occurrence:e.principles": { ...presentation.entities["occurrence:e.principles"]!, joinNext: false },
      "occurrence:e.reuse": { ...presentation.entities["occurrence:e.reuse"]!, ...(flush ? { groupingEdge: "left" as const } : {}) },
    };
    const draw = drawDossierDiagram(id, title, { ...layout, presentation: { ...presentation, entities } }, []);
    expect(draw.diagnostics).toEqual([]);
    const rect = (key: string) => draw.scene.nodes.find(n => n.entity === "entity:" + key)!.rect;
    const group = rect("principles");
    expect(group.x + group.width).toBeLessThan(rect("limits").x);
    expect(rect("reuse").x - group.x).toBe(flush ? 0 : 24);
  }
});

it("keeps the Inventaire toggle on the left when only its title is left-aligned", () => {
  const { id, title, scene } = views.find(v => v.number === 58)!;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const { presentation } = layout;
  const key = "occurrence:e.inventory";
  expect(presentation.entities[key]?.align).toBeUndefined();
  for (const right of [false, true]) {
    const entities = { ...presentation.entities, [key]: {
      ...presentation.entities[key]!, align: "left" as const, ...(right ? { foldSide: "right" as const } : {}),
    } };
    const render = (collapsed: typeof layout.containers) =>
      drawDossierDiagram(id, title, { ...layout, targetWidth: 1440, presentation: { ...presentation, entities } }, collapsed);
    const expanded = render([]);
    const frame = expanded.svg.split('data-scene-occurrence="' + key + '"')[1]!.split("data-scene-connectors")[0]!;
    const width = expanded.scene.nodes.find(n => n.occurrence === key)!.rect.width;
    expect(frame).toContain('data-archimate-role="title" x="' + (right ? 12 : 52) + '"');
    expect(frame).toContain('data-collapsed="false" data-fold-button="" transform="translate(' + (right ? width - 40 : 8) + ' 8)"');
    expect(render(layout.containers).svg).toContain('data-collapsed="true" data-fold-button="" transform="translate(' + (right ? 220 : 8) + ' 8)"');
  }
});

it.each([11, 12, 22, 23, 39, 58])("does not reserve any box spacing for VP %i captions", number => {
  const { id, title, scene } = views.find(view => view.number === number)!;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const withLabels = drawDossierDiagram(id, title, layout, []).scene;
  const withoutLabels = drawDossierDiagram(id, title, { ...layout, presentation: { ...layout.presentation, relations: {} } }, []).scene;
  expect(withoutLabels.labels).toEqual([]);
  expect(withLabels.nodes.map(node => node.rect)).toEqual(withoutLabels.nodes.map(node => node.rect));
  expect(withLabels.edges.map(edge => edge.points)).toEqual(withoutLabels.edges.map(edge => edge.points));
});

it("supports beside as an explicit presentation choice on a normally inline label", () => {
  const { id, title, scene } = views.find(view => view.number === 39)!;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const relations = { ...layout.presentation.relations, "relation:loanDesk.borrower": { label: "serving", labelPlacement: "beside" as const } };
  const result = drawDossierDiagram(id, title, { ...layout, presentation: { ...layout.presentation, relations } }, []);
  const caption = result.scene.labels.find(label => label.occurrence === "occurrence:r.loanDesk.borrower")!;
  const edge = result.scene.edges.find(edge => edge.occurrence === caption.occurrence)!;
  expect(caption.onRoute).toBeUndefined();
  expect(Math.abs(caption.box.x + caption.box.width / 2 - edge.points[0]!.x) - caption.box.width / 2).toBeGreaterThanOrEqual(10);
});

it("refuses raw offsets in the relationship presentation", () => {
  const { id, scene } = views.find(view => view.number === 39)!;
  const extensions = scene.extensions.map(extension => extension.namespace === "sentropic:diagram-presentation"
    ? { ...extension, source: extension.source!.replace('"offset"', '64') } : extension);
  expect(() => readDossierScene(id, { ...scene, extensions })).toThrow(/label placement/);
});

it("moves the attachment with the transfer after adding a fourth stage", () => {
  const v = stream(22, ["request", "reserve", "collect", "back"]);
  const layout = dossierDiagramLayout(readDossierScene(v.id, v.scene));
  for (const targetWidth of [390, 1440]) {
    const { svg, scene, diagnostics } = drawDossierDiagram(v.id, v.title, { ...layout, targetWidth }, []);
    expect(diagnostics).toEqual([]);
    expect(svg.match(/data-archimate-shape="chevron"/g)).toHaveLength(4);
    const path = (key: string) => scene.edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
    expect(path("benefit")).toHaveLength(4);
    const p = path("benefit").at(-1)!;
    expect(p.y).toBe(path("reserve.collect")[0]!.y);
    expect(p.x).toBeCloseTo((path("reserve.collect")[0]!.x + path("reserve.collect")[1]!.x) / 2);
  }
});

it("restacks the same map on a phone without the comparison opt-in", () => {
  const v = views.find(view => view.number === 38)!;
  const layout = dossierDiagramLayout(readDossierScene(v.id, v.scene));
  const { scene } = drawDossierDiagram(v.id, v.title, { ...layout, targetWidth: 390, hints: { ...layout.hints, keepStageColumns: false } }, []);
  const stages = scene.nodes.filter(n => layout.document.entities[n.entity]?.type === "value-stream");
  expect(new Set(stages.map(n => n.rect.x)).size).toBe(1);
  expect(new Set(stages.map(n => n.rect.y)).size).toBe(5);
});

it.each(["value", "data-object"])("keeps both shafts for a %s referring to a flow", type => {
  const source = views[0]!.scene;
  const entities = Object.fromEntries(["reserve", "collect", "certainty"].map(name => {
    const e = source.entities["entity:" + name]!;
    if (type === "value") return [e.id, e];
    const { aspect: _aspect, ...attributes } = e.attributes;
    return [e.id, { ...e, type: e.type === "value" ? type : "application-component",
      attributes: { ...attributes, layer: { kind: "enum", value: "application" } } }];
  }));
  const relations = Object.fromEntries(["relation:benefit", "relation:reserve.collect"].map(id => [id, source.relations[id]]));
  const scene = { ...source, entities, relations, extensions: [] };
  const result = renderDossierDiagramSvg({ id: "attachment", scene });
  for (const variant of [result.wide, result.narrow]) {
    expect(variant.expandedSvg.match(/data-scene-edge=/g)).toHaveLength(2);
    expect(variant.expandedSvg).toBe(variant.foldedSvg);
  }
});

function withBenefitSource(target: string) {
  const { id, title, scene } = views[0]!;
  const key = "relation:benefit";
  const benefit = scene.relations[key]!;
  const endpoints = benefit.endpoints.map(e => e.role === "source" ? { ...e, target } : e);
  return { id, title, scene: { ...scene, relations: { ...scene.relations, [key]: { ...benefit, endpoints } } } };
}

it("reports an obstructed branch when the card overlaps the shaft's row", () => {
  const { id, title, scene } = withBenefitSource("entity:demand");
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const { diagnostics } = drawDossierDiagram(id, title, layout, []);
  expect(diagnostics).toContainEqual(expect.objectContaining({
    code: "route-obstructed", message: expect.stringContaining("no clear shaft attachment"),
  }));
});

it("rejects a branch between two shafts before drawing", () => {
  const { id, scene } = withBenefitSource("relation:collect.back");
  expect(() => readDossierScene(id, scene)).toThrow(/@relation to @relation/);
});
