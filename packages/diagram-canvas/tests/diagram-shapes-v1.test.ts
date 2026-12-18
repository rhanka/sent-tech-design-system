import { readFileSync } from "node:fs";
import { canonicalBytes, DIAGRAM_NOTATION_V2_LAYER_TOKENS, digestOfPreimage as hash } from "@sentropic/diagram-core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  createDiagramShapesV1, DIAGRAM_SHAPES_V1_PIN, validateDiagramShapesV1 as read,
} from "../src/diagram-shapes-v1.js";
import { contract } from "../src/shapes/contract.js";
import { measure, negativeCases } from "./support/slideFixture.js";

const raw = readFileSync(new URL("../contracts/slide-16x9.v1.json", import.meta.url), "utf8");
const { input, expected } = JSON.parse(raw);
const frame = input.frame;
const clerk = "occurrence:e.clerk";
const handling = "occurrence:e.handling";
const usage = "occurrence:r.usage";
const assignment = "occurrence:r.assignment";
const fixture = () => {
  const { input: { shapes }, expected: { pivot } } = JSON.parse(raw);
  const body = shapes.body;
  return { shapes, pivot, body, p: body.placement, g: body.placement.geometry, view: pivot.views[0] };
};
type Sample = ReturnType<typeof fixture>;

function reseal(sample: Sample, geometry = true) {
  const { shapes, g } = sample;
  const { digest: _, ...preimage } = g;
  if (geometry) g.digest = hash(preimage);
  shapes.contentDigest = hash({ pin: shapes.pin, body: shapes.body });
  return read(shapes, sample.pivot, frame);
}

function refused(result: ReturnType<typeof read>, path?: string, code = "codec-input-invalid") {
  expect(result).toMatchObject({ status: "refused", diagnostics: [{ kind: "refused", code, ...(path && { path }) }] });
  expect(result).not.toHaveProperty("placement");
}

describe("closed shapes contract", () => {
  it("pins draft 2020-12 and the rules separately from the instance", () => {
    const packaged = JSON.parse(readFileSync(new URL("../contracts/diagram-shapes.v1.json", import.meta.url), "utf8"));
    expect(packaged).toEqual(contract);
    expect(packaged.pin).toEqual(DIAGRAM_SHAPES_V1_PIN);
    expect(hash({ schema: packaged.schema, rules: packaged.rules })).toBe("5ffbb36792e08f6bab2819bdce2f3b942fcb861c22af0b6686df42158ec18e38");
    const valid = new Ajv2020().compile(packaged.schema);
    expect(valid(input.shapes)).toBe(true);
    expect(valid({ ...input.shapes, claims: [] })).toBe(false);
  });

  const mutations: Record<string, (sample: Sample) => ReturnType<typeof read>> = {
    "omit shapes": s => read(undefined, s.pivot, frame),
    "unsupported request": s => read(s.shapes, s.pivot, "page"),
    "unknown contract": s => { s.shapes.pin.version = "2"; return reseal(s); },
    "stale instance": s => { s.body.layout.targetWidth++; return read(s.shapes, s.pivot, frame); },
    "stale geometry": s => { s.g.routes[usage][1].x++; return reseal(s, false); },
    "wrong source": s => { s.body.source.revision = "2"; return reseal(s); },
    "wrong layer": s => { s.body.nodes[clerk].layer = "physical"; return reseal(s); },
    "swapped roles": s => { s.body.edges[usage].source = clerk; return reseal(s); },
    "wrong side": s => { s.p.sides[usage].source = "top"; return reseal(s); },
    "lost box": s => { delete s.g.boxes[clerk]; return reseal(s); },
    "clipped bend": s => { s.g.routes[usage][1].x = -1; return reseal(s); },
  };
  it.each(negativeCases)("replays $mutation", ({ mutation, path, code }) => {
    refused(mutations[mutation]!(fixture()), path, code);
  });

  const invalid: Record<string, (s: Sample) => void> = {
    "extra claims": s => s.body.claims = [],
    "conformance": s => s.body.conformance = "partial",
    "notation pin": s => s.body.notationPin.id = "diagram-family",
    "view": s => s.p.viewId = "other",
    "duplicate view": s => s.pivot.views.push(s.view),
    "pivot version": s => s.pivot.format = "engram.diagram-pivot/0.1.0",
    "frame": s => s.p.frame = "slide-16x9",
    "units": s => s.g.frame = "emu",
    "off-centre": s => s.p.scene.y++,
    "shape": s => s.body.nodes[clerk].shape = "rect-wave",
    "extra box": s => s.g.boxes.extra = s.g.boxes[clerk],
    "occurrence kind": s => s.view.nodes[0].occurrence = usage,
    "role": s => s.view.edges[0].ends[0].role = "owner",
    "owner": s => s.pivot.relations[0].ends[0].entity = "entity:roster",
    "profile": s => s.pivot.elements[0].profile = "erd@1",
    "erd anchors": s => s.p.erd = { rows: {}, ends: {} },
    "hidden child": s => s.view.nodes[0].collapsed = true,
    "empty view": s => s.view.nodes = [],
    "parent": s => s.view.nodes[0].parent = handling,
    "containment arrow": s => s.pivot.relations[0].type = "groupingContainment",
    "missing provenance": s => delete s.g.provenance[usage],
    "wrong origin": s => s.g.origin = "preserved",
    "unverified author": s => { s.g.provenance[usage] = "author"; s.g.origin = "preserved"; },
    "short route": s => s.g.routes[usage].length = 1,
    "coincident": s => s.g.routes[usage][3] = s.g.routes[usage][0],
    "wrong dock": s => s.g.routes[usage][0].y--,
    "dimensions": s => s.g.boxes[clerk].height = 0,
    "clipped box": s => s.g.boxes[clerk].x = -1,
    "unknown label": s => s.g.labels = { other: s.g.boxes[clerk] },
    "missing label": s => s.pivot.relations[0].name = "Visible",
    "missing compensation": s => s.pivot.relations[0].type = "aggregation",
    "missing zone": s => s.view.zones = [{ zone: "area", members: [clerk] }],
    "extra zone": s => s.g.zoneBoxes = {},
    "missing member": s => s.view.zones = [{ zone: "area", members: ["other"] }],
    "zero width": s => s.body.layout.targetWidth = 0,
  };
  it.each(Object.keys(invalid))("refuses resealed %s", name => {
    const sample = fixture();
    invalid[name]!(sample);
    refused(reseal(sample));
  });

  it("refuses duplicate keys, malformed Unicode, cycles, accessors and non-finite numbers", () => {
    const bytes = canonicalBytes(input.shapes);
    refused(read(bytes.replace('"body":', '"b\\u006fdy":0,"body":'), expected.pivot, frame));
    const { shapes } = fixture();
    for (const value of [shapes, "\ud800", NaN, Infinity]) {
      shapes.bad = value;
      refused(read(shapes, expected.pivot, frame));
    }
    let invoked = false;
    Object.defineProperty(shapes, "bad", { get() { invoked = true; } });
    refused(read(shapes, expected.pivot, frame));
    expect(invoked).toBe(false);
  });

  it("checks preserved geometry evidence independently from the new digest", () => {
    const s = fixture();
    s.g.origin = "preserved";
    s.g.provenance[usage] = "author";
    reseal(s);
    const policy = { preserved: structuredClone(s.g) };
    expect(read(s.shapes, s.pivot, frame, policy).status).toBe("ok");
    s.g.routes[usage][1].x--;
    reseal(s);
    refused(read(s.shapes, s.pivot, frame, policy));
    policy.preserved.routes[usage][1].x--;
    refused(read(s.shapes, s.pivot, frame, policy));
  });

  it("requires a separately approved theme triple and supports a trusted instance receipt", () => {
    const sample = fixture();
    const themePin = { id: "fixture.light", version: "1.0.0", contentDigest: hash("theme") };
    sample.body.themePin = themePin;
    refused(reseal(sample), "shapes.body.themePin", "codec-contract-unsupported");
    const policy = { approvedThemes: [themePin], expectedContentDigest: sample.shapes.contentDigest };
    expect(read(sample.shapes, sample.pivot, frame, policy)).toEqual({ ...expected.reader, themePin });
    sample.g.routes[usage][1].x--;
    reseal(sample);
    refused(read(sample.shapes, sample.pivot, frame, policy), "shapes.contentDigest");
  });
});

describe("resolved scene projection", () => {
  const measured = measure().input;
  it("keeps a measured edge label, a separate zone and role order across reversed ends", () => {
    const { pivot, view } = fixture();
    view.zones = [{ zone: "area", members: [clerk, handling], label: "People" }];
    view.edges[1].ends.reverse();
    pivot.relations[1].ends.reverse();
    pivot.relations[1].name = "Uses";
    const zoneBoxes = { area: { x: -16, y: -32, width: 630, height: 182 } };
    const box = { x: 264, y: 166, width: 70, height: 24 };
    const scene = {
      ...measured.scene, bounds: { x: -16, y: -32, width: 630, height: 397 },
      labels: [{ occurrence: measured.scene.edges[1]!.occurrence, lines: ["Uses"], box }],
    };
    const result = createDiagramShapesV1({ ...measured, pivot, scene, zoneBoxes });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const { geometry } = result.shapes.body.placement;
    expect(geometry.labels).toEqual({ [usage]: box });
    expect(geometry.zoneBoxes).toEqual(zoneBoxes);
    expect(Object.keys(geometry.provenance)).toHaveLength(6);
    expect(geometry.routes[usage]).toEqual(measured.scene.edges[1]!.points);
    expect(read(result.shapes, pivot, frame).status).toBe("ok");
    view.zones[0].members.push("occurrence:e.roster");
    refused(read(result.shapes, pivot, frame));
  });

  it("preserves grouping as a nested node, both operators, Gap and every layer", () => {
    const { pivot, view } = fixture();
    const nodes = [...measured.scene.nodes];
    for (const [i, type] of ["node", "equipment", "goal", "resource", "gap", "location", "junction", "junction", "grouping"].entries()) {
      const entity = "entity:test" + i;
      const occurrence = "occurrence:test" + i;
      const attributes = type === "junction" ? { operator: { kind: "enum", value: i === 6 ? "and" : "or" } } : {};
      pivot.elements.push({ entity, type, profile: "archimate@2", attributes, parts: [], name: type });
      view.nodes.push({ entity, occurrence });
      const group = type === "grouping";
      nodes.push({ ...nodes[0]!, entity, occurrence: view.nodes.at(-1).occurrence,
        kind: group ? "zone" : "card", rect: group ? { x: -20, y: -20, width: 300, height: 184 } :
          { x: i * 100, y: 400, width: 84, height: 80 } });
    }
    const group = view.nodes.at(-1);
    pivot.relations.push({
      relation: "relation:contains", type: "groupingContainment", profile: "archimate@2", attributes: {},
      ends: [{ role: "child", entity: "entity:clerk" }, { role: "parent", entity: group.entity }],
    });
    Object.assign(view.nodes[0], { parent: group.occurrence, nestedBy: "relation:contains" });
    const scene = { ...measured.scene, nodes, bounds: { x: -20, y: -20, width: 860, height: 520 } };
    const result = createDiagramShapesV1({ ...measured, pivot, scene });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const body = result.shapes.body;
    expect(new Set(Object.values(body.nodes).map(n => n.layer))).toEqual(new Set(DIAGRAM_NOTATION_V2_LAYER_TOKENS));
    expect(body.nodes["occurrence:test4"]?.shape).toBe("rect-wave");
    expect(body.nodes["occurrence:test6"]?.variant).toBe("and");
    expect(body.nodes["occurrence:test7"]?.variant).toBe("or");
    expect(body.placement.geometry.zoneBoxes).toBeUndefined();
    expect(Object.keys(body.edges)).toEqual([assignment, usage]);
    pivot.relations.at(-1).ends[0].entity = "entity:handling";
    refused(read(result.shapes, pivot, frame));
  });

  it("requires explicit side evidence at a corner and never infers a side from centres", () => {
    const { pivot } = fixture();
    const edges = [...measured.scene.edges];
    edges[0] = { ...edges[0]!, points: [{ x: 260, y: 0 }, edges[0]!.points[1]!] };
    const sample = { ...measured, pivot, scene: { ...measured.scene, edges } };
    expect(createDiagramShapesV1(sample).status).toBe("refused");
    expect(createDiagramShapesV1({ ...sample, docks: { [assignment]: { source: "east", target: "west" } } }).status).toBe("ok");
    expect(createDiagramShapesV1({ ...sample, docks: { [assignment]: { source: "south", target: "west" } } }).status).toBe("refused");
  });

  it("fails closed on missing siblings, folds, bundles and unsupported decorations", () => {
    const { pivot } = fixture();
    const { scene } = measured;
    for (const change of [
      { nodes: scene.nodes.slice(1) }, { nodes: scene.nodes.map(n => ({ ...n, collapsed: true })) },
      { edges: scene.edges.map(e => ({ ...e, bundle: {} })) }, { badges: [{}] }, { linkLegend: {} },
    ]) {
      const result = createDiagramShapesV1({ ...measured, pivot, scene: { ...scene, ...change } as typeof scene });
      expect(result.status).toBe("refused");
      expect(result).not.toHaveProperty("shapes");
    }
  });
});
