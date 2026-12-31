import { DIAGRAM_SCENE_SPACING } from "../../src/layout/spacing.generated.js";
import { expect, it } from "vitest";
import { planView, readBpmn, serializeView, type Graph, type Shape } from "../../src/views/index.js";
import { bpmnFixtures, files, viewFixtures } from "../../src/views/fixtures/index.js";
import { DiagramViewHost } from "../../src/views/host.js";

const flat = (s: Shape): Shape[] => [s, ...(s.children ?? []).flatMap(flat)];
const base = { title: "Diagram", prefix: "a-", notation: "bpmn", layout: "workflow" } as const;
for (const fixture of bpmnFixtures) {
  it("Legend / " + fixture.id, async () => {
    const plan = await planView(fixture.graph, { ...base, ...fixture });
    const svg = serializeView(plan), shapes = flat(plan.root);
    const ids = (key: string) => shapes.flatMap(s => s.attrs[key] ?? []).sort();
    const shown = fixture.graph.cards.filter(card => !card.parent || !fixture.collapsed?.includes(card.parent));
    expect(ids("data-card")).toEqual(shown.map(c => c.id).sort());
    expect(ids("data-link")).toEqual(fixture.graph.links.map(l => l.id).sort());
    const inside = (id: string) => flat(shapes.find(s => s.attrs["data-card"] === id)!);
    if (fixture.id === "task-gradient") {
      const gradient = inside("a").find(s => s.tag === "linearGradient")!;
      expect(gradient.attrs.id).toBe("a-task-a");
      expect(gradient.children?.map(s => [s.tag, s.attrs.offset, s.attrs["stop-color"]])).toEqual([
        ["stop", 0, "var(--st-bpmn-taskFill, #f6f1ea)"], ["stop", 1, "var(--st-bpmn-taskFillEnd, #ece2d4)"],
      ]);
      expect(inside("a").find(s => s.tag === "rect")?.attrs.fill).toBe("url(#a-task-a)");
    }
    if (fixture.id === "event-rings") {
      const rings = (id: string) => inside(id).filter(s => s.tag === "circle").map(c => c.attrs["stroke-width"]);
      expect([rings("start"), rings("catch"), rings("end")]).toEqual([[2.2], [2.2, 2.2], [6.6]]);
    }
    if (fixture.id === "typed-tasks") expect(ids("data-icon")).toEqual(["manual", "message", "receive", "rule", "script", "service", "user"]);
    if (fixture.id === "unbroken-name") {
      for (const card of shown) expect(inside(card.id).filter(s => s.tag === "text").map(s => s.content).join("")).toBe(card.title);
    }
    if (fixture.id === "flow-name") expect(shapes.find(s => s.attrs["data-label"] === "a-b-flow")?.children?.map(c => c.content)).toEqual([undefined, "accepté"]);
    if (fixture.id === "attached-app") {
      expect(inside("app").some(s => s.attrs["data-toggle"] || s.attrs["data-call"])).toBe(false);
      expect(plan.facts.boxes.find(b => b.id === "app")?.hung).toBe("a");
    }
    expect(svg).not.toMatch(/NaN|Infinity|<image|<foreignObject|undefined/);
    const paths = (id: string) => inside(id).filter(s => s.tag === "path");
    const rect = (id: string) => inside(id).find(s => s.tag === "rect")!.attrs;
    const text = (id: string) => inside(id).filter(s => s.tag === "text");
    const heads = shapes.find(s => s.attrs["data-head"])?.children ?? [];
    const shaft = shapes.find(s => s.attrs["data-link"])?.children?.[0]?.attrs;
    switch (fixture.id) {
      case "call-activity":
        expect(rect("call").fill).toContain("--st-bpmn-externalFill");
        expect(ids("data-call")).toEqual(["call"]);
        break;
      case "gateway-marks":
      case "gateways":
        for (const card of shown) {
          expect(paths(card.id)[0]?.attrs.fill).toContain("--st-bpmn-gatewayFill");
          expect(inside(card.id).filter(s => s.tag === "path" || s.tag === "circle").length).toBeGreaterThan(1);
        }
        break;
      case "data-page":
        expect(paths("b")).toHaveLength(2);
        expect(paths("b")[0]?.attrs.fill).toContain("--st-bpmn-dataFill");
        break;
      case "input-output":
        expect(paths("data-input")[2]?.attrs.fill).toBe("none");
        expect(paths("data-output")[2]?.attrs.fill).toContain("--st-bpmn-externalLine");
        break;
      case "document":
        expect(paths("b")[0]?.attrs.d).toContain("Q");
        expect(shaft?.stroke).toContain("--st-bpmn-docLink");
        expect(heads).toHaveLength(0);
        break;
      case "lane-column":
      case "pool-strip": {
        const pool = fixture.id === "pool-strip";
        const band = inside(pool ? "p" : "l1");
        const strip = band.filter(s => s.tag === "rect")[1]!;
        expect(strip.attrs.width).toBe(pool ? 66 : 88);
        expect(strip.attrs.fill).toContain(pool ? "--st-bpmn-poolFill" : "--st-bpmn-laneHeaderFill");
        expect(band.find(s => s.attrs["data-slot"] === "title")?.attrs.transform).toMatch(/^rotate\(-90 /);
        break;
      }
      case "notched-flow":
        expect(heads).toHaveLength(1);
        expect(heads[0]?.attrs.d).toMatch(/^M[^L]+L[^L]+L[^L]+L[^L]+Z$/);
        break;
      case "red-data-link":
        expect(shaft?.stroke).toContain("#b85450");
        expect(shaft?.["stroke-dasharray"]).toBe("11 11");
        expect(heads).toHaveLength(0);
        break;
      case "file-colours": expect(rect("a")).toMatchObject({ fill: "#132331", stroke: "#112233" }); break;
      case "contrast": expect(text("a")[0]?.attrs.fill).toBe("#ffffff"); break;
      case "outside-ink": expect(shapes.find(s => s.attrs["data-outside"] === "a")?.attrs.fill).toBe("#223344"); break;
      case "instance-prefix": {
        const other = flat((await planView(fixture.graph, { ...base, prefix: "b-" })).root);
        for (const { id } of shown) {
          expect(rect(id).fill).toBe(`url(#a-task-${id})`);
          expect(other.some(s => s.attrs.fill === `url(#b-task-${id})`)).toBe(true);
        }
        break;
      }
      case "no-logo": expect(shapes.filter(s => s.tag === "text").map(s => s.content)).toEqual(["Contrôler"]); break;
      case "fold-marker": expect(inside("sub").find(s => s.attrs["data-toggle"])?.attrs["aria-expanded"]).toBe("false"); break;
      case "attached-app":
        expect(rect("app").fill).toContain("--st-bpmn-appFill");
        expect(text("app").map(s => s.content).join(" ")).toBe("Suivi logistique régional");
        break;
      case "automatic-lanes": expect(ids("data-frame")).toEqual(["l1", "l2"]); break;
      case "fontSize": expect(text("a")[0]?.attrs["font-size"]).toBe(33); break;
      case "strokeWidth": expect(shaft?.["stroke-width"]).toBe(4.4); break;
      case "fill": expect(inside("a").find(s => s.tag === "stop")?.attrs["stop-color"]).toBe("#88aacc"); break;
      case "laneFill": expect(inside("l1").filter(s => s.tag === "rect")[1]?.attrs.fill).toBe("#88aacc"); break;
      case "dataLinkArrow": expect(heads[0]?.attrs.fill).toBe("none"); break;
      case "open-call": expect(shapes.find(s => s.attrs["data-call"] === "payment")?.attrs).toMatchObject({ role: "button", tabindex: 0 }); break;
      case "triggered-events":
        expect(ids("data-icon")).toEqual(["compensation", "condition", "error", "escalation", "link", "message", "signal", "timer"]);
        expect(inside("terminate").filter(s => s.tag === "circle")).toHaveLength(3);
        break;
      case "subprocess":
      case "transaction":
      case "event-subprocess":
      case "group":
        expect(inside("parent").find(s => s.attrs["data-toggle"])?.attrs["aria-expanded"]).toBe("true");
        if (fixture.id === "transaction") expect(inside("parent").filter(s => s.tag === "rect" && s.attrs.rx)).toHaveLength(2);
        if (fixture.id === "group") expect(rect("parent")["stroke-dasharray"]).toBe("18 7 4 7");
        if (fixture.id === "event-subprocess") expect(rect("parent")["stroke-dasharray"]).toBe("4 7");
        break;
      case "store": expect(paths("s")[0]?.attrs.fill).toContain("--st-bpmn-dataFill"); break;
      case "annotation": expect(text("a").map(s => s.content).join(" ")).toBe("Révision annuelle"); break;
      case "message":
        expect(shaft?.["stroke-dasharray"]).toBe("17.6 13.2");
        expect(heads.map(s => s.tag)).toEqual(["circle", "path"]);
        break;
      case "conditional":
      case "default":
        expect(heads).toHaveLength(2);
        expect(String(heads[0]?.attrs.d).endsWith("Z")).toBe(fixture.id === "conditional");
        break;
    }
    if (fixture.id === "boundary") {
      const [host, event] = ["a", "boundary"].map(id => plan.facts.boxes.find(b => b.id === id)!.rect);
      expect(event!.y + event!.height / 2).toBeCloseTo(host!.y + host!.height);
    }
  });
}

it("uses one shared lane edge, retains gaps for other notations, and separates pools", async () => {
  const graph = bpmnFixtures.find(f => f.id === "automatic-lanes")!.graph;
  for (const notation of ["bpmn", "atlas", "simple", "archimate"] as const) {
    for (const collapsed of [[], ["l1"], ["l2"], ["l1","l2"]]) {
      const plan = await planView(graph, { ...base, notation, collapsed });
      const a = plan.facts.boxes.find(b => b.id === "l1")!.rect;
      const b = plan.facts.boxes.find(b => b.id === "l2")!.rect;
      const gap = b.y - a.y - a.height;
      if (notation === "bpmn") {
        expect(gap).toBeCloseTo(0);
        const frames = flat(plan.root).filter(s => s.attrs["data-frame"]);
        expect(frames).toHaveLength(2);
        expect(frames[0]!.attrs.d).not.toContain(`M0 ${a.height}H`);
        expect(frames[1]!.attrs.d).toContain(`M0 0H`);
      } else expect(gap).toBeGreaterThan(0);
    }
  }
  const pools: Graph = { cards: ["first", "second"].map(id => ({ id, type: "pool", title: id })), links: [] };
  const { facts } = await planView(pools, base);
  expect(facts.boxes[1]!.rect.y - facts.boxes[0]!.rect.height).toBeCloseTo(DIAGRAM_SCENE_SPACING.zoneGutter);
});

for (const [name, xml] of Object.entries(files)) {
  it("keeps DI on opening and restores it after Arrange / " + name, async () => {
    const file = await readBpmn(xml);
    const options = { title: name, prefix: "f-", locale: "fr" };
    const plan = await planView(file, options);
    expect(plan.facts.boxes.filter(b => b.folded).map(b => b.id)).toEqual(file.closed);
    for (const b of plan.facts.boxes) {
      if (b.hung) continue;
      expect(b.rect).toMatchObject(file.positions.boxes.get(b.id)!);
    }
    expect(plan.commands[0]).toMatchObject({ label: "Ranger", layout: "workflow" });
    const arranged = await planView(file, { ...options, layout: "workflow" });
    expect(arranged.commands[0]).toMatchObject({ layout: "file" });
    expect(serializeView(arranged)).not.toBe(serializeView(plan));
    expect(serializeView(await planView(file, options))).toBe(serializeView(plan));
  });
}
it("rejects invalid DI numbers and unsupported XML declarations", async () => {
  await expect(readBpmn('<definitions><BPMNShape bpmnElement="x"><Bounds x="NaN"/></BPMNShape></definitions>')).rejects.toThrow();
  await expect(readBpmn('<!DOCTYPE definitions><definitions/>')).rejects.toThrow(/DOCTYPE.*DTD/i);
});

it("wraps unbroken names vertically and keeps narrow DI with an external caption on opening", async () => {
  const title = "InternationalIdentifier".repeat(8);
  const graph: Graph = { cards: [
    { id: "task", type: "task", title }, { id: "doc", type: "document", title },
    { id: "call", type: "call", title }, { id: "app", type: "component", title, attach: "task" },
  ], links: [] };
  const file = await readBpmn(`<definitions><task id="a" name="${title}"/>
    <BPMNShape bpmnElement="a"><Bounds x="10" y="20" width="40" height="30"/></BPMNShape></definitions>`);
  for (const plan of [await planView(graph, base), await planView(file, base), await planView(file, { ...base, layout: "file" })]) {
    const shapes = flat(plan.root);
    for (const box of plan.facts.boxes) {
      const opening = plan.commands[0]?.layout === "workflow";
      if (opening) expect(box.rect).toEqual(file.positions.boxes.get("a"));
      else {
        expect(box.rect.width * plan.maxDisplayScale).toBeLessThanOrEqual(285.2);
        expect(box.rect.height * plan.maxDisplayScale).toBeGreaterThan(124);
      }
      const caption = shapes.find(s => s.attrs[opening ? "data-outside" : "data-card"] === box.id)!;
      const lines = flat(caption).filter(s => s.tag === "text").map(s => s.content);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join("")).toBe(title);
    }
  }
  expect(file.positions.boxes.get("a")!.width).toBe(88);
});

it("seats résultat on the long vertical return inside the BPMN workflow frame", async () => {
  const fixture = viewFixtures.find(f => f.id === "workflow")!;
  const { facts } = await planView(fixture.graph, { ...base, label: fixture.label });
  const result = facts.links.find(l => l.label?.text === "résultat")!;
  const { box } = result.label!, [before, after] = result.points.slice(1, 3);
  expect(before!.x).toBe(after!.x);
  expect(box.x + box.width / 2).toBeCloseTo(before!.x);
  expect(box.y).toBeGreaterThan(after!.y + 12);
  expect(box.y + box.height).toBeLessThan(before!.y - 12);
  for (const lane of facts.boxes.filter(b => b.type === "lane")) expect(box.x + box.width).toBeLessThan(lane.rect.x + lane.rect.width - 5);
});

it("localizes file commands and the call action and keeps token overrides per instance", async () => {
  const fixture = bpmnFixtures.find(f => f.id === "open-call")!;
  const fr = await planView(fixture.graph, { ...base, locale: "fr" });
  const en = await planView(fixture.graph, base);
  expect(serializeView(fr)).toContain('aria-label="Ouvrir Encaisser"');
  expect(serializeView(en)).toContain('aria-label="Open Encaisser"');
  const file = await readBpmn(files.commande);
  expect((await planView(file, { title: "Order", prefix: "a-" })).commands[0]?.label).toEqual("Arrange");
  expect(serializeView(en)).not.toContain("#88aacc");
});

it("reads qualified XML, named entities and file colours without a browser", async () => {
  const file = await readBpmn(`<b:definitions xmlns:b="urn:bpmn" xmlns:bioc="urn:colors">
    <b:process id="p"><b:task id="a" name="A &amp; B"/></b:process>
    <BPMNShape bpmnElement="a" bioc:fill="#132331" bioc:stroke="#123456">
      <Bounds x="10" y="20" width="120" height="80"/>
    </BPMNShape>
  </b:definitions>`);
  const plan = await planView(file, { title: "Test", prefix: "a-", bpmn: { fill: "#555555" } });
  expect(plan.facts.boxes[0]?.rect).toMatchObject({ x: 22, y: 44 });
  expect(serializeView(plan)).toContain("A &amp; B");
  expect(serializeView(plan)).toContain("#132331");
  expect(serializeView(plan)).toContain("#123456");
});

it("can arrange a process with no DI without offering unavailable file positions", async () => {
  const file = await readBpmn('<definitions><process id="p"><task id="one" name="First"/></process></definitions>');
  const plan = await planView(file, { title: "Test", prefix: "one-" });
  expect(plan.facts.boxes.map(b => b.id)).toEqual(["one"]);
  expect(plan.commands).toEqual([]);
});

it.each([
  ["atlas", true], ["atlas", false], ["bpmn", false],
] as const)("falls back to Workflow for a file viewed in %s with DI=%s", async (notation, positioned) => {
  const xml = positioned ? files.commande : '<definitions><task id="one" name="First"/></definitions>';
  const scene = await readBpmn(xml);
  const requested = { ...base, notation, layout: "file" } as const;
  const workflow = { ...base, notation };
  expect(await planView(scene, requested)).toEqual(await planView(scene, workflow));
  const host = new DiagramViewHost(() => {});
  expect(host.render({ ...requested, scene }).plan).toEqual(host.render({ ...workflow, scene }).plan);
  expect(host.render({ title: base.title, prefix: base.prefix, scene, notation }).plan)
    .toEqual(host.render({ ...workflow, scene }).plan);
});

it("keeps workflow labels clear of shared edges, including links between folded rows", async () => {
  const graph = viewFixtures.find(f => f.id === "workflow")!.graph;
  const lanes = graph.cards.filter(c => c.type === "lane").map(c => c.id);
  for (const collapsed of [[], ...lanes.map(id => [id]), lanes]) {
    const plan = await planView(graph, { ...base, collapsed, label: 22 });
    for (const link of plan.facts.links) {
      if (!link.label) continue;
      const p = link.label.box;
      for (const { rect: r, container, id } of plan.facts.boxes) {
        const outside = p.x > r.x + r.width || p.x + p.width < r.x || p.y > r.y + r.height || p.y + p.height < r.y;
        const inside = p.x > r.x && p.x + p.width < r.x + r.width && p.y > r.y && p.y + p.height < r.y + r.height;
        expect(outside || (container && inside), link.id + " / " + id).toBe(true);
      }
    }
  }
});

it("refuses BPMN outside a process or collaboration, including explicit requests on imported data", async () => {
  const file = await readBpmn(files.commande);
  for (const layout of ["architecture", "dataflow", "lifecycle", "erd", "class", "tree", "sequence", "timeline"] as const) {
    const { graph } = viewFixtures.find(f => f.layout === layout)!;
    await expect(planView(graph, { ...base, layout })).rejects.toThrow(/BPMN.*process.*collaboration/);
    await expect(planView(graph, base)).rejects.toThrow(/BPMN.*process.*collaboration/);
    await expect(planView(file, { ...base, layout, locale: "fr" })).rejects.toThrow(/BPMN.*processus.*collaboration/);
  }
});

it("removes the previous BPMN drawing on an incompatible switch", async () => {
  const { DiagramViewHost } = await import("../../src/views/host.js");
  const host = new DiagramViewHost(() => {});
  const scene = await readBpmn(files.commande);
  const frame = host.render({ scene, ...base });
  expect(frame.plan).toBeDefined();
  host.commit(frame, { clientWidth: 390, clientHeight: 600, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {}, style: { setProperty() {} } }, () => {});
  const refused = host.render({ scene, ...base, layout: "tree", locale: "fr-CA" });
  expect(refused.error).toMatch(/BPMN.*processus.*collaboration/);
  expect(refused.plan).toBeUndefined();
  expect(host.render({ scene, ...base, layout: "file" }).plan).toBeDefined();
});
