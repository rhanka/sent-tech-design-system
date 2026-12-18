import { describe, expect, it } from "vitest";
import { buildCompareUrl, compareThemeFor } from "./compare-store.svelte";

describe("comparison links", () => {
  const path = "/components/button";

  it.each(["dsfr", "canada", "quebec", "sent-tech"])("shares public theme %s", (id) => {
    const url = buildCompareUrl(path, id, "Button");
    expect(url).toBe(`${path}?compare=1&theme=${id}&scenario=Button`);
    expect(compareThemeFor(new URLSearchParams({ theme: id }), "carbon")).toBe(id);
  });

  it.each(["carbon", "cossette", "unknown"])("omits and rejects %s even in a demo", (id) => {
    expect(buildCompareUrl(path, id, "Button")).toBe(`${path}?compare=1&scenario=Button`);
    expect(compareThemeFor(new URLSearchParams({ theme: id }), "carbon")).toBeNull();
    expect(compareThemeFor(new URLSearchParams(`theme=dsfr&theme=${id}`), null)).toBeNull();
  });

  it("gets a private comparison only from the current demo tab", () => {
    const params = new URLSearchParams("compare=1&scenario=Button");
    expect(compareThemeFor(params, null)).toBeNull();
    expect(compareThemeFor(params, "carbon")).toBe("carbon");
  });
});
