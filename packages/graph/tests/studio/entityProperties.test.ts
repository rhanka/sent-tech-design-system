import { describe, expect, it } from "vitest";
import { entityProperties } from "../../src/studio/entityProperties.js";
import { inspector } from "../../src/studio/panels.js";
import { createStudioView, type StudioDataset } from "../../src/studio";

describe("entityProperties", () => {
  it("keeps attribute and top-level order and derives each label from its key", () => {
    expect(entityProperties({
      repository: "invented/lantern",
      id: "lantern",
      attributes: { release_role: "worker", enabled: false, retry_count: 0, status: "ready" },
      version: "1.2.3",
      path: "modules/lantern",
    })).toEqual([
      { label: "release role", value: "worker" },
      { label: "enabled", value: "false" },
      { label: "retry count", value: "0" },
      { label: "status", value: "ready" },
      { label: "repository", value: "invented/lantern" },
      { label: "version", value: "1.2.3" },
      { label: "path", value: "modules/lantern" },
    ]);
  });

  it("omits Studio and engine fields only at the top level, plus DS references", () => {
    const usedFields = [
      "id", "label", "title", "name", "node_type", "type", "file_type",
      "community", "community_name", "status", "confidence", "source_file", "source_location",
      "description", "rationale", "citations", "citation_count", "references", "x", "y", "fx", "fy", "fixed",
      "weight", "shape", "group", "fill", "border", "forceBoxLabel", "t", "t_end",
      "activity", "activity_score", "change_count", "churn", "git_churn", "registry_record_id",
      "ontology_node_kind", "ontology_class_id", "community_node_kind", "community_key",
      "type_node_kind", "type_name", "collapsed", "hidden_node_count", "internal_edge_count",
    ];
    const engineFields = [
      "ontology_status", "profile_id", "profile_version", "profile_hash", "confidence_handle",
      "provenance_handle", "evidence_refs", "canonical_id", "registry_id", "registry_partition",
      "registry_refs",
    ];
    const record = Object.fromEntries([...usedFields, ...engineFields].map((key) => [key, "internal"]));
    const attributes = Object.fromEntries(engineFields.map((key) => [key, "invented detail"]));
    expect(entityProperties({ ...record, attributes, role: "worker" })).toEqual([
      ...engineFields.map((key) => ({ label: key.replaceAll("_", " "), value: "invented detail" })),
      { label: "role", value: "worker" },
    ]);
    // `references` is excluded at the top level but kept inside attributes.
    expect(entityProperties({
      id: "x",
      references: [{ id: "r1", file: "f.md" }],
      attributes: { references: "invented detail" },
    })).toEqual([{ label: "references", value: "invented detail" }]);
  });

  it("skips top-level rows that repeat a rendered attribute label and value", () => {
    expect(entityProperties({
      attributes: { release_role: "worker", version: 2, region: "east" },
      "release role": "worker",
      version: "2",
      region: "west",
      path: "modules/lantern",
    })).toEqual([
      { label: "release role", value: "worker" },
      { label: "version", value: "2" },
      { label: "region", value: "east" },
      { label: "region", value: "west" },
      { label: "path", value: "modules/lantern" },
    ]);
  });

  it("omits top-level kind when it matches the resolved type", () => {
    expect(entityProperties({ type: " ", kind: " Component ", file_type: "code" })).toEqual([]);
    expect(entityProperties({ node_type: "Component", kind: " Component " })).toEqual([]);
    expect(entityProperties({ node_type: "Component", type: "worker", kind: "worker" })).toEqual([
      { label: "kind", value: "worker" },
    ]);
    expect(entityProperties({ type: "Component", kind: "worker", attributes: { kind: "detail" } })).toEqual([
      { label: "kind", value: "detail" },
      { label: "kind", value: "worker" },
    ]);
  });

  it("formats lists and one level of object entries, skipping empty values", () => {
    expect(entityProperties({
      attributes: {
        tags: ["blue", null, "", " ", false, 0],
        mixed: ["blue", { shade: "dark" }, [1], {}, []],
        settings: {
          retry_count: 0, enabled: false, nested: { hidden: "value" },
          list: [1, null, { hidden: "value" }, [2]],
          missing: null, blank: " ", empty_list: [], empty_object: {},
        },
        stages: { build: ["run-1", "run-2"], test: "unknown" },
        blank: " ", missing: null, empty_list: [], empty_object: {},
        empty_members: [null, "", []], empty_entries: { missing: null },
      },
    })).toEqual([
      { label: "tags", value: "blue, false, 0" },
      { label: "mixed", value: "blue, …, …" },
      { label: "settings", value: "retry count: 0\nenabled: false\nnested: …\nlist: 1, …, …" },
      { label: "stages", value: "build: run-1, run-2\ntest: unknown" },
    ]);
  });

  it("skips recursively empty collections and non-finite numbers at every level", () => {
    expect(entityProperties({
      attributes: {
        audit: { review: { reviewer: null, note: " " } },
        items: [[null, ""], { empty: [[], { reading: -Infinity }] }],
        readings: [NaN, Infinity, 0, { valid: [false] }],
      },
      total: Infinity,
      limits: { min: -Infinity, max: NaN, default: 0 },
    })).toEqual([
      { label: "readings", value: "0, …" },
      { label: "limits", value: "default: 0" },
    ]);
  });

  it("has no rows without a record and tolerates a non-object attributes field", () => {
    expect(entityProperties(null)).toEqual([]);
    expect(entityProperties({ attributes: ["old format"], role: "worker" })).toEqual([
      { label: "role", value: "worker" },
    ]);
  });

  it("keeps hostile markup as plain text values", () => {
    const literal = "<strong>worker</strong>";
    expect(entityProperties({ attributes: { release_role: literal } })).toEqual([
      { label: "release role", value: literal },
    ]);
  });
});

type Widget = any;

function walk(widget: Widget, out: Widget[] = []): Widget[] {
  if (!widget || typeof widget !== "object") return out;
  out.push(widget);
  for (const child of widget.children ?? []) walk(child, out);
  return out;
}

function propertiesSection(right: Widget): Widget | undefined {
  return walk(right).find((w) => w.kind === "section" && String(w.key).startsWith("properties:"));
}

function propertiesChild(right: Widget): Widget | undefined {
  return walk(right).find((w) => w.kind === "properties");
}

const lantern = {
  id: "lantern",
  label: "Lantern",
  node_type: "Component",
  description: "A component.",
  kind: "worker",
  attributes: {
    release_role: "worker",
    enabled: false,
    stages: { build: ["run-1", "run-2"], test: "unknown", nested: { secret: "hidden" } },
  },
  path: "modules/lantern",
  references: [{ id: "r1", file: "notes.md" }],
};
const other = {
  id: "other",
  label: "Other",
  node_type: "Component",
  attributes: { role: "second" },
};

function datasetWith(graph: StudioDataset["graph"], scene?: StudioDataset["scene"]): StudioDataset {
  return {
    id: "demo",
    label: "Test",
    revision: "1",
    ...(graph ? { graph } : {}),
    ...(scene ? { scene } : {}),
  } as StudioDataset;
}

describe("inspector properties section", () => {
  it("emits one open section between description and relations with the raw rows", () => {
    const view = createStudioView({
      dataset: datasetWith({ nodes: [lantern, other], links: [] }),
      locale: "fr",
      state: { focusId: "lantern", selection: { types: [], communities: [], entities: ["lantern"] } },
    });
    const right = view.snapshot.right as Widget;
    const flat = walk(right);
    const sections = flat.filter(
      (w) => w.kind === "section" && String(w.key).startsWith("properties:"),
    );
    expect(sections).toHaveLength(1);
    expect(sections[0].key).toBe("properties:lantern");
    expect(sections[0].expanded).toBe(true);
    expect(sections[0].label).toBe("Propriétés");

    const child = propertiesChild(right);
    expect(child).toMatchObject({ kind: "properties", title: "Propriétés", entityId: "lantern" });
    expect(child.rows).toEqual([
      { label: "release role", value: "worker" },
      { label: "enabled", value: "false" },
      { label: "stages", value: "build: run-1, run-2\ntest: unknown\nnested: …" },
      { label: "kind", value: "worker" },
      { label: "path", value: "modules/lantern" },
    ]);
    // Fallback text children for the Vue/Preact generic renderer.
    expect(child.children.map((c: Widget) => c.label)).toEqual([
      "release role: worker",
      "enabled: false",
      "stages: build: run-1, run-2\ntest: unknown\nnested: …",
      "kind: worker",
      "path: modules/lantern",
    ]);

    const keys = flat.filter((w) => w.kind === "section").map((w) => String(w.key).split(":")[0]);
    const descriptionIndex = flat.findIndex((w) => w.kind === "markdown");
    const propertiesIndex = flat.indexOf(sections[0]);
    const relationsIndex = flat.findIndex((w) => w.kind === "section" && w.key === "relations");
    expect(descriptionIndex).toBeGreaterThanOrEqual(0);
    expect(propertiesIndex).toBeGreaterThan(descriptionIndex);
    expect(relationsIndex).toBeGreaterThan(propertiesIndex);
    expect(keys).toContain("relations");
    view.destroy();
  });

  it("follows focus switches with a fresh per-entity section key", () => {
    const view = createStudioView({
      dataset: datasetWith({ nodes: [lantern, other], links: [] }),
      state: { focusId: "lantern", selection: { types: [], communities: [], entities: ["lantern"] } },
    });
    expect(propertiesChild(view.snapshot.right as Widget)?.rows[0]).toEqual({
      label: "release role",
      value: "worker",
    });
    view.controller.dispatch({ type: "open", value: "other" });
    const section = propertiesSection(view.snapshot.right as Widget);
    expect(section?.key).toBe("properties:other");
    expect(section?.expanded).toBe(true);
    expect(propertiesChild(view.snapshot.right as Widget)?.rows).toEqual([
      { label: "role", value: "second" },
    ]);
    view.destroy();
  });

  it("shows no properties for a scene-only record", () => {
    const sceneNode = { ...lantern, scene_field: "scene metadata" };
    const view = createStudioView({
      dataset: datasetWith(undefined, { nodes: [sceneNode], links: [] }),
      state: { focusId: "lantern", selection: { types: [], communities: [], entities: ["lantern"] } },
    });
    expect(view.snapshot.right).toBeTruthy();
    expect(propertiesSection(view.snapshot.right as Widget)).toBeUndefined();
    expect(propertiesChild(view.snapshot.right as Widget)).toBeUndefined();
    view.destroy();
  });

  it("never reads properties from a merged detail object", () => {
    const view = createStudioView({
      dataset: datasetWith({ nodes: [{ id: "lantern", label: "Lantern", type: "Component" }], links: [] }),
      state: { focusId: "lantern", selection: { types: [], communities: [], entities: ["lantern"] } },
      // A detail-like merged record must not leak into the rows.
      details: {
        lantern: {
          type: "Component",
          description: "From details",
        } as never,
      },
    });
    expect(propertiesChild(view.snapshot.right as Widget)).toBeUndefined();
    view.destroy();
  });

  it("uses the displayed node type to omit a matching kind from the raw record", () => {
    const displayed = { id: "lantern", label: "Lantern", type: "Component" };
    const raw = { id: "lantern", type: "worker", kind: " Component ", role: "worker" };
    const ui = { sections: Object.create(null), refresh() {} };
    const m: any = {
      state: { focusId: "lantern", selection: { types: [], communities: [], entities: ["lantern"] } },
      dispatch() {},
      index: new Map([["lantern", displayed]]),
      graph: { nodes: [displayed], links: [] },
      dataset: { graph: { nodes: [raw], links: [] } },
      graphView: { selectedIds: ["lantern"] },
      locale: "en",
      labels: undefined,
      canOpen: false,
    };
    const right = inspector(m, ui) as Widget;
    expect(propertiesChild(right)?.rows).toEqual([{ label: "role", value: "worker" }]);
  });
});
