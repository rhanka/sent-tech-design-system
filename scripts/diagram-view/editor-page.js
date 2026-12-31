import { editableView, libraryProject } from "../../apps/docs/src/routes/components/diagram-view/editing.ts";
import { createBpmnProject } from "../../packages/diagram-canvas/src/views/io/bpmn-project.ts";
import { readBpmn } from "../../packages/diagram-canvas/src/views/io/bpmn.ts";
import { bpmnEditorProject } from "../../packages/diagram-canvas/src/views/project.ts";

function workflowProject(fr, kind) {
  const review = kind === "bpmn-short" ? 172 : 250;
  const close = kind === "bpmn-close";
  const name = kind === "bpmn-short" ? fr ? "Envoi" : "Send" : fr ? "Demande" : "Request";
  const cards = [
    ["prepare", fr ? "Préparer" : "Prepare", 20, 90],
    ["review", fr ? "Vérifier" : "Review", review, 90],
    ["record", fr ? "Consigner" : "Record", review, 250],
  ];
  const xml = `<m:definitions xmlns:m="http://www.omg.org/spec/BPMN/20100524/MODEL"
    xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:c="http://www.omg.org/spec/DD/20100524/DC"
    xmlns:i="http://www.omg.org/spec/DD/20100524/DI" targetNamespace="urn:example:review">
    <m:process id="work">
      ${cards.map(([id, name]) => kind === "bpmn-delete" && id === "prepare"
        ? `<m:task id="${id}" name="${name}"><m:documentation>Operator instructions</m:documentation></m:task>`
        : `<m:task id="${id}" name="${name}"/>`).join("")}
      <m:sequenceFlow id="next" name="${name}" sourceRef="prepare" targetRef="review"/>
      ${close ? '<m:sequenceFlow id="copy" name="Copy" sourceRef="prepare" targetRef="review"/>' : ""}
    </m:process>
    <d:BPMNDiagram id="drawing"><d:BPMNPlane id="plane" bpmnElement="work">
      ${cards.map(([id, , x, y]) => `<d:BPMNShape id="shape-${id}" bpmnElement="${id}">
        <c:Bounds x="${x}" y="${y}" width="110" height="64"/>
      </d:BPMNShape>`).join("")}
      <d:BPMNEdge id="edge-next" bpmnElement="next">
        <i:waypoint x="130" y="122"/><i:waypoint x="${review}" y="122"/>
      </d:BPMNEdge>
      ${close ? `<d:BPMNEdge id="edge-copy" bpmnElement="copy">
        <i:waypoint x="130" y="146"/><i:waypoint x="250" y="146"/>
      </d:BPMNEdge>` : ""}
    </d:BPMNPlane></d:BPMNDiagram>
  </m:definitions>`;
  return bpmnEditorProject(createBpmnProject(readBpmn(xml)));
}

export function input(kind, lang, fixture, storage) {
  const bpmn = kind.startsWith("bpmn");
  const project = fixture?.project ?? (bpmn ? workflowProject(lang === "fr", kind) : libraryProject(kind.startsWith("archimate"), lang === "fr", kind === "tall"));
  if (kind === "atlas-short" || kind === "atlas-close") {
    const view = project.views["view:publishing"];
    if (kind === "atlas-short") {
      for (const id of ["publisher", "archive"]) view.entityOccurrences["occurrence:" + id].geometry.x -= 125;
      view.entityOccurrences["occurrence:desk"].geometry.width -= 125;
      project.document.relations["relation:library-publisher"].attributes.label.value = "Loan";
      const edge = view.relationOccurrences["occurrence:library-publisher"];
      edge.waypoints = [{ x: 435.5, y: 209 }];
      edge.labelBounds = { x: 488, y: 177, width: 72, height: 64 };
    } else {
      const relation = project.document.relations["relation:library-publisher"];
      const edge = view.relationOccurrences["occurrence:library-publisher"];
      const id = "relation:catalogue";
      edge.waypoints = [{ x: 530, y: 209 }];
      const desk = view.entityOccurrences["occurrence:desk"].geometry;
      desk.height = 380;
      project.document.relations[id] = { ...relation, id, attributes: { label: { kind: "text", value: "Copy" } } };
      view.relationOccurrences["occurrence:catalogue"] = { ...edge, id: "occurrence:catalogue", relation: id,
        waypoints: [{ x: 444, y: 328 }, { x: 550, y: 328 }] };
    }
  }
  if (kind === "archimate-links") {
    const view = project.views["view:publishing"];
    const library = view.entityOccurrences["occurrence:library"];
    const entity = project.document.entities[library.entity];
    project.document.entities["entity:reader"] = { ...entity, id: "entity:reader",
      attributes: { ...entity.attributes, name: { kind: "text", value: lang === "fr" ? "Lecteur" : "Reader" } } };
    view.entityOccurrences["occurrence:reader"] = { ...library, id: "occurrence:reader", entity: "entity:reader",
      group: undefined, geometry: { ...library.geometry, y: 415 } };
  }
  const props = editableView(project, lang, storage, fixture?.viewId ?? (bpmn ? Object.keys(project.views)[0] : undefined));
  if (bpmn) {
    props.title = lang === "fr" ? "Traitement d’une demande" : "Request review";
    props.editing.binding.packVersion = "1";
    props.editing.binding.allowedActions = ["select", "move", "edit-label", "connect", "remove", "undo", "redo"];
  }
  if (fixture) {
    props.prefix = "e1-";
    props.editing.now = () => 1234;
  }
  return props;
}

export async function example(mount) {
  const main = document.querySelector("main");
  const svg = main.querySelector(".st-diagramView-stage > svg"), lang = document.documentElement.lang;
  const kind = main.dataset.kind, fixture = JSON.parse(document.querySelector("#fixture").textContent);
  const key = "library/" + kind + "/" + lang;
  const state = { loads: 0, reads: 0, writes: 0, errors: [], exits: [], snapshots: [], selected: [] };
  let unblock;
  const storage = {
    async load() {
      state.reads++;
      if (state.slowStorage) await new Promise(resolve => unblock = resolve);
      return sessionStorage.getItem(key);
    },
    async compareAndSwap(expected, value) {
      if (state.failSave) throw Error("offline");
      if (expected !== sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, value);
      state.writes++;
      return true;
    },
  };
  let props = input(kind, lang, fixture, storage);
  const instrument = fixture || new URLSearchParams(location.search).has("gestures");
  const original = props.editing.load;
  props.editing.load = async profile => {
    state.loads++;
    if (state.slow) await new Promise(resolve => unblock = resolve);
    if (state.deny) throw Error("denied");
    const entry = await original(profile);
    if (!instrument) return entry;
    return { ...entry, async attach(input) {
      state.controller = await entry.attach(input);
      return state.controller;
    } };
  };
  props.onSnapshot = snapshot => { if (instrument) state.snapshots.push(snapshot); };
  props.onDone = exit => state.exits.push(exit);
  props.onEditorError = message => state.errors.push(message);
  props.onSelect = id => state.selected.push(id);

  await document.fonts.load("16px Inter");
  const bounds = () => [svg.getBoundingClientRect().width, svg.getBoundingClientRect().height].join(",");
  const initial = bounds();
  const update = await mount(main, props);
  const idle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await idle();
  if (main.querySelector(".st-diagramView-stage > svg") !== svg) throw Error("Hydration replaced the SVG");
  // Once the phone width is known, label wrapping can change the drawing's height.
  const phoneGestures = new URLSearchParams(location.search).has("gestures") && matchMedia("(max-width: 600px)").matches;
  if (initial !== bounds() && !phoneGestures) throw Error("Hydration resized the SVG");

  const saved = sessionStorage.getItem(key);
  if (saved) {
    // The demonstration keeps the last accepted project in this tab. The
    // controller verifies the complete stored journal before allowing writes.
    const restoredProject = JSON.parse(saved).project;
    const restored = editableView(restoredProject, lang, storage, props.editing.binding.activeViewId);
    restored.editing.binding.packVersion = props.editing.binding.packVersion;
    restored.editing.binding.allowedActions = props.editing.binding.allowedActions;
    props = { ...props, scene: restored.scene, editing: { ...props.editing, binding: restored.editing.binding } };
    await update(props);
    await idle();
  }
  const settings = document.querySelector("header details");
  settings.open = !matchMedia("(max-width: 640px)").matches;
  for (const field of document.querySelectorAll("header select")) field.onchange = () => {
    const { framework, example, language, theme } = Object.fromEntries(new FormData(document.querySelector("form")));
    if (field.name === "theme") {
      document.documentElement.dataset.colorMode = theme;
      history.replaceState(null, "", "?theme=" + theme);
    } else if (field.name === "language" && main.querySelector("[data-editing]")) {
      // Translate the interface in place. Authored labels and the original
      // project's storage key belong to the open document.
      const fr = language === "fr";
      document.documentElement.lang = language;
      const title = fr ? "Bibliothèque" : "Library";
      document.title = title + " · Sentropic";
      document.querySelector("h1").textContent = title;
      settings.querySelector("summary").textContent = fr ? "Affichage" : "Display";
      document.querySelector("[name=example] [value=tall]").textContent = fr ? "Rayons" : "Shelves";
      const labels = fr ? ["Dessin", "Interface", "Langue", "Thème"] : ["Drawing", "Framework", "Language", "Theme"];
      document.querySelectorAll("header label").forEach((label, i) => label.firstChild.textContent = labels[i]);
      const themes = document.querySelector("[name=theme]").options;
      themes[0].text = fr ? "Clair" : "Light";
      themes[1].text = fr ? "Sombre" : "Dark";
      document.querySelector("footer").textContent = fr ? "Enregistrement local dans cet onglet." : "Changes save in this tab.";
      props = { ...props, locale: language };
      update(props);
    } else location.href = "../" + framework + "/" + example + "-" + language + ".html?theme=" + theme;
  };
  document.querySelector("[name=theme]").value = document.documentElement.dataset.colorMode;
  if (instrument) window.editorTest = {
    state, props, storage, update, idle, resume: () => unblock(), journal: () => sessionStorage.getItem(key),
    async change(next) { await update({ ...props, ...next }); await idle(); },
  };
  main.dataset.ready = "";
}
