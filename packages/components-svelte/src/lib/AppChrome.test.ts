import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import AppChrome from "./AppChrome.svelte";

const snippet = (html: string) => createRawSnippet(() => ({ render: () => `<span>${html}</span>` }));

const themes = [
  { id: "sent-tech", label: "Sentropic" },
  { id: "forge", label: "Forge" },
  { id: "entropic", label: "Entropic" },
  { id: "carbon", label: "Carbon" },
  { id: "dsfr", label: "DSFR" },
  { id: "airbus", label: "Airbus" },
];

const nav = [
  { label: "Vues", href: "/views", active: true },
  { label: "Données", href: "/data" },
  { label: "Réglages", href: "/settings" },
];

describe("AppChrome — marque", () => {
  it("renders the canonical brand block (logo + name + product)", () => {
    const { container } = render(AppChrome, {
      props: { brandName: "Sentropic", productName: "dataviz", logoSrc: "/SENT-logo-squared.svg", brandHref: "/home" },
    });
    const brand = container.querySelector("a.st-appChrome__brand") as HTMLAnchorElement;
    expect(brand).toBeTruthy();
    expect(brand.getAttribute("href")).toBe("/home");
    expect(brand.getAttribute("aria-label")).toBe("Sentropic dataviz");
    expect((container.querySelector("img.st-appChrome__brandMark") as HTMLImageElement).getAttribute("src")).toBe(
      "/SENT-logo-squared.svg",
    );
    expect(container.querySelector(".st-appChrome__brandName")?.textContent).toBe("Sentropic");
    expect(container.querySelector(".st-appChrome__brandProduct")?.textContent).toBe("dataviz");
  });

  it("defaults brandName to Sentropic", () => {
    const { container } = render(AppChrome, { props: { productName: "dataviz" } });
    expect(container.querySelector(".st-appChrome__brandName")?.textContent).toBe("Sentropic");
  });
});

describe("AppChrome — navigation", () => {
  it("renders nav links and marks the active one with aria-current", () => {
    const { container } = render(AppChrome, { props: { nav } });
    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>(".st-appChrome__navLink"));
    expect(links.map((a) => a.textContent?.trim())).toEqual(["Vues", "Données", "Réglages"]);
    expect(links[0].getAttribute("aria-current")).toBe("page");
    expect(links[1].getAttribute("aria-current")).toBeNull();
    expect(links[0].classList.contains("st-appHeader__navLink")).toBe(true);
  });

  it("forwards navAlign=center to AppHeader", () => {
    const { container } = render(AppChrome, { props: { nav, navAlign: "center" } });
    expect(container.querySelector(".st-appHeader__bar")?.classList.contains("st-appHeader__bar--navCenter")).toBe(true);
    expect(container.querySelector(".st-appHeader__nav")?.classList.contains("st-appHeader__nav--center")).toBe(true);
  });

  it("filters role-gated items and renders disabled nav without href", () => {
    const { container } = render(AppChrome, {
      props: { nav: [...nav, { label: "Admin", href: "/admin", role: "admin" }, { label: "Soon", href: "/soon", disabled: true }], userRoles: ["member"] },
    });
    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>(".st-appChrome__navLink"));
    expect(links.map((a) => a.textContent?.trim())).toEqual(["Vues", "Données", "Réglages", "Soon"]);
    expect(links.at(-1)?.hasAttribute("href")).toBe(false);
    expect(links.at(-1)?.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("AppChrome — contrôle thème", () => {
  it("shows the active theme label and fires onThemeChange on selection", async () => {
    const onThemeChange = vi.fn();
    const { container } = render(AppChrome, { props: { themes, theme: "sent-tech", onThemeChange } });
    const trigger = container.querySelector(".st-appChrome__themeWrap button") as HTMLButtonElement;
    expect(trigger.textContent).toContain("Sentropic");
    await fireEvent.click(trigger);
    expect(container.querySelector('[role="menu"]')).toBeTruthy();
    const carbon = Array.from(container.querySelectorAll<HTMLButtonElement>(".st-appChrome__menuItem")).find((b) =>
      b.textContent?.includes("Carbon"),
    )!;
    await fireEvent.click(carbon);
    expect(onThemeChange).toHaveBeenCalledWith("carbon");
  });

  it("hides the theme selector when themes is empty", () => {
    const { container } = render(AppChrome);
    expect(container.querySelector(".st-appChrome__themeWrap")).toBeNull();
  });
});

describe("AppChrome — mode couleur", () => {
  it("cycles light -> dark -> auto via onColorModeChange", async () => {
    const onColorModeChange = vi.fn();
    const { container, rerender } = render(AppChrome, { props: { colorMode: "light", onColorModeChange } });
    await fireEvent.click(container.querySelector(".st-appChrome__iconControl") as HTMLButtonElement);
    expect(onColorModeChange).toHaveBeenCalledWith("dark");
    await rerender({ colorMode: "dark", onColorModeChange });
    await fireEvent.click(container.querySelector(".st-appChrome__iconControl") as HTMLButtonElement);
    expect(onColorModeChange).toHaveBeenLastCalledWith("auto");
    await rerender({ colorMode: "auto", onColorModeChange });
    await fireEvent.click(container.querySelector(".st-appChrome__iconControl") as HTMLButtonElement);
    expect(onColorModeChange).toHaveBeenLastCalledWith("light");
  });

  it("hides the color-mode toggle when colorMode is undefined", () => {
    const { container } = render(AppChrome, { props: { nav } });
    expect(container.querySelector(".st-appChrome__iconControl")).toBeNull();
  });
});

describe("AppChrome — langue", () => {
  it("shows the active locale and fires onLocaleChange on selection", async () => {
    const onLocaleChange = vi.fn();
    const { container } = render(AppChrome, { props: { locale: "fr", onLocaleChange } });
    const trigger = container.querySelector(".st-appChrome__localeWrap button") as HTMLButtonElement;
    expect(trigger.textContent).toContain("FR");
    await fireEvent.click(trigger);
    const en = Array.from(container.querySelectorAll<HTMLButtonElement>(".st-appChrome__menuItem")).find((b) =>
      b.textContent?.includes("English"),
    )!;
    await fireEvent.click(en);
    expect(onLocaleChange).toHaveBeenCalledWith("en");
  });
});

describe("AppChrome — github + identité", () => {
  it("renders the github link with the provided href", () => {
    const { container } = render(AppChrome, { props: { githubHref: "https://github.com/x/y" } });
    const link = container.querySelector('.st-appChrome__utilityNav a[target="_blank"]') as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("https://github.com/x/y");
  });

  it("renders the identity snippet content", () => {
    const { container } = render(AppChrome, { props: { identity: snippet("account-zone") } });
    expect(container.querySelector(".st-appChrome__identity")?.textContent).toContain("account-zone");
  });
});

describe("AppChrome — mobile burger + tiroir", () => {
  it("wires the burger aria-controls to the drawer id and renders the drawer when open", () => {
    const { container } = render(AppChrome, { props: { nav, mobileMenuOpen: true } });
    const burger = container.querySelector(".st-appChrome__burgerTrigger") as HTMLButtonElement;
    const drawer = container.querySelector(".st-appChrome__drawer") as HTMLElement;
    expect(drawer).toBeTruthy();
    expect(burger.getAttribute("aria-expanded")).toBe("true");
    expect(burger.getAttribute("aria-controls")).toBe(drawer.id);
    expect(drawer.querySelectorAll(".st-appChrome__drawerLink").length).toBeGreaterThanOrEqual(3);
  });

  it("does not render the drawer when closed and toggles via callback", async () => {
    const onMobileMenuToggle = vi.fn();
    const { container } = render(AppChrome, { props: { nav, onMobileMenuToggle } });
    expect(container.querySelector(".st-appChrome__drawer")).toBeNull();
    await fireEvent.click(container.querySelector(".st-appChrome__burgerTrigger") as HTMLButtonElement);
    expect(onMobileMenuToggle).toHaveBeenCalledTimes(1);
  });
});

describe("AppChrome — extraSelectors", () => {
  it("renders extraSelectors snippet content in the utility nav", () => {
    const { container } = render(AppChrome, { props: { extraSelectors: snippet("extra-ctrl") } });
    expect(container.querySelector(".st-appChrome__extraSelectors")?.textContent).toContain("extra-ctrl");
  });

  it("does not render extraSelectors div when not provided", () => {
    const { container } = render(AppChrome);
    expect(container.querySelector(".st-appChrome__extraSelectors")).toBeNull();
  });
});

describe("AppChrome — ordre de docs/principles/header-bar.md", () => {
  const safety = { label: "Arrêter tout", name: "Arrêter tout contrôle à distance", onActivate: () => {} };
  const names = (root: ParentNode) =>
    Array.from(root.querySelectorAll("a, button")).map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim());
  const full = {
    nav, themes, theme: "forge", themeLabel: "Thème", colorMode: "auto" as const, githubHref: "https://example.org",
    locale: "fr" as const, localeLabel: "Langue", menuLabel: "Menu", safety,
    extraSelectors: createRawSnippet(() => ({ render: () => "<button>Partager</button>" })),
    identity: createRawSnippet(() => ({ render: () => "<button>PE</button>" })),
  };

  it("places navigation, services, safety, language, then identity", () => {
    const { container } = render(AppChrome, { props: full });
    expect(names(container.querySelector("header")!)).toEqual([
      "Sentropic", "Vues", "Données", "Réglages", "Menu",
      "Partager", "Thème", "Light mode", "GitHub", safety.name, "Langue", "PE",
    ]);
    expect(container.querySelector(".st-appChrome [style]")).toBeNull();
  });

  it("keeps language and identity out of the drawer", () => {
    const { container } = render(AppChrome, { props: { ...full, mobileMenuOpen: true } });
    const drawer = container.querySelector(".st-appChrome__drawer") as HTMLElement;
    expect(drawer.textContent).not.toContain("English");
    expect(drawer.querySelector(".st-appChrome__identity")).toBeNull();
    expect(names(drawer)).toEqual(expect.arrayContaining(["Vues", "Forge", "Dark mode", "GitHub"]));
  });

  it("shows no menu button when the drawer would be empty", () => {
    const { container } = render(AppChrome, { props: { locale: "fr", safety, mobileMenuOpen: true } });
    expect(container.querySelector(".st-appChrome__burgerTrigger, .st-appChrome__drawer")).toBeNull();
  });

  it("renders the safety button: name, label, busy and never disabled", async () => {
    const onActivate = vi.fn();
    const { container } = render(AppChrome, {
      props: { safety: { ...safety, onActivate, busy: true, expanded: false, controls: "review" } },
    });
    const button = container.querySelector(".st-appChrome__safety") as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).toBe(safety.name);
    expect(button.textContent?.trim()).toBe(safety.label);
    expect(button.querySelector("svg")).toBeTruthy();
    expect([button.getAttribute("aria-busy"), button.getAttribute("aria-controls"), button.disabled]).toEqual(["true", "review", false]);
    await fireEvent.click(button);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("acts at once and closes the open menu when safety is tapped", async () => {
    const onActivate = vi.fn();
    const { container } = render(AppChrome, { props: { ...full, safety: { ...safety, onActivate } } });
    await fireEvent.click(container.querySelector(".st-appChrome__localeWrap button") as HTMLButtonElement);
    await fireEvent.click(container.querySelector(".st-appChrome__safety") as HTMLButtonElement);
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".st-appChrome__menu")).toBeNull();
  });

  it("closes a menu or the drawer with Escape and outside, and gives the focus back", async () => {
    const onMobileMenuToggle = vi.fn();
    const { container, rerender } = render(AppChrome, { props: { ...full, onMobileMenuToggle } });
    const language = container.querySelector(".st-appChrome__localeWrap button") as HTMLButtonElement;
    for (const close of [() => fireEvent.keyDown(document.body, { key: "Escape" }), () => fireEvent.click(document.body)]) {
      await fireEvent.click(language);
      expect(container.querySelector(".st-appChrome__menu")).toBeTruthy();
      language.blur();
      await close();
      expect(container.querySelector(".st-appChrome__menu")).toBeNull();
      expect(document.activeElement).toBe(language);
    }
    await rerender({ mobileMenuOpen: true });
    await fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onMobileMenuToggle).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(container.querySelector(".st-appChrome__burgerTrigger"));
  });
});
