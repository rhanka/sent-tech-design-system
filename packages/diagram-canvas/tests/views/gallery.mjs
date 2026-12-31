import { planView, readBpmn, serializeView, viewNotations } from "../../src/views/index.ts";
import { files, bpmnFixtures, viewFixtures, stressGraph } from "../../src/views/fixtures/index.ts";

const stage = document.querySelector("main");
const example = document.querySelector("#example"), notation = document.querySelector("#notation");
for (const { id, title } of viewFixtures) example.add(new Option(title, id));
const imported = Object.keys(files);
for (const id of imported) example.add(new Option(id + ".bpmn", id));
const features = document.createElement("optgroup");
features.label = "Cas de notation BPMN";
const names = {
  "task-gradient": "Dégradé des tâches", "call-activity": "Activité d’appel",
  "event-rings": "Anneaux des événements", "gateway-marks": "Symboles des passerelles",
  "data-page": "Objet de données", "input-output": "Entrée et sortie de données",
  document: "Document de référence", "lane-column": "En-tête de couloir", "pool-strip": "Bandeau du participant",
  "notched-flow": "Flèche de séquence", "red-data-link": "Association de données",
  "file-colours": "Couleurs du fichier", contrast: "Contraste automatique",
  "outside-ink": "Couleur des noms extérieurs", "instance-prefix": "Dégradés indépendants",
  "no-logo": "Dessin sans logo", "fold-marker": "Sous-processus replié",
  "attached-app": "Application rattachée", "flow-name": "Libellé de flux",
  "unbroken-name": "Identifiant sans espaces",
  "automatic-lanes": "Disposition des couloirs", fontSize: "Taille du texte",
  strokeWidth: "Épaisseur des traits", fill: "Couleur des tâches", laneFill: "Couleur des couloirs",
  dataLinkArrow: "Flèche de données", "open-call": "Ouverture du processus appelé",
  "typed-tasks": "Types de tâches", "triggered-events": "Déclencheurs d’événements",
  boundary: "Événement de bordure", gateways: "Passerelles avancées",
  subprocess: "Sous-processus ouvert", transaction: "Transaction",
  "event-subprocess": "Sous-processus événementiel", group: "Groupe",
  store: "Magasin de données", annotation: "Annotation", message: "Flux de message",
  conditional: "Flux conditionnel", default: "Flux par défaut",
};
for (const { id } of bpmnFixtures) features.append(new Option(names[id], "feature-" + id));
example.append(features);
const arrange = document.querySelector("#arrange");
const namesByMode = { simple: "Simple", atlas: "Atlas", archimate: "ArchiMate", bpmn: "BPMN" };
const modes = id => viewNotations(imported.includes(id) ? "file" : viewFixtures.find(f => f.id === id)?.layout ?? "workflow");

function element({ tag, attrs, content, children }) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined) el.setAttribute(key, value);
  if (content !== undefined) el.textContent = content;
  if (children) el.append(...children.map(element));
  return el;
}

let current, placement, closed = [], serial = 0;
function updateZoom() {
  const scale = stage.querySelector("svg")?.getScreenCTM()?.a;
  if (scale > 0) stage.style.setProperty("--st-diagram-zoom", String(scale));
}
const resize = new ResizeObserver(updateZoom);
async function show(id = example.value, mode = notation.value, folds, stress, requested, locale = "fr") {
  const n = ++serial;
  example.value = id;
  const available = modes(id);
  notation.replaceChildren(...available.map(name => new Option(namesByMode[name], name)));
  if (!available.includes(mode)) mode = available[0];
  notation.value = mode;
  const file = imported.includes(id) ? await readBpmn(files[id]) : undefined;
  const feature = bpmnFixtures.find(f => "feature-" + f.id === id);
  const fixture = viewFixtures.find(f => f.id === id);
  const title = fixture?.title ?? names[feature?.id] ?? id, label = fixture?.label ?? 22;
  const graph = file ?? feature?.graph ?? fixture?.graph;
  const layout = requested ?? fixture?.layout ?? (feature ? "workflow" : undefined);
  folds ??= feature?.collapsed ?? file?.closed ?? [];
  const plan = await planView(stress === undefined ? graph : stressGraph(stress), {
    title, notation: mode, layout, bpmn: feature?.bpmn, label: stress === undefined ? label : 22, prefix: "demo-", locale, collapsed: folds,
  });
  if (n !== serial) return;
  placement = requested;
  arrange.hidden = !plan.commands.length;
  arrange.textContent = plan.commands[0]?.label ?? "";
  document.querySelector("output").textContent = "";
  closed = [...folds];
  current = plan;
  const svg = element(plan.root);
  resize.disconnect();
  stage.replaceChildren(svg);
  resize.observe(svg);
  updateZoom();
  document.querySelector("#fold").hidden = !plan.containers.length;
  document.querySelector("#fold").textContent = folds.length ? "Tout déplier" : "Tout replier";
  return { closed, facts: plan.facts, containers: plan.containers, diagnostics: plan.diagnostics, markup: serializeView(plan) };
}
example.onchange = () => show(example.value,
  imported.includes(example.value) || example.value.startsWith("feature-") ? "bpmn" : notation.value);
notation.onchange = () => show();
arrange.onclick = () => show(example.value, notation.value, closed, undefined, current.commands[0].layout);
document.querySelector("#theme").onclick = () => {
  const page = document.documentElement;
  page.dataset.colorMode = page.dataset.colorMode === "dark" ? "light" : "dark";
};
document.querySelector("#fold").onclick = () => show(example.value, notation.value, closed.length ? [] : current.containers, undefined, placement);
document.querySelector("#large").onclick = () => stage.classList.toggle("large");
async function activate(event) {
  const call = event.target.closest("[data-call]");
  if (call) {
    event.preventDefault();
    document.querySelector("output").textContent = call.getAttribute("aria-label") + " (" + call.dataset.call + ")";
    return;
  }
  const id = event.target.closest("[data-toggle]")?.closest("[data-card]")?.dataset.card;
  if (!id) return;
  event.preventDefault();
  const applied = await show(example.value, notation.value, closed.includes(id) ? closed.filter(k => k !== id) : [...closed, id], undefined, placement);
  if (applied && event.type === "keydown") stage.querySelector(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus();
}
stage.onclick = activate;
stage.onkeydown = e => { if (e.key === "Enter" || e.key === " ") activate(e); };
globalThis.gallery = { show, ready: show(), names: [...viewFixtures.map(f => f.id), ...imported, ...imported.map(id => id + '-arranged')], modes };
