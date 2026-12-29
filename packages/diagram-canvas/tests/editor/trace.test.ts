import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { playTrace, trace } from "./trace.js";
import { atlasDrawing } from "./action-fixture.js";
import { crosses } from "../../src/views/links.js";

it.each(["en", "fr"])("plays the saved input in order through one journal and the reader (%s)", async locale => {
  const fixture = JSON.parse(readFileSync(new URL("./trace-input.json", import.meta.url), "utf8"));
  expect(fixture.project).toEqual(atlasDrawing().project);
  const frames: Array<ReturnType<typeof playTrace> extends AsyncGenerator<infer T> ? T : never> = [];
  for await (const frame of playTrace(fixture, locale)) frames.push(frame);
  expect(frames.map(f => f.step)).toEqual(trace.map(t => t.step));
  expect(frames.map(f => f.sequence)).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8]);
  expect(frames.map(f => f.writes)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
  const find = (step: string) => frames.find(f => f.step === step)!;
  expect(find("open").plan).toEqual(find("edit").plan);
  expect(find("open").camera).toEqual(find("edit").camera);
  expect(find("open").viewDigest).toBe(find("edit").viewDigest);
  expect(find("edit").focus).toBe("occurrence:second-card");
  expect(find("fold").focus).toBe("occurrence:occ-zone-a");
  expect(find("rename").names).toContain("Digital archive");
  for (const { plan } of frames) {
    const publisher = plan.facts.boxes.find(b => b.id === "occurrence:occ-card-d")!;
    for (const link of plan.facts.links) expect(crosses(link.points, publisher.rect, 2)).toBe(false);
  }
  expect(find("fold").visible).not.toContain("occurrence:occ-card-c");
  expect(find("undo").project).toEqual(find("fold").project);
  expect(find("redo").project).toEqual(find("move-group").project);
  expect(find("redo").documentDigest).toBe(find("change-type").documentDigest);
  expect(find("reopen").head).toEqual(find("save").head);
  expect(find("reopen").camera).toEqual(find("save").camera);
  expect(find("reopen").focus).toEqual(find("save").focus);
  expect(find("reopen").plan).toEqual(find("redo").plan);
  expect(find("reopen").dirty).toBe(false);
});
