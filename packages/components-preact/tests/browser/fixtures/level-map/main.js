import { LevelMap as PreactMap } from "@sentropic/design-system-preact";
import { LevelMap as ReactMap } from "@sentropic/design-system-react";
import { LevelMap as VueMap } from "@sentropic/design-system-vue";
import { LevelMap as VaporMap } from "@sentropic/design-system-vue/vapor";
import { h as preactH, render } from "preact";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { mount } from "svelte";
import { writable } from "svelte/store";
import { createApp, createVaporApp, defineVaporComponent, h as vueH, markRaw, shallowRef } from "vue";
import SvelteHost from "./SvelteHost.svelte";

const framework = new URLSearchParams(location.search).get("framework");
const css = import.meta.glob("./*-styles.js");
const cssName = framework === "vue-vapor" ? "vue" : framework;
await css[`./${cssName}-styles.js`]?.();

const host = document.querySelector("#map");
const opener = document.querySelector("#opener");

function crystal(h) {
  return h("svg", { width: 26, height: 26, viewBox: "0 0 26 26" },
    h("path", { d: "M4 10 13 3l9 7-9 13Z", fill: "none", stroke: "currentColor" }));
}

let update;
if (framework === "demo") {
  const { default: Demo } = await import("../../../../../../apps/docs/src/routes/components/level-map/+page.svelte");
  opener.remove();
  mount(Demo, { target: host });
} else if (framework === "preact") {
  update = (props) => render(props && preactH(PreactMap, {
    ...props, rewards: props.rewards.map((reward) => ({ ...reward, artwork: crystal(preactH) })),
  }), host);
} else if (framework === "react") {
  const root = createRoot(host);
  update = (props) => root.render(props && createElement(ReactMap, {
    ...props, rewards: props.rewards.map((reward) => ({ ...reward, artwork: crystal(createElement) })),
  }));
} else if (framework === "vue") {
  const feed = shallowRef(null);
  const artwork = markRaw(() => crystal(vueH));
  createApp({
    setup: () => () => feed.value && vueH(VueMap, {
      ...feed.value, rewards: feed.value.rewards.map((reward) => ({ ...reward, artwork })),
    }),
  }).mount(host);
  update = (props) => { feed.value = props; };
} else if (framework === "vue-vapor") {
  const feed = shallowRef(null);
  const artwork = defineVaporComponent(() => {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    const path = document.createElementNS(namespace, "path");
    svg.setAttribute("width", "26");
    svg.setAttribute("height", "26");
    svg.setAttribute("viewBox", "0 0 26 26");
    path.setAttribute("d", "M4 10 13 3l9 7-9 13Z");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    svg.append(path);
    return svg;
  });
  let app;
  update = (props) => {
    if (!props) {
      app?.unmount();
      app = undefined;
      return;
    }
    feed.value = { ...props, rewards: props.rewards.map((reward) => ({ ...reward, artwork })) };
    if (!app) {
      const getters = Object.fromEntries(Object.keys(props).map((key) => [key, () => feed.value[key]]));
      app = createVaporApp(VaporMap, getters);
      app.mount(host);
    }
  };
} else {
  const feed = writable(null);
  mount(SvelteHost, { target: host, props: { feed } });
  update = (props) => feed.set(props);
}

const events = [];
const passes = new Map([[1, 0], [3, 1], [7, 2], [11, 3], [12, 1], [13, 2]]);
const open = new Set([4, 9, 15]);
const expectedNames = {
  en: { previous: "Previous chapter", next: "Next chapter", back: "Back", navigation: "Chapters" },
  fr: { previous: "Chapitre précédent", next: "Chapitre suivant", back: "Retour", navigation: "Chapitres" },
};
let config = {
  number: 1, chapterCount: 3, scoring: "stars", currentLevelId: "4", locale: "en", dismissible: true,
};
let isOpen = false;

function nameFor(number, status, stars, fr) {
  const state = fr ? { passed: "réussi", open: "ouvert", locked: "verrouillé" }[status] : status;
  const rating = config.scoring === "stars" && status !== "locked"
    ? fr ? `, ${stars} sur 3 étoiles` : `, ${stars} of 3 stars`
    : "";
  return `${fr ? "Niveau" : "Level"} ${number}, ${state}${rating}`;
}

function show() {
  const { number, scoring, chapterCount, currentLevelId, locale, dismissible } = config;
  const fr = locale === "fr";
  const chapter = {
    number,
    title: `${fr ? "Havre de Tressa" : "Tressa Haven"} ${number}`,
    summaryLabel: scoring === "stars" ? (fr ? "Étoiles" : "Stars") : (fr ? "Niveaux réussis" : "Levels passed"),
  };
  const length = chapterCount === number && number > 1 ? 4 : 15;
  const levels = Array.from({ length }, (_, index) => {
    const level = (number - 1) * 15 + index + 1;
    const stars = passes.get(level) ?? 0;
    const status = passes.has(level) ? "passed" : open.has(level) || number >= 3 ? "open" : "locked";
    return { id: String(level), number: level, status, stars, accessibleName: nameFor(level, status, stars, fr) };
  });
  // Include an extra malformed entry on partial chapters to catch an incomplete reward trio.
  const rewards = Array.from({ length: Math.ceil(length / 3) }, (_, i) => {
    const earned = number === 1 && i === 3;
    const range = (number - 1) * 15 + i * 3 + 1;
    const state = fr ? (earned ? "acquis" : "à obtenir") : (earned ? "earned" : "unearned");
    return { id: String(range), earned, accessibleName: `${fr ? "Éclat" : "Shard"} ${range}–${range + 2}, ${state}` };
  });
  update({
    chapter, levels, chapterCount, scoring, currentLevelId, rewards, labels: expectedNames[locale],
    onLevelActivate: (id) => events.push(["level", id]),
    onChapterChange: (target) => events.push(["chapter", target]),
    onBack: dismissible ? () => {
      events.push(["back"]);
      isOpen = false;
      update(null);
      opener.hidden = false;
      opener.focus();
    } : undefined,
  });
}

opener.addEventListener("click", () => {
  isOpen = true;
  show();
  // Let the mounted map read the keyboard focus on its opener first.
  requestAnimationFrame(() => { if (isOpen) opener.hidden = true; });
});

window.levelMapFixture = {
  events,
  configure(options) {
    config = { ...config, ...options };
    document.documentElement.lang = config.locale;
    opener.textContent = config.locale === "fr" ? "Niveaux" : "Levels";
    if (isOpen) show();
  },
};
