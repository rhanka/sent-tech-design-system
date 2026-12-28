import { editableView, libraryProject } from "../../apps/docs/src/routes/components/diagram-view/editing.ts";

export function input(kind, lang, fixture, storage) {
  const project = fixture?.project ?? libraryProject(kind === "archimate", lang === "fr", kind === "tall");
  const props = editableView(project, lang, storage, fixture?.viewId);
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
  const original = props.editing.load;
  props.editing.load = async profile => {
    state.loads++;
    if (state.slow) await new Promise(resolve => unblock = resolve);
    if (state.deny) throw Error("denied");
    const entry = await original(profile);
    if (!fixture) return entry;
    return { ...entry, async attach(input) {
      state.controller = await entry.attach(input);
      return state.controller;
    } };
  };
  props.onSnapshot = snapshot => { if (fixture) state.snapshots.push(snapshot); };
  props.onDone = exit => state.exits.push(exit);
  props.onEditorError = message => state.errors.push(message);
  props.onSelect = id => state.selected.push(id);

  await document.fonts.load("16px Inter");
  const bounds = () => [svg.getBoundingClientRect().width, svg.getBoundingClientRect().height].join(",");
  const initial = bounds();
  const update = await mount(main, props);
  const idle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await idle();
  if (main.querySelector(".st-diagramView-stage > svg") !== svg || initial !== bounds()) throw Error("Hydration replaced or resized the SVG");

  const saved = sessionStorage.getItem(key);
  if (saved) {
    // The demonstration keeps the last accepted project in this tab. The
    // controller verifies the complete stored journal before allowing writes.
    const restored = editableView(JSON.parse(saved).project, lang, storage, fixture?.viewId);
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
  if (fixture) window.editorTest = {
    state, props, storage, update, idle, resume: () => unblock(), journal: () => sessionStorage.getItem(key),
    async change(next) { await update({ ...props, ...next }); await idle(); },
  };
  main.dataset.ready = "";
}
