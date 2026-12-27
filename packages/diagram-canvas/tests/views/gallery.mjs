import { planView, serializeView } from "../../src/views/index.ts";
import { viewFixtures, fixtureNotations, stressGraph } from "../../src/views/fixtures/index.ts";

const stage = document.querySelector("main");
const example = document.querySelector("#example"), notation = document.querySelector("#notation");
for (const { id, title } of viewFixtures) example.add(new Option(title, id));
for (const name of fixtureNotations) notation.add(new Option(({ simple: "Simple", atlas: "Atlas", archimate: "ArchiMate", bpmn: "BPMN" })[name], name));

function element({ tag, attrs, content, children }) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined) el.setAttribute(key, value);
  if (content !== undefined) el.textContent = content;
  if (children) el.append(...children.map(element));
  return el;
}

let current, closed = [], serial = 0;
async function show(id = example.value, mode = notation.value, folds = [], stress) {
  const n = ++serial;
  example.value = id;
  notation.value = mode;
  const { title, layout, label, graph } = viewFixtures.find(f => f.id === id);
  const plan = await planView(stress === undefined ? graph : stressGraph(stress), {
    title, notation: mode, layout, label: stress === undefined ? label : 22, prefix: "demo-", locale: "fr", collapsed: folds,
  });
  if (n !== serial) return;
  closed = folds;
  current = plan;
  const svg = element(plan.root);
  stage.replaceChildren(svg);
  document.querySelector("#fold").hidden = !plan.containers.length;
  document.querySelector("#fold").textContent = folds.length ? "Tout déplier" : "Tout replier";
  return { facts: plan.facts, containers: plan.containers, markup: serializeView(plan) };
}
example.onchange = notation.onchange = () => show();
document.querySelector("#theme").onclick = () => {
  const page = document.documentElement;
  page.dataset.colorMode = page.dataset.colorMode === "dark" ? "light" : "dark";
};
document.querySelector("#fold").onclick = () => show(example.value, notation.value, closed.length ? [] : current.containers);
document.querySelector("#large").onclick = () => stage.classList.toggle("large");
async function activate(event) {
  const id = event.target.closest("[data-toggle]")?.closest("[data-card]")?.dataset.card;
  if (!id) return;
  event.preventDefault();
  await show(example.value, notation.value, closed.includes(id) ? closed.filter(k => k !== id) : [...closed, id]);
  if (event.type === "keydown") stage.querySelector(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus();
}
stage.onclick = activate;
stage.onkeydown = e => { if (e.key === "Enter" || e.key === " ") activate(e); };
globalThis.gallery = { show, ready: show(), names: viewFixtures.map(f => f.id), modes: fixtureNotations };
