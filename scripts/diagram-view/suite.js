import { views } from "./gallery-data.js";
import { planView, readBpmn, serializeView, viewNotations } from "@sentropic/diagram-canvas/views";
import { toggleStyle } from "@sentropic/diagram-canvas/renderCardSvg";
import { viewFixtures, bpmnFixtures, files } from "@sentropic/diagram-canvas/views/fixtures";
import { gardenTypeKey } from "../../packages/diagram-canvas/tests/views/type-key-fixture.ts";

const main = document.querySelector("main");
const aside = document.querySelector("aside");
const svg = () => main.querySelector("svg");
const check = (ok, what) => { if (!ok) throw Error(what); };
const example = ({ graph, title, layout, label }, notation = "atlas") =>
  ({ scene: graph, title, layout, label, notation, locale: "fr", prefix: "one-" });
const initial = example(viewFixtures[0]);
const events = [];
const handlers = {
  onCollapsedChange: ids => events.push(["fold", ids]),
  onSelect: id => events.push(["select", id]),
  onNavigate: id => events.push(["navigate", id]),
};
const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

// Ignore framework hydration markers and the live accessibility layer.
// Everything painted, including child order, baselines and IDs, must agree.
// One difference is contractual, at the compared root only: the exported
// drawing carries the fold-button rules block (the engine's toggleStyle)
// as its first child, plus the --st-diagram-fit property on its style
// attribute, exactly when a fold button is painted; the live drawing
// never carries either (live hosts ship the rules in their stylesheet).
// Both halves of that difference are asserted, then the remaining
// children and declarations are compared as strictly as everything else.
function compare(live, expected, path = "svg", root = false) {
  check(live.namespaceURI === expected.namespaceURI && live.localName === expected.localName, path + " tag");
  const attrs = element => Object.fromEntries([...element.attributes]
    .filter(({name}) => !(name === "style" && !element.style.cssText) && !name.startsWith("_ng") && name !== "aria-current" &&
      !(element.hasAttribute("data-card") && ["role", "tabindex", "aria-label"].includes(name)))
    .map(({name, value}) => [name, name === "style" ? value.replace(/[; ]/g, "") : value]));
  const a = attrs(live), b = attrs(expected);
  if (path === "svg") { check(a.role === "group", "interactive SVG"); delete a.role; delete b.role; }
  let liveKids = [...live.children], expectedKids = [...expected.children];
  if (root) {
    const folded = expected.querySelector("[data-fold-button]") !== null;
    check(!liveKids.some(kid => kid.localName === "style"), path + " live style element");
    const styles = expectedKids.filter(kid => kid.localName === "style");
    if (folded) {
      check(styles.length === 1 && expectedKids[0] === styles[0], path + " exported style element");
      check(styles[0].textContent === toggleStyle, path + " exported style text");
    } else check(styles.length === 0, path + " exported style element");
    expectedKids = expectedKids.filter(kid => kid.localName !== "style");
    const fitPattern = /(?:^|;)\s*--st-diagram-fit:([^;]+?)\s*(?=$|;)/g;
    const fitOf = element => [...(element.getAttribute("style") ?? "").matchAll(fitPattern)].map(m => m[1]);
    const liveFit = fitOf(live);
    check(liveFit.length === 0, path + " live fit property");
    const fits = fitOf(expected);
    if (folded) {
      const viewWidth = Number(String(expected.getAttribute("viewBox") ?? "").trim().split(/\s+/)[2]);
      const fit = Number(expected.getAttribute("width")) / viewWidth;
      check(fits.length === 1 && Number(fits[0]) === fit && fit > 0, path + " exported fit property " + fits + " vs " + fit);
    } else check(fits.length === 0, path + " exported fit property");
    const cleaned = (expected.getAttribute("style") ?? "").replace(fitPattern, "");
    // The fit declaration was consumed above; every other declaration on
    // the exported root must still match the live root exactly.
    if (cleaned.replace(/[; ]/g, "")) b.style = cleaned.replace(/[; ]/g, "");
    else delete b.style;
  }
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
    check(a[key] === b[key], path + " " + key + " " + a[key] + " vs " + b[key]);
  check(liveKids.length === expectedKids.length, path + " children");
  if (!liveKids.length) check(live.textContent === expected.textContent, path + " content");
  for (let i = 0; i < expectedKids.length; ++i)
    compare(liveKids[i], expectedKids[i], path + "/" + expectedKids[i].localName + i);
}

export async function suite(mount) {
  await document.fonts.load("16px Inter");
  const size = () => [svg().getBoundingClientRect().width, svg().getBoundingClientRect().height].join(",");
  const before = size();
  const render = await mount(main, { ...initial, ...handlers });
  const renderOther = await mount(aside, { ...initial, prefix: "two-" });
  await next();
  check(before === size(), "hydration changed dimensions " + before + " -> " + size());
  const other = aside.querySelector("svg").outerHTML;
  const show = async props => { await render({ ...props, ...handlers }); };
  async function verify(props) {
    const { scene, ...options } = props;
    const source = typeof scene === "string" ? await readBpmn(scene) : scene;
    const plan = await planView(source, { ...options, containerWidth: main.querySelector(".st-diagramView-stage").clientWidth });
    // The shared host imports its phone layout after measuring the stage.
    for (let attempt = 0; plan.root.attrs["data-portrait"] !== undefined &&
        !svg()?.hasAttribute("data-portrait") && attempt < 20; attempt++) await next();
    const parse = markup => new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
    const { legend, ...drawing } = plan;
    const expected = parse(serializeView(drawing));
    const key = main.querySelector(".st-diagramView-legend");
    check(!!key === !!legend, "separate phone legend");
    if (legend) {
      const exported = parse(serializeView(plan)).lastElementChild;
      const live = key.querySelector("svg");
      exported.removeAttribute("y");
      compare(live, exported, "key", true);
      const caption = legend.typeKey ? live.querySelector("text") : key.querySelector("summary");
      check(caption.textContent.trim() === legend.title, "translated legend");
      check(key.getBoundingClientRect().top >= main.querySelector(".st-diagramView-stage").getBoundingClientRect().bottom - 1, "key below stage");
      check(key.clientWidth === main.querySelector(".st-diagramView-stage").clientWidth, "full width key");
    }
    check(!main.querySelector("[role=alert]"), "unexpected error " + main.querySelector("[role=alert]")?.textContent);
    compare(svg(), expected, "svg", true);
    const scale = svg().getScreenCTM().a;
    check(scale <= 1.0001, "Fit enlarged the drawing to " + scale);
    check(document.documentElement.scrollWidth <= innerWidth, "page overflow");
    return plan;
  }
  await verify(initial);
  async function sweep(folds) {
    let count = 0;
    const replay = async props => { await show(props); count++; return verify(props); };
    for (const f of viewFixtures) for (const notation of viewNotations(f.layout)) {
      const props = { ...example(f, notation), collapsed: [] };
      const { containers } = await replay(props);
      if (!folds || !containers.length) continue;
      for (const id of containers) await replay({ ...props, collapsed: [id] });
      await replay({ ...props, collapsed: containers });
      await replay(props);
    }
    for (const scene of Object.values(files)) for (const layout of ["file", "workflow"])
      await replay({ scene, prefix: "one-", layout, locale: "fr", title: "BPMN" });
    for (const f of bpmnFixtures)
      await replay({ ...example({ ...f, layout: "workflow", title: f.id }, "bpmn"), bpmn: f.bpmn, collapsed: f.collapsed ?? [] });
    return count;
  }
  async function behavior() {
    const control = (label) => main.querySelector(`button[aria-label="${label}"]`);
    const call = bpmnFixtures.find(f => f.id === "open-call");
    await show({ ...example({ ...call, layout: "workflow" }, "bpmn"), title: "Call" });
    const arrow = main.querySelector("[data-call]");
    check(arrow.querySelector("rect.hit").getBoundingClientRect().width >= 43.99, "call target");
    arrow.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    check(events.at(-1).join() === "navigate,payment", "navigate");
    arrow.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    check(events.slice(-2).every(e => e.join() === "navigate,payment"), "keyboard navigation");
    check(!control("Tout replier") && !control("Tout déplier"), "no fold control without containers");
    await show({ ...initial, notation: "bpmn", layout: "tree" });
    check(!main.querySelector(".st-diagramView-stage > svg") && main.querySelector("[role=alert]")?.textContent.includes("BPMN"), "unsupported BPMN layout");
    await show({ ...initial, locale: "en", collapsed: [], selected: "runtime", labels: { fit: "Frame" } });
    check(control("Frame") && control("100 %"), "English / overrides");
    const card = main.querySelector('[data-card="runtime"]');
    check(card.getAttribute("aria-current") === "true", "controlled selection");
    card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    check(events.at(-1).join() === "select,runtime", "select");
    control("Collapse all").click();
    await next();
    check(events.at(-1)[0] === "fold" && events.at(-1)[1].includes("runtime") && !main.querySelector('[data-container="folded"]'), "controlled fold");
    const page = document.documentElement;
    const lang = page.lang;
    try {
      page.lang = "fr-CA";
      await show({ ...initial, locale: undefined });
      await next();
      check(control("Ajuster") && control("Tout replier"), "French page language");
      page.lang = "en";
      await next();
      check(control("Fit") && control("Collapse all"), "page language changes update controls");
      await show({ ...initial, locale: "fr" });
      check(control("Ajuster"), "explicit locale overrides page language");
    } finally {
      page.lang = lang;
    }
    const file = { scene: files.commande, title: "Commande", prefix: "one-", locale: "fr" };
    await show(file);
    control("Ranger").click();
    await next();
    await verify({ ...file, layout: "workflow" });
    control("Revenir au fichier").click();
    await next();
    await verify(file);
    const drawing = () => main.querySelector(".st-diagramView-stage > svg");
    check(drawing(), "previous drawing committed");
    await show({ ...initial, title: "Replacement", scene: "<definitions>" + "<item/>".repeat(12000) + "</definitions>" });
    check(main.querySelector("[role=alert]")?.textContent.includes("ViewLimitError") && !drawing(), "limit error clears drawing");
    await show({ ...initial, scene: "<invalid" });
    check(main.querySelector("[role=alert]")?.textContent.includes("Error") && !drawing(), "reader error clears drawing");
    await show(initial);
    control("Tout replier").click();
    await next();
    check(!main.querySelector('[data-container="open"]'), "collapse all");
    control("Tout déplier").click();
    await next();
    await verify(initial);
    check(aside.querySelector("svg").outerHTML === other, "instances coupled");
  }
  const order = [
    ["receive", "Enregistrer la commande en ligne", "Vérifier les coordonnées du client"],
    ["check", "Confirmer la disponibilité des articles", "Consulter le stock de chaque boutique"],
    ["pay", "Autoriser le paiement par carte", "Réserver le montant de la commande"],
    ["prepare", "Préparer le colis pour l’expédition", "Regrouper les articles en entrepôt"],
    ["send", "Remettre le colis au transporteur", "Envoyer le numéro de suivi au client"],
    ["delivery", "Confirmer la livraison au destinataire", "Archiver la preuve de réception"],
  ];
  const cards = order.map(([id, title, subtitle], i) => ({
    id, type: id === "prepare" ? "subprocess" : "task", title, subtitle,
    marker: { kind: "number", value: String(i + 1).padStart(2, "0") },
  }));
  const flow = (from, to) => ({ id: from + "-" + to, from, to, type: "flow" });
  const flat = async () => {
    const props = {
      title: "Commande", layout: "workflow", notation: "atlas", prefix: "one-", locale: "fr",
      scene: {
        cards: [...cards,
          { id: "pack", parent: "prepare", type: "task", title: "Emballer les articles" },
          { id: "label", parent: "prepare", type: "task", title: "Imprimer le bordereau de transport" },
        ],
        links: [...cards.slice(1).map((card, i) => flow(cards[i].id, card.id)), flow("pack", "label")],
      },
    };
    await show(props);
    await next();
    await verify(props);
    main.querySelector('button[aria-label="Tout replier"]').click();
    await next();
    await verify({ ...props, collapsed: ["prepare"] });
  };
  const small = () => show({ scene: { cards: cards.slice(0, 1), links: [] }, prefix: "one-", locale: "fr" });
  const cases = views.flatMap(({ layout }) => viewNotations(layout).map(n => [layout, n]));
  const preview = async props => { await show(props); await verify(props); };
  const gallery = async (layout, notation, locale = "fr", showLegend = true) => {
    const { title, scene } = views.find(view => view.layout === layout);
    const props = { title, scene: showLegend ? scene : { ...scene, legend: undefined }, layout, notation, prefix: "sizes-", locale };
    await preview(props);
  };
  async function typeKey(locale, notation, collapsed = [], layout = "architecture") {
    const scene = gardenTypeKey(locale);
    const props = { scene, prefix: "one-", title: locale === "fr" ? "Jardin communautaire" : "Community garden",
      layout, locale, notation, collapsed, typeKey: true };
    await show(props);
    aside.hidden = false;
    await renderOther({ ...props, prefix: "two-", notation: "simple" });
    await next();
    const plan = await verify(props);
    return plan.facts.boxes.find(box => box.id === "garden")?.headerSide;
  }
  window.testView = { cases, gallery, preview, sweep, behavior, events, flat, small, typeKey, file: () => show({ scene: files.commande, prefix: "one-", locale: "fr" }), show: (index, mode) => show(example(viewFixtures[index], mode)) };
}
