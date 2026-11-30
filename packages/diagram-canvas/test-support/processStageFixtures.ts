import {
  createDocument,
  createProcessFlowExtension,
  documentRef,
  entityRef,
  enumeration,
  quantity,
  relationRef,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { PROCESS_PROFILE_ID } from "@sentropic/diagram-core";

function lane(id: string, name: string, order: number) {
  return {
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "lane",
    attributes: {
      name: text(name),
      order: quantity(order, "index"),
    },
  } as const;
}

function step(
  id: string,
  name: string,
  subtitle: string | undefined,
  kind: "task" | "start" | "end" | "decision" | "subprocess",
  category?: string,
) {
  return {
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "step",
    attributes: {
      name: text(name),
      ...(subtitle === undefined ? {} : { subtitle: text(subtitle) }),
      kind: enumeration(kind),
      ...(category === undefined ? {} : { category: text(category) }),
    },
  } as const;
}

function inLane(laneId: string, stepId: string, seq: number) {
  void seq;
  return {
    id: relationRef(`inlane-${laneId}-${stepId}`),
    profile: PROCESS_PROFILE_ID,
    type: "inLane",
    endpoints: [
      { role: "lane", target: entityRef(laneId) },
      { role: "step", target: entityRef(stepId) },
    ],
    attributes: {},
  } as const;
}

function transition(
  id: string,
  from: string,
  to: string,
  label?: string,
  opts: { kind?: "normal" | "retry" | "exception"; emphasis?: "default" | "emphasis" } = {},
) {
  return {
    id: relationRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "transition",
    endpoints: [
      { role: "source", target: entityRef(from) },
      { role: "target", target: entityRef(to) },
    ],
    attributes: {
      ...(label === undefined ? {} : { label: text(label) }),
      kind: enumeration(opts.kind ?? "normal"),
      emphasis: enumeration(opts.emphasis ?? "default"),
    },
  } as const;
}

const STAGES = ["Etape 1", "Etape 2", "Etape 3", "Etape 4", "Etape 5"] as const;

/** Six steps across five stages: minimal stage flow with one branch. */
export function processStageFixture6(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("process-stage-6"), profileRefs: [PROCESS_PROFILE_ID] });
  const entities: SemanticDocument["entities"] = {
    "entity:s1-stage1": lane("s1-stage1", STAGES[0]!, 0),
    "entity:s1-stage2": lane("s1-stage2", STAGES[1]!, 1),
    "entity:s1-stage3": lane("s1-stage3", STAGES[2]!, 2),
    "entity:s1-stage4": lane("s1-stage4", STAGES[3]!, 3),
    "entity:s1-stage5": lane("s1-stage5", STAGES[4]!, 4),
    "entity:collect": step("collect", "Collecter", "Sources citees", "start", "collect"),
    "entity:filter": step("filter", "Filtrer", "Graine fixe", "task", "collect"),
    "entity:read": step("read", "Lire", "Siege uniquement", "task", "read"),
    "entity:decide": step("decide", "Valider ?", "Alignement", "decision", "decide"),
    "entity:share": step("share", "Partager", "Par strate", "task", "share"),
    "entity:measure": step("measure", "Mesurer", "Bootstrap simple", "end", "measure"),
  };
  const inlanes = [
    inLane("s1-stage1", "collect", 0),
    inLane("s1-stage1", "filter", 1),
    inLane("s1-stage2", "read", 2),
    inLane("s1-stage3", "decide", 3),
    inLane("s1-stage4", "share", 4),
    inLane("s1-stage5", "measure", 5),
  ];
  const transitions = [
    transition("collect-filter", "collect", "filter", "fournit"),
    transition("filter-read", "filter", "read", "tire", { emphasis: "emphasis" }),
    transition("read-decide", "read", "decide", "transmet"),
    transition("decide-share", "decide", "share", "partage", { emphasis: "emphasis" }),
    transition("share-measure", "share", "measure", "soumet", { emphasis: "emphasis" }),
  ];
  const relations: SemanticDocument["relations"] = {};
  for (const r of [...inlanes, ...transitions]) relations[r.id as string] = r as unknown as SemanticDocument["relations"][string];
  return {
    ...base,
    entities,
    relations,
    extensions: [createProcessFlowExtension({ direction: "LR", numbered: true })],
  };
}

/** Fourteen steps across five stages: mirrors the real stage shape without real data. */
export function processStageFixture14(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("process-stage-14"), profileRefs: [PROCESS_PROFILE_ID] });
  const entities: SemanticDocument["entities"] = {
    "entity:s2-stage1": lane("s2-stage1", STAGES[0]!, 0),
    "entity:s2-stage2": lane("s2-stage2", STAGES[1]!, 1),
    "entity:s2-stage3": lane("s2-stage3", STAGES[2]!, 2),
    "entity:s2-stage4": lane("s2-stage4", STAGES[3]!, 3),
    "entity:s2-stage5": lane("s2-stage5", STAGES[4]!, 4),
    "entity:gather": step("gather", "Rassembler", "Listes de depart", "start", "collect"),
    "entity:pilot": step("pilot", "Pilote", "Hors cadre", "start", "collect"),
    "entity:frame": step("frame", "Cadrer", "Graines fixees", "task", "collect"),
    "entity:pack": step("pack", "Paquets", "Pages figees", "task", "collect"),
    "entity:reader-a": step("reader-a", "Lecteur A", "Premier passage", "task", "read"),
    "entity:reader-b": step("reader-b", "Lecteur B", "Second passage", "task", "read"),
    "entity:reader-c": step("reader-c", "Lecteur C", "Controle", "task", "read"),
    "entity:vote": step("vote", "Voter", "Champs unifies", "task", "decide"),
    "entity:rules": step("rules", "Regles", "Formats postaux", "task", "decide"),
    "entity:gold": step("gold", "Reference", "Echantillon fige", "task", "decide"),
    "entity:open": step("open", "Ouverte", "Lue pour mesurer", "task", "share"),
    "entity:sealed": step("sealed", "Scellee", "Chiffree", "task", "share"),
    "entity:bench": step("bench", "Banc", "Modeles legers", "task", "measure"),
    "entity:score": step("score", "Scores", "Rappels et precision", "end", "measure"),
  };
  const inlanes14 = [
    inLane("s2-stage1", "gather", 10),
    inLane("s2-stage1", "pilot", 11),
    inLane("s2-stage1", "frame", 12),
    inLane("s2-stage1", "pack", 13),
    inLane("s2-stage2", "reader-a", 14),
    inLane("s2-stage2", "reader-b", 15),
    inLane("s2-stage2", "reader-c", 16),
    inLane("s2-stage3", "vote", 17),
    inLane("s2-stage3", "rules", 18),
    inLane("s2-stage3", "gold", 19),
    inLane("s2-stage4", "open", 20),
    inLane("s2-stage4", "sealed", 21),
    inLane("s2-stage5", "bench", 22),
    inLane("s2-stage5", "score", 23),
  ];
  const transitions14 = [
    transition("gather-frame", "gather", "frame", "fournit", { emphasis: "emphasis" }),
    transition("pilot-frame", "pilot", "frame", "hors cadre", { kind: "retry" }),
    transition("frame-pack", "frame", "pack", "tire", { emphasis: "emphasis" }),
    transition("pack-a", "pack", "reader-a", "memes octets"),
    transition("pack-b", "pack", "reader-b", "memes octets", { emphasis: "emphasis" }),
    transition("pack-c", "pack", "reader-c", "memes octets"),
    transition("a-vote", "reader-a", "vote", "vote"),
    transition("b-vote", "reader-b", "vote", "vote", { emphasis: "emphasis" }),
    transition("c-vote", "reader-c", "vote", "vote"),
    transition("vote-rules", "vote", "rules", "transmet", { emphasis: "emphasis" }),
    transition("rules-gold", "rules", "gold", "fige", { emphasis: "emphasis" }),
    transition("gold-open", "gold", "open", "partage", { emphasis: "emphasis" }),
    transition("gold-sealed", "gold", "sealed", "partage"),
    transition("open-bench", "open", "bench", "fournit", { emphasis: "emphasis" }),
    transition("bench-score", "bench", "score", "soumet", { emphasis: "emphasis" }),
    transition("open-score", "open", "score", "reference"),
    transition("sealed-score", "sealed", "score", "a venir", { kind: "retry" }),
  ];
  const relations: SemanticDocument["relations"] = {};
  for (const r of [...inlanes14, ...transitions14]) relations[r.id as string] = r as unknown as SemanticDocument["relations"][string];
  return {
    ...base,
    entities,
    relations,
    extensions: [createProcessFlowExtension({ direction: "LR", numbered: true })],
  };
}
