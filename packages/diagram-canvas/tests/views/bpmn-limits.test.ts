import { expect, it } from "vitest";
import { createBpmnProject, readBpmn, ViewLimitError } from "../../src/views/index.js";

it("checks the UTF-8 byte and element limits together", async () => {
  const bytes = 8 * 1024 * 1024;
  const base = "<definitions><process>" + "<task/>".repeat(11_998) + "</process></definitions>";
  const padding = (size: number) => "<!--" + "é".repeat(Math.floor(size / 2)) + "x".repeat(size % 2) + "-->";
  const full = base + padding(bytes - base.length - 7);
  const overElements = base.replace("<process>", "<process><task/>") + padding(bytes - base.length - 14);
  expect(Buffer.byteLength(full)).toBe(bytes);
  expect(Buffer.byteLength(overElements)).toBe(bytes);

  const start = performance.now();
  const file = await readBpmn(full);
  const readMs = performance.now() - start, readMaxRssKiB = process.resourceUsage().maxRSS;
  expect(file.elements).toHaveLength(12_000);

  const projectStart = performance.now();
  const project = await createBpmnProject(file);
  const projectMs = performance.now() - projectStart, projectMaxRssKiB = process.resourceUsage().maxRSS;
  expect(Object.keys(project.document.entities)).toHaveLength(12_000);
  if (process.env.BPMN_MEASURE === "1") {
    console.info(JSON.stringify({ bytes, readMs, readMaxRssKiB, projectMs, projectMaxRssKiB }));
  }

  await expect(readBpmn(full + " ")).rejects.toMatchObject({ name: ViewLimitError.name, limit: "bytes" });
  await expect(readBpmn(overElements)).rejects.toMatchObject({ name: ViewLimitError.name, limit: "elements" });
});
