import { expect, it } from "vitest";
import { relationRef, text } from "../../src/index.js";
import {
  acceptance,
  digest,
  registerExtension,
  refused,
  type SemanticOp,
  type Binding,
} from "../../src/edit/index.js";
import { a, b, fixture, preview, receipt } from "./support.js";

// Development binding only. No Studio declaration or domain rule is shipped here.
const pins = { id: "test@1", schemaDigest: digest("schema"), buildDigest: digest("build") };
function binding() {
  const pack: Binding<SemanticOp> = {
    ...pins,
    tags: [],
    validate: () => [],
    decode(value) {
      const op = value as SemanticOp;
      if (
        (op.op === "addEntity" && op.type === "example") ||
        (op.op === "connect" && op.type === "example-link") ||
        ("field" in op && op.field === "description")
      )
        return op;
      return refused("unknown-field");
    },
    lower(op, context) {
      const dependencies = [a, b];
      if (op.op === "addEntity")
        return { semantic: [{ ...op, type: "node" }], companions: { kind: op.type }, dependencies };
      if (op.op === "connect")
        return { semantic: [{ ...op, type: "link" }], companions: { relation: op.type }, dependencies };
      if (op.op === "test")
        return digest(op.equals) === digest(context.staged.companions.description)
          ? { semantic: [], companions: {}, dependencies }
          : refused("test-failed");
      return { semantic: [], companions: { description: op.value }, dependencies };
    },
  };
  return registerExtension(pins, pack);
}
it("lowers domain types and fields before native validation and tests staged predecessors", async () => {
  const f = fixture({ extension: binding() });
  const input = {
    ...f.batch(),
    ops: [
      { op: "addEntity", type: "example", entity: a, attributes: { name: text("a") } },
      { op: "addEntity", type: "container", entity: b, attributes: { name: text("b") } },
      { op: "connect", type: "example-link", source: a, target: b, relation: relationRef("link") },
      { op: "setAttribute", target: a, field: "description", value: text("domain") },
      { op: "test", target: a, field: "description", equals: text("domain") },
      { op: "setAttribute", target: b, field: "description", value: text("native") },
    ],
  };
  expect(await f.port.propose(input)).toMatchObject({ kind: "refused" });
  const p = preview(await f.port.propose({ ...input, extensions: [pins.id] }));
  receipt(await f.port.accept(acceptance(p)));
  const project = f.journal().project;
  expect(project.companions).toEqual({ kind: "example", relation: "example-link", description: text("domain") });
  expect(project.model.document.entities[a]!.attributes).toEqual({ name: text("a") });
  expect(project.model.document.entities[b]!.attributes.description).toEqual(text("native"));
  expect(project.model.document.revision).toBe(1);
  expect(project.model.views).toEqual({});
  expect(project.model.document.relations[relationRef("link")]?.type).toBe("link");
});
it("rejects registration collisions, wrong builds, bad native values and unknown domain types", async () => {
  const pack = binding();
  expect(() => registerExtension(pins, { ...pack, tags: ["connect"] })).toThrow();
  expect(() => registerExtension(pins, { ...pack, buildDigest: digest(1) })).toThrow();
  const f = fixture({ extension: pack });
  for (const op of [
    { op: "addEntity", type: "other", entity: a, attributes: { name: text("a") } },
    { op: "addEntity", type: "node", entity: a, attributes: { name: { kind: "text", value: 42 } } },
    { op: "connect", type: "contains", source: b, target: a, relation: relationRef("missing") },
  ]) {
    expect(
      await f.port.propose({ ...f.batch(), ops: [op], ...(op.type === "other" ? { extensions: [pins.id] } : {}) }),
    ).toMatchObject({ kind: "refused" });
  }
  expect(f.journal().log).toEqual([]);
});
