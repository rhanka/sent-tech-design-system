import type { BpmnTokens, Graph, Card, Link } from "../index.js";

const node = (id: string, type: string, title: string, parent?: string, pins?: Card["pins"]): Card =>
  ({ id, type, title, parent, pins });
const flow = (from: string, to: string, type = "flow", label?: string): Link =>
  ({ id: [from, to, type].join("-"), from, to, type, label });

export interface BpmnFixture {
  readonly id: string;
  readonly graph: Graph;
  readonly bpmn?: BpmnTokens;
  readonly collapsed?: readonly string[];
}
const task = node("a", "task", "Contrôler");
const next = node("b", "task", "Archiver");
const steps = [task, next];
const transfer = [flow("a", "b")];
const sub = [node("sub", "subprocess", "Dossier"), { ...task, parent: "sub" }];
const lanes = [node("l1", "lane", "Vente"), node("l2", "lane", "Stock"), { ...task, parent: "l1" }, { ...next, parent: "l2" }];
const colored = { ...task, pins: { colour: { fill: "#132331", stroke: "#112233" } } };
const data = [task, node("b", "data", "Bon")];
const dataLink = [flow("a", "b", "data")];
const identifier = "IdentifiantUniqueDeRapprochementDesTransactions";
const fixture = (id: string, cards: Card[], links: Link[] = [], bpmn?: BpmnTokens): BpmnFixture =>
  ({ id, graph: { cards, links }, ...(bpmn && { bpmn }) });

/** Feature-by-feature replay of the read-only Legend profile, followed by its extended families. */
export const bpmnFixtures: readonly BpmnFixture[] = [
  fixture("task-gradient", [task]),
  fixture("call-activity", [node("call", "call", "Encaisser")]),
  fixture("event-rings", ["start", "catch", "end"].map(k => node(k, "event-" + k, ""))),
  fixture("gateway-marks", ["parallel", "choice"].map(k => node(k, k, ""))),
  fixture("data-page", data),
  fixture("input-output", ["data-input","data-output"].map(k => node(k, k, ""))),
  fixture("document", [task, node("b", "document", "Référence")], [flow("a", "b", "reference")]),
  fixture("lane-column", lanes),
  fixture("pool-strip", [node("p", "pool", "Atelier"), { ...task, parent: "p" }]),
  fixture("notched-flow", steps, transfer),
  fixture("red-data-link", data, dataLink),
  fixture("file-colours", [colored], [], { taskFill: "#ffff55" }),
  fixture("contrast", [colored]),
  fixture("outside-ink", [node("a", "event-end", "Dossier livré", undefined, { colour: { label: "#223344" } })]),
  fixture("instance-prefix", steps),
  fixture("no-logo", [task]),
  { ...fixture("fold-marker", sub), collapsed: ["sub"] },
  fixture("attached-app", [task, { ...node("app", "component", "Suivi logistique régional"), attach: "a" }]),
  fixture("unbroken-name", [
    { ...task, title: identifier }, { ...node("app", "component", identifier), attach: "a" },
    node("doc", "document", identifier), node("call", "call", identifier),
  ]),
  fixture("flow-name", steps, [flow("a", "b", "flow", "accepté")]),
  fixture("automatic-lanes", lanes, transfer),
  fixture("fontSize", [task], [], { fontSize: 15 }),
  fixture("strokeWidth", steps, transfer, { strokeWidth: 2 }),
  fixture("fill", [task], [], { fill: "#88aacc" }),
  fixture("laneFill", lanes, [], { laneFill: "#88aacc" }),
  fixture("dataLinkArrow", data, dataLink, { dataLinkArrow: true }),
  fixture("open-call", [node("a", "call", "Encaisser", undefined, { calledElement: "payment" })]),
  fixture("typed-tasks", ["user","service","manual","script","send","receive","rule"].map(k => node(k, k + "-task", ""))),
  fixture("triggered-events", ["timer","error","message","signal","terminate","condition","link","escalation","compensation"].map(trigger =>
    node(trigger, "event-catch", "", undefined, { trigger }))),
  fixture("boundary", [task, node("boundary", "event-boundary", "Délai", undefined, { trigger: "timer", boundary: "a" })]),
  fixture("gateways", ["inclusive","event-gateway","complex"].map(k => node(k,k,""))),
  ...["subprocess", "transaction", "event-subprocess", "group"].map(type =>
    fixture(type, [node("parent", type, "Équipe"), { ...task, parent: "parent" }])),
  fixture("store", [node("s", "store", "Historique")]),
  fixture("annotation", [node("a", "annotation", "Révision annuelle")]),
  ...["message", "conditional", "default"].map(type => fixture(type, steps, [flow("a","b",type)])),
];
