import { expect, it } from "vitest";
import { lineageCoverage, prepareLineage, type DirectLink } from "../src/presentation/index.js";

const columns = [0, 1, 44].map((n, rank) => ({
  label: "Rank " + rank, groups: [{ label: "Group", cards: [{
    key: String(rank), input: { title: "A & B", rows: Array.from({ length: n }, (_, i) =>
      ({ id: String(i), name: "Field " + i })) },
  }] }],
}));
const near: DirectLink = { from: "0", to: "1", flow: true, match: "partial", remove: false, gaps: [] };
const far: DirectLink = { ...near, to: "2", flow: false, match: "exact" };

it("uses the measured lineage window, with static headers and no invented gap", () => {
  const { geometry, svg, omitted } = prepareLineage(columns, [near, far]);
  expect(omitted).toEqual([]);
  const plan = JSON.parse(geometry);
  expect(plan.cards.map((c: { height: number }) => c.height)).toEqual([36,60,324]);
  expect(plan.routes[0].paint).toMatchObject({ distance: "adjacent", dash: "2 5" });
  expect(plan.routes[1].paint).toMatchObject({ distance: "distant", pattern: "solid" });
  expect(svg).toContain("+33 more");
  expect(svg).toContain("A &amp; B");
  expect(svg).not.toMatch(/data-entity-card-fold|style=|>Gap</);
});
it("preserves dots and review across a declared span and isolates broken ends", () => {
  const result = prepareLineage(columns, [{ ...far, match: "partial", remove: true, gaps: [1] }]);
  expect(result.svg).toMatch(/error,#dc2626\)" stroke-width="3.5" stroke-dasharray="2 5"/);
  expect(result.svg).toContain(">Gap<");
  expect(result.svg).toContain("×");
  const broken = prepareLineage(columns, [{ ...near, to: "missing" }]);
  expect(broken.svg).toContain("Unresolved");
  expect(broken.svg).not.toContain(">Gap<");
});

it("measures status totals below the card and keeps absent evidence out of error ink", () => {
  const gap = { id:"g",ref:"0",fromLevel:1,toLevel:1,status:"source-gap" } as const;
  const coverage = lineageCoverage([gap,{...gap,id:"more"}]);
  const source = { key:"0", input:{title:"Source",rows:[]}, coverage };
  const result = prepareLineage([{label:"Level",groups:[{label:"First",cards:[source]}]},...columns.slice(1)],
    [{ ...near, match:"exact",coverage:lineageCoverage([{...gap,status:"partial"}]) }]);
  expect(JSON.parse(result.geometry).cards[0].height).toBe(60);
  expect(result.svg).toContain("/// ? Missing source (2)");
  expect(result.svg).toContain('stroke-dasharray="2 5"');
  expect(result.svg).not.toContain("feedback-error");
});

it("cuts a declared inter-level defect once and keeps same-level evidence on its owner", () => {
  for (const link of [near,far]) {
    const gap = {id:"g",ref:"r",fromLevel:1,toLevel:2,status:"not-covered"} as const;
    const render = (toLevel:number) => prepareLineage(columns,[{...link,coverage:lineageCoverage([{...gap,toLevel}])}]).svg;
    expect(render(2)).toMatch(/v10M[^"]+v10"[^>]*feedback-error/);
    expect(render(1)).not.toContain("v10M");
    expect(render(1)).toContain("─┤ ├─");
  }
});

it("labels every link mark visibly in the SVG, including mixed same-level and spanning omissions", () => {
  const statuses = ["source-gap","n-a","partial","not-covered","not-covered"] as const;
  const coverage = lineageCoverage(statuses.map((status,i) => ({
    id:String(i),ref:"r",status,fromLevel:1,toLevel:i === 4 ? 3 : 1,
  })));
  const {svg} = prepareLineage(columns,[{...far,coverage}]);
  const link = svg.match(/<g data-link="1">.*?<\/g>/)![0].replace(/<title>.*?<\/title>/,"");
  for (const label of ["/// ? Missing source","— Not applicable","···· Partial","─┤ ├─ Not covered"])
    expect(link).toContain(label);
  expect(link).toMatch(/v10M[^"]+v10"[^>]*feedback-error/);
  expect(link).toContain("Within level");
  expect(link).toContain("Across levels");
});

it("composes a dotted partial marker with the original match stroke", () => {
  const coverage = lineageCoverage([{id:"g",ref:"r",fromLevel:1,toLevel:3,status:"partial"}]);
  for (const match of ["interpreted","exact","candidate"] as const) {
    const {geometry,svg} = prepareLineage(columns,[{...far,match,coverage}]);
    const dash = match === "interpreted" ? "8 6" : match === "candidate" ? "2 5" : undefined;
    expect(JSON.parse(geometry).routes[0].paint.dash).toBe(dash);
    const route = svg.match(/<g data-link="1">.*?<path [^>]+>/)![0];
    if (dash) expect(route).toContain('stroke-dasharray="'+dash+'"');
    else expect(route).not.toContain("stroke-dasharray");
    expect(svg).toContain("···· Partial");
    expect(svg).toContain('stroke-dasharray="2 5"');
  }
});
