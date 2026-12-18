import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { injectBootThemes } from "../hooks.server";
import { THEMES, isPrivateTheme } from "./theme-catalog";

const appHtml = injectBootThemes(readFileSync(resolve(__dirname, "../app.html"), "utf8"));
const preHydrationScript = appHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

type Values = Record<string, string>;
function storage(values: Values) {
  return {
    getItem: (key: string) => values[key] ?? null,
    removeItem: (key: string) => { delete values[key]; }
  };
}

/**
 * Exécute le script pré-hydratation de app.html contre un navigateur réduit à
 * ce qu'il touche : les stockages, l'attribut de <html>, l'URL. Rend le thème
 * posé sur <html> et l'URL réécrite (`null` quand il n'y touche pas).
 */
function runBootScript(local: Values, search = "", session: Values = {}, hash = "") {
  const script = preHydrationScript;
  if (script.trim() === "") throw new Error("script pré-hydratation introuvable dans app.html");
  const attributes: Record<string, string> = {};
  let rewrittenUrl: string | null = null;
  const browser = {
    localStorage: storage(local),
    sessionStorage: storage(session),
    document: {
      documentElement: {
        setAttribute: (name: string, value: string) => void (attributes[name] = value)
      }
    },
    location: { pathname: "/components/button", search, hash },
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, url: string) => void (rewrittenUrl = url)
    },
    URLSearchParams
  };
  new Function(...Object.keys(browser), script)(...Object.values(browser));
  return { theme: attributes["data-st-theme"] ?? null, url: rewrittenUrl };
}

describe("pre-hydration theme", () => {
  const key = "st-docs-theme";
  const demo = { "st-docs-demo-mode": "true" };

  it.each(["false", "true"])("discards legacy private preferences (demo %s)", (mode) => {
    const local = { [key]: "cossette", "st-docs-demo-mode": mode };
    expect(runBootScript(local)).toEqual({ theme: null, url: null });
    expect(local[key]).toBeUndefined();
  });

  it("keeps the revealed theme in the tab, including when bootstrapping a framework", () => {
    const session = { [key]: "cossette" };
    const local = { ...demo, [key]: "dsfr" };
    expect(runBootScript(local, "", session)).toEqual({ theme: "cossette", url: null });
    expect(runBootScript({ ...local, "docs-framework": "vue" }, "", session)).toEqual({
      theme: "cossette", url: "/components/button?framework=vue"
    });
    expect(runBootScript(local)).toEqual({ theme: "dsfr", url: "/components/button?theme=dsfr" });
  });

  it("restores only known private catalogue IDs from a demo session", () => {
    for (const { id } of THEMES) {
      const result = runBootScript(demo, "", { [key]: id });
      expect(result, id).toEqual({ theme: isPrivateTheme(id) ? id : null, url: null });
    }
  });

  it("ignores an unknown demo session and falls back to the public preference or default", () => {
    const session = { [key]: "foo" };
    expect(runBootScript({ ...demo, [key]: "canada" }, "", session)).toEqual({
      theme: "canada", url: "/components/button?theme=canada"
    });
    expect(runBootScript(demo, "", session)).toEqual({ theme: null, url: null });
  });

  it("forgets the session when masked", () => {
    const session = { [key]: "cossette" };
    expect(runBootScript({}, "", session)).toEqual({ theme: null, url: null });
    expect(session[key]).toBeUndefined();
  });

  it.each(["theme=cossette", "theme=dsfr&theme=carbon", "theme=unknown"])(
    "strips %s for this load without losing the saved public preference", (query) => {
      const session = { [key]: "cossette" };
      const local = { ...demo, [key]: "dsfr" };
      expect(runBootScript(local, "?" + query + "&compare=1", session, "#example")).toEqual({
        theme: "sent-tech", url: "/components/button?compare=1#example"
      });
      expect(session[key]).toBeUndefined();
      expect(local[key]).toBe("dsfr");
      expect(runBootScript(local)).toEqual({ theme: "dsfr", url: "/components/button?theme=dsfr" });
    }
  );

  it.each(["cossette", "unknown", ""])("purges an invalid stored value %s even on a rejected link", (id) => {
    const local = { [key]: id };
    expect(runBootScript(local, "?theme=carbon")).toEqual({ theme: "sent-tech", url: "/components/button" });
    expect(local[key]).toBeUndefined();
  });

  it("honors explicit public links and keeps the default URL clean", () => {
    const session = { [key]: "cossette" };
    expect(runBootScript(demo, "?theme=canada", session)).toEqual({ theme: "canada", url: null });
    expect(session[key]).toBeUndefined();
    expect(runBootScript({ [key]: "sent-tech" })).toEqual({ theme: "sent-tech", url: null });
  });
});
