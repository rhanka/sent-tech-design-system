import { expect, it } from "vitest";
import { BPMN3_PROFILE_ID, entityRef, occurrenceRef, relationRef } from "@sentropic/diagram-core";
import { writeBpmn } from "../../src/editor/index.js";
import { createBpmnProject, readBpmn, ViewLimitError } from "../../src/views/index.js";

const bytes = 8 * 1024 * 1024;
const padding = (size: number) => "<!--" + "é".repeat(Math.floor(size / 2)) + "x".repeat(size % 2) + "-->";
const padTo = (base: string, size: number) => base + padding(size - base.length - 7);
const tasks = '<task id="first" name="Draft"/>';

it("checks the UTF-8 byte and element limits together", async () => {
  const base = '<definitions><process id="p">' + tasks + "<task/>".repeat(11_997) + "</process></definitions>";
  const full = padTo(base, bytes);
  const overElements = padTo(base.replace("</process>", "<task/></process>"), bytes);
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

  const first = project.document.entities[entityRef("first")]!;
  const renamed = { ...project, document: { ...project.document,
    entities: { ...project.document.entities, [first.id]: { ...first, attributes: { name: { kind: "text" as const, value: "Ready" } } } },
  } };
  const renameStart = performance.now();
  const rename = await writeBpmn(renamed);
  const renameMs = performance.now() - renameStart, renameMaxRssKiB = process.resourceUsage().maxRSS;
  expect(rename.xml).toBe(full.replace('name="Draft"', 'name="Ready"'));

  // A task, shape and bounds consume three XML elements. Measure a successful
  // addition with exactly those three slots free and the same padded payload.
  const diagram = '<BPMNDiagram><BPMNPlane bpmnElement="p"/></BPMNDiagram>';
  const withRoom = padTo(base.replace("<task/>".repeat(5) + "</process>", "</process>").replace("</definitions>", diagram + "</definitions>"),
    bytes - 1024);
  const roomFile = await readBpmn(withRoom);
  expect(roomFile.elements).toHaveLength(11_997);
  const room = await createBpmnProject(roomFile);
  function addTask(original: typeof room) {
    const view = Object.values(original.views)[0]!, id = entityRef("extra"), content = relationRef("extra-content");
    const place = occurrenceRef("extra-shape");
    return { ...original, document: { ...original.document, entities: { ...original.document.entities,
      [id]: { id, profile: BPMN3_PROFILE_ID, type: "Task", attributes: {} },
    }, relations: { ...original.document.relations,
      [content]: { id: content, profile: BPMN3_PROFILE_ID, type: "Content", attributes: {},
        endpoints: [{ role: "parent", target: entityRef("p") }, { role: "child", target: id }] },
    } }, views: { ...original.views, [view.viewId]: { ...view, entityOccurrences: { ...view.entityOccurrences,
      [place]: { id: place, entity: id, geometry: { x: 10, y: 10, width: 80, height: 50 } },
    } } } };
  }
  const limitStart = performance.now();
  await expect(writeBpmn(addTask(project), { missingPositions: "on-change" }))
    .rejects.toMatchObject({ cause: { name: ViewLimitError.name, limit: "elements" } });
  const limitMs = performance.now() - limitStart;
  const addition = addTask(room);
  const addStart = performance.now();
  const added = await writeBpmn(addition);
  const addMs = performance.now() - addStart, addMaxRssKiB = process.resourceUsage().maxRSS;
  const reopened = await readBpmn(added.xml);
  expect(reopened.elements).toHaveLength(12_000);
  expect(reopened.graph.cards.some(card => card.id === "extra")).toBe(true);
  expect(reopened.diagrams[0]!.occurrences[0]!.semantic).toBe("extra");
  if (process.env.BPMN_MEASURE === "1")
    console.info(JSON.stringify({ renameMs, renameMaxRssKiB, limitMs, addMs, addMaxRssKiB, addedBytes: Buffer.byteLength(added.xml) }));
}, 30_000);
