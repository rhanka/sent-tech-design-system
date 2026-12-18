import {
  allProfilesRegistry,
  createDocument,
  createState,
  documentRef,
  viewRef,
  entityRef,
  text,
  shippedExecutorBindings,
} from "../../src/index.js";
import {
  bindProject,
  clone,
  digest,
  newJournal,
  projectHead,
  type PlanOptions,
  type Batch,
  type Transaction,
  type Preview,
  type Review,
  type Receipt,
  type Operation,
} from "../../src/edit/index.js";

export const scope = {
  documentId: documentRef("studio-" + digest(["books", "loans"])),
  viewId: viewRef("scene-" + digest([documentRef("studio-" + digest(["books", "loans"])), "instance", 1])),
};
export const a = entityRef("a"),
  b = entityRef("b");
export function fixture(options: Partial<PlanOptions> = {}) {
  const extension = options.extension;
  const pins = {
    profile: "generic@2",
    validator: "1",
    policy: "1",
    ...(extension
      ? { extension: extension.id, build: extension.buildDigest, declaration: extension.schemaDigest }
      : {}),
  };
  const partition = { workspace: "workspace", project: "test" };
  const initial = projectHead(
    {
      ...scope,
      model: createState(createDocument({ documentId: scope.documentId, profileRefs: ["generic@2"] })),
      retained: {},
      constraints: {},
      placement: {},
      companions: {},
      scene: { seed: { x: 3, fx: 5 }, projection: [] },
    },
    {
      ...partition,
      pins,
      recipeDigest: digest("v1"),
      sourceRevision: "0001",
      sourceDigest: digest("seed"),
      generation: 0,
    },
  );
  let journal = newJournal(initial);
  let id = 0,
    now = 1,
    fail = false;
  const transaction: Transaction = async (work) => {
    const draft = clone(journal);
    const result = work(draft);
    if (fail) throw Error("quota");
    journal = draft;
    return result;
  };
  const host = {
    ...scope,
    ...partition,
    principal: "alice",
    allocate: () => "opaque-" + ++id,
    now: () => now,
    options: {
      validation: { registry: allProfilesRegistry, bindings: shippedExecutorBindings },
      validate: () => [],
      capabilities: { check: () => ({ allowed: true as const }) },
      projectScene: ({ staged }) => Object.keys(staged.model.document.entities).sort(),
      ...options,
    } satisfies PlanOptions,
  };
  const open = () => bindProject<Operation>(host, transaction);
  function batch(opId = "create", entity = a): Batch {
    return {
      ...scope,
      schema: "ds:diagram-edit/1",
      profile: "generic@2",
      base: journal.project.base,
      opId,
      ops: [{ op: "addEntity", entity, type: "node", attributes: { name: text(entity) } }],
    };
  }
  return {
    ...open(),
    host,
    open,
    initial,
    journal: () => journal,
    batch,
    expire: () => (now += 300000),
    interrupt: (value: boolean) => (fail = value),
  };
}
export function preview(r: Review | Receipt): Preview {
  if ("kind" in r && "proposalId" in r) return r;
  throw Error(JSON.stringify(r));
}
export function receipt(r: Review | Receipt): Receipt {
  if ("outcome" in r) return r;
  throw Error(JSON.stringify(r));
}
export const show = async (p: Preview) => p;
