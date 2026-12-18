import { describe, expect, it, beforeEach, vi } from "vitest";

// url-state.ts uses window.location — mock it for unit tests.
const mockSearch = { current: "" };

vi.stubGlobal("window", {
  location: {
    get search() { return mockSearch.current; }
  }
});

const store: Record<string, string> = {};
const session: Record<string, string> = {};
function storage(values: Record<string, string>) {
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; }
  };
}
vi.stubGlobal("localStorage", storage(store));
vi.stubGlobal("sessionStorage", storage(session));

import {
  readUrlParams,
  resolveTheme,
  persistTheme,
  resolveFramework,
  reconcileTheme,
  reconcileFramework,
  buildUpdatedSearch,
  DEFAULT_THEME_ID
} from "./url-state";
import { DEFAULT_FRAMEWORK, FRAMEWORK_STORAGE_KEY } from "./framework.svelte";

describe("url-state helpers", () => {
  beforeEach(() => {
    mockSearch.current = "";
    for (const k of Object.keys(store)) delete store[k];
    for (const k of Object.keys(session)) delete session[k];
  });

  describe("readUrlParams", () => {
    it("returns null for absent params", () => {
      mockSearch.current = "";
      const { theme, framework } = readUrlParams();
      expect(theme).toBeNull();
      expect(framework).toBeNull();
    });

    it("reads a valid theme from the URL", () => {
      mockSearch.current = "?theme=dsfr";
      expect(readUrlParams().theme).toBe("dsfr");
    });

    it("reads a valid framework from the URL", () => {
      mockSearch.current = "?framework=react";
      expect(readUrlParams().framework).toBe("react");
    });

    it("reads Angular as a valid framework from the URL", () => {
      mockSearch.current = "?framework=angular";
      expect(readUrlParams().framework).toBe("angular");
    });

    it.each(["?theme=cossette", "?theme=unknown", "?theme=dsfr&theme=carbon"])(
      "forces the default for %s even during a demo", (search) => {
        mockSearch.current = search;
        store["st-docs-theme"] = "dsfr";
        session["st-docs-theme"] = "carbon";
        const { theme } = readUrlParams();
        expect(theme).toBe(DEFAULT_THEME_ID);
        expect(resolveTheme(theme, "st-docs-theme", true)).toBe(DEFAULT_THEME_ID);
        expect(reconcileTheme(theme, "carbon")).toBe(DEFAULT_THEME_ID);
        expect(buildUpdatedSearch(DEFAULT_THEME_ID, "svelte")).toBe("");
      }
    );

    it("rejects an invalid framework (returns null)", () => {
      mockSearch.current = "?framework=ember";
      expect(readUrlParams().framework).toBeNull();
    });

    it("reads both params together", () => {
      mockSearch.current = "?theme=canada&framework=vue";
      const { theme, framework } = readUrlParams();
      expect(theme).toBe("canada");
      expect(framework).toBe("vue");
    });
  });

  describe("resolveTheme (precedence: URL > localStorage > default)", () => {
    it("uses URL value when present", () => {
      store["st-docs-theme"] = "canada";
      expect(resolveTheme("dsfr", "st-docs-theme")).toBe("dsfr");
    });

    it("falls back to localStorage when URL is null", () => {
      store["st-docs-theme"] = "canada";
      expect(resolveTheme(null, "st-docs-theme")).toBe("canada");
    });

    it("falls back to default when both are absent", () => {
      expect(resolveTheme(null, "st-docs-theme")).toBe(DEFAULT_THEME_ID);
    });
  });

  describe("private themes in demo mode", () => {
    const key = "st-docs-theme";

    it("rejects private URL and legacy local selections even in demo mode", () => {
      store[key] = "cossette";
      expect(resolveTheme(null, key, true)).toBe(DEFAULT_THEME_ID);
      expect(resolveTheme("cossette", key, true)).toBe(DEFAULT_THEME_ID);
      expect(reconcileTheme("cossette", "dsfr")).toBe(DEFAULT_THEME_ID);
    });

    it("ignores an unknown demo session and falls back to the public preference or default", () => {
      session[key] = "foo";
      store[key] = "canada";
      expect(resolveTheme(null, key, true)).toBe("canada");
      delete store[key];
      expect(resolveTheme(null, key, true)).toBe(DEFAULT_THEME_ID);
    });

    it("keeps the demo in this tab and leaves the public preference available elsewhere", () => {
      persistTheme("dsfr", key, false);
      persistTheme("cossette", key, true);
      expect(session[key]).toBe("cossette");
      expect(store[key]).toBe("dsfr");
      expect(resolveTheme(null, key, true)).toBe("cossette");
      expect(reconcileTheme(null, "cossette")).toBe("cossette");
      expect(resolveTheme(null, key, false)).toBe("dsfr");
      expect(resolveTheme("canada", key, true)).toBe("canada");
      delete session[key];
      expect(resolveTheme(null, key, true)).toBe("dsfr");
    });

    it("keeps public storage working if session storage is unavailable", () => {
      vi.stubGlobal("sessionStorage", undefined);
      try {
        persistTheme("dsfr", key, false);
        persistTheme("cossette", key, true);
        expect(resolveTheme(null, key, true)).toBe("dsfr");
        expect(store[key]).toBe("dsfr");
      } finally {
        vi.stubGlobal("sessionStorage", storage(session));
      }
    });

    it("clears private state on a public selection or on leaving demo mode", () => {
      persistTheme("cossette", key, true);
      persistTheme("quebec", key, true);
      expect(session[key]).toBeUndefined();
      expect(store[key]).toBe("quebec");
      persistTheme("cossette", key, true);
      persistTheme("cossette", key, false);
      expect(session[key]).toBeUndefined();
      expect(store[key]).toBe(DEFAULT_THEME_ID);
    });
  });

  describe("resolveFramework (precedence: URL > localStorage > default)", () => {
    it("uses URL value when present", () => {
      store[FRAMEWORK_STORAGE_KEY] = "vue";
      expect(resolveFramework("react", FRAMEWORK_STORAGE_KEY)).toBe("react");
    });

    it("falls back to localStorage when URL is null", () => {
      store[FRAMEWORK_STORAGE_KEY] = "vue";
      expect(resolveFramework(null, FRAMEWORK_STORAGE_KEY)).toBe("vue");
    });

    it("falls back to default when both are absent", () => {
      expect(resolveFramework(null, FRAMEWORK_STORAGE_KEY)).toBe(DEFAULT_FRAMEWORK);
    });
  });

  describe("buildUpdatedSearch", () => {
    it("returns empty string for defaults (clean URL)", () => {
      mockSearch.current = "";
      expect(buildUpdatedSearch("sent-tech", "svelte")).toBe("");
    });

    it.each(["cossette", "carbon", "unknown"])("never serializes %s", (id) => {
      expect(buildUpdatedSearch(id, "svelte")).toBe("");
      mockSearch.current = "?theme=dsfr&compare=1&theme=carbon";
      expect(buildUpdatedSearch(id, "vue")).toBe("?compare=1&framework=vue");
    });

    it("adds ?theme= for a non-default theme", () => {
      mockSearch.current = "";
      expect(buildUpdatedSearch("dsfr", "svelte")).toBe("?theme=dsfr");
    });

    it("adds ?framework= for a non-default framework", () => {
      mockSearch.current = "";
      expect(buildUpdatedSearch("sent-tech", "react")).toBe("?framework=react");
    });

    it("adds ?framework=angular for Angular", () => {
      mockSearch.current = "";
      expect(buildUpdatedSearch("sent-tech", "angular")).toBe("?framework=angular");
    });

    it("adds both params when both are non-default", () => {
      mockSearch.current = "";
      const result = buildUpdatedSearch("canada", "vue");
      expect(result).toContain("theme=canada");
      expect(result).toContain("framework=vue");
    });

    it("removes ?theme when switching back to default", () => {
      mockSearch.current = "?theme=dsfr";
      expect(buildUpdatedSearch("sent-tech", "svelte")).toBe("");
    });

    it("preserves unrelated query params (compare mode)", () => {
      mockSearch.current = "?compare=1&scenario=button-default";
      const result = buildUpdatedSearch("dsfr", "svelte");
      expect(result).toContain("compare=1");
      expect(result).toContain("scenario=button-default");
      expect(result).toContain("theme=dsfr");
    });
  });

  // ── Réconciliation à la navigation : régression « thème/framework oubliés ».
  // Un lien de navigation interne (sidebar/top-nav) est un href STATIQUE sans
  // query param. Après navigation, l'URL n'a plus ?theme/?framework. La règle
  // doit alors CONSERVER l'état courant (param absent => on garde), pas retomber
  // au défaut. Si l'URL porte le param (deep-link, back/forward), il fait autorité.
  describe("reconcileTheme / reconcileFramework (navigation persists state)", () => {
    it("keeps the current theme when the URL param is absent (internal nav)", () => {
      expect(reconcileTheme(null, "dsfr")).toBe("dsfr");
      expect(reconcileTheme(null, "canada")).toBe("canada");
    });

    it("keeps the current framework when the URL param is absent (internal nav)", () => {
      expect(reconcileFramework(null, "react")).toBe("react");
      expect(reconcileFramework(null, "vue")).toBe("vue");
    });

    it("lets the URL param win when present (deep-link / back-forward)", () => {
      expect(reconcileTheme("quebec", "dsfr")).toBe("quebec");
      expect(reconcileFramework("vue", "react")).toBe("vue");
    });

    it("never falls back to default on internal navigation", () => {
      // Le bug d'origine : nextTheme = urlTheme ?? DEFAULT => réinit au défaut.
      // Garantie : un thème/framework non-défaut survit à une nav sans params.
      expect(reconcileTheme(null, "canada")).not.toBe(DEFAULT_THEME_ID);
      expect(reconcileFramework(null, "vue")).not.toBe(DEFAULT_FRAMEWORK);
    });
  });

  // ── Bout-en-bout simulé : choix utilisateur -> persistance -> nav -> reload.
  // Reproduit le cycle de vie sans monter le layout : on persiste via les mêmes
  // clés que les stores, on simule une navigation interne (URL vidée de ses
  // params) puis un reload (localStorage relu au montage initial).
  describe("end-to-end: theme + framework survive navigation and reload", () => {
    it("survives an internal navigation that clears the URL params", () => {
      // 1) L'utilisateur a choisi canada + react ; l'état est persisté.
      store["st-docs-theme"] = "canada";
      store[FRAMEWORK_STORAGE_KEY] = "react";
      let currentTheme = "canada" as const;
      let currentFramework = "react" as const;

      // 2) Navigation interne -> l'URL ne porte AUCUN param.
      mockSearch.current = "";
      const { theme: urlTheme, framework: urlFramework } = readUrlParams();
      expect(urlTheme).toBeNull();
      expect(urlFramework).toBeNull();

      // 3) Réconciliation : l'état doit être CONSERVÉ (pas de retour au défaut).
      const nextTheme = reconcileTheme(urlTheme, currentTheme);
      const nextFramework = reconcileFramework(urlFramework, currentFramework);
      expect(nextTheme).toBe("canada");
      expect(nextFramework).toBe("react");

      // 4) Ré-estampille (afterNavigate, store -> URL) : l'URL REDEVIENT la
      //    source de vérité. Après une nav « nue », buildUpdatedSearch ré-inscrit
      //    l'état courant dans la search => l'URL porte de nouveau ?theme/?framework,
      //    donc partageable et deep-linkable (le store ne diverge jamais de l'URL).
      const restamped = buildUpdatedSearch(nextTheme, nextFramework);
      expect(restamped).toContain("theme=canada");
      expect(restamped).toContain("framework=react");
    });

    it("re-stamps the URL as the source of truth after a theme/framework change", () => {
      // Un clic de sélecteur ne navigue pas : la sync sortante écrit l'URL.
      // Partir d'une URL au défaut (vide) -> choisir quebec + vue.
      mockSearch.current = "";
      const search = buildUpdatedSearch("quebec", "vue");
      expect(search).toContain("theme=quebec");
      expect(search).toContain("framework=vue");
      // Et un retour au défaut nettoie l'URL (source de vérité = défaut implicite).
      mockSearch.current = search;
      expect(buildUpdatedSearch("sent-tech", "svelte")).toBe("");
    });

    it("restores theme + framework from localStorage on reload (fresh mount, empty URL)", () => {
      // L'utilisateur avait choisi dsfr + vue.
      store["st-docs-theme"] = "dsfr";
      store[FRAMEWORK_STORAGE_KEY] = "vue";
      // Reload : montage initial, URL vide -> priorité URL > localStorage > défaut.
      mockSearch.current = "";
      const { theme: urlTheme, framework: urlFramework } = readUrlParams();
      expect(resolveTheme(urlTheme, "st-docs-theme")).toBe("dsfr");
      expect(resolveFramework(urlFramework, FRAMEWORK_STORAGE_KEY)).toBe("vue");
    });

    it("a deep-link URL still wins over a stale localStorage on reload", () => {
      store["st-docs-theme"] = "dsfr";
      store[FRAMEWORK_STORAGE_KEY] = "vue";
      mockSearch.current = "?theme=canada&framework=react";
      const { theme: urlTheme, framework: urlFramework } = readUrlParams();
      expect(resolveTheme(urlTheme, "st-docs-theme")).toBe("canada");
      expect(resolveFramework(urlFramework, FRAMEWORK_STORAGE_KEY)).toBe("react");
    });
  });
});
