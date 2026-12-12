// Group 1 of the Pages reader header (ROWS-r2 §5): the design-system
// primitives the header composes — Icon, Tooltip, OverflowMenu, AppHeader,
// IdentityMenu — and the exported ReaderHeader API contract. One file per
// §2; each case maps to a §8.1 gate (G1-03, G1-04, G1-06, G1-07, G1-08 and
// the H07 type witness).
import { fireEvent, render } from "@testing-library/svelte";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compile } from "svelte/compiler";
import { describe, expect, it, vi } from "vitest";
import { Globe } from "@lucide/svelte";
import { createRawSnippet, tick } from "svelte";
import AppHeader from "./lib/AppHeader.svelte";
import Icon from "./lib/Icon.svelte";
import IdentityMenu from "./lib/IdentityMenu.svelte";
import OverflowMenu from "./lib/OverflowMenu.svelte";
import Tooltip from "./lib/Tooltip.svelte";
import type {
  ReaderHeaderAction,
  ReaderHeaderActionRequest,
  ReaderHeaderCommentCount,
  ReaderHeaderLabels,
  ReaderHeaderProps
} from "./lib/ReaderHeader.svelte";

function stubRect(el: Element, rect: Partial<DOMRect>) {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
    ...rect
  } as DOMRect);
}

describe("ReaderHeader primitives (Group 1)", () => {
  it("G1-08: Icon name=\"share\" renders an svg", () => {
    const { container } = render(Icon, { props: { name: "share" } });
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
    expect(svg?.classList.contains("st-icon")).toBe(true);
    // The glyph is decorative by default, like every header control icon.
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("G1-03: Tooltip suppressed renders no role=\"tooltip\" content", () => {
    const { container } = render(Tooltip, {
      props: { content: "Partager", placement: "bottom", suppressed: true }
    });
    expect(container.querySelectorAll('[role="tooltip"]')).toHaveLength(0);
    expect(container.querySelector(".st-tooltip__trigger")).toBeTruthy();
    expect(container.querySelector(".st-tooltip__content")).toBeNull();
  });

  it("G1-03: without the new props the Tooltip DOM equals the origin/main default render", () => {
    const { container } = render(Tooltip, { props: { content: "Partager" } });
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.classList.contains("st-tooltip")).toBe(true);
    expect(wrapper.classList.contains("st-tooltip--top")).toBe(true);
    expect(wrapper.children).toHaveLength(2);
    expect(wrapper.children[0].classList.contains("st-tooltip__trigger")).toBe(true);
    const contentEl = wrapper.children[1] as HTMLElement;
    expect(contentEl.classList.contains("st-tooltip__content")).toBe(true);
    expect(contentEl.getAttribute("role")).toBe("tooltip");
    expect(contentEl.textContent).toBe("Partager");
    // No clamp shift and no leftover inline styling on the default render.
    expect(contentEl.style.getPropertyValue("--st-tooltip-clampShift")).toBe("");
  });

  it("G1-03: clamp shifts the shown content at least 0.5rem inside the viewport on both sides", async () => {
    const { container } = render(Tooltip, {
      props: { content: "Partager", placement: "bottom", clamp: true }
    });
    const wrapper = container.firstElementChild as HTMLElement;
    const contentEl = container.querySelector('[role="tooltip"]') as HTMLElement;
    // jsdom does no layout: documentElement.clientWidth reads 0 there, so
    // pin the viewport width the clamp math runs against.
    const viewportWidth = 1024;
    const clientWidthSpy = vi
      .spyOn(document.documentElement, "clientWidth", "get")
      .mockReturnValue(viewportWidth);

    // Left edge 20px past the viewport: shift right by 28px (0.5rem + 20).
    stubRect(contentEl, { left: -20, right: 30, width: 50 });
    await fireEvent.pointerEnter(wrapper);
    expect(contentEl.style.getPropertyValue("--st-tooltip-clampShift")).toBe("28px");

    // Right edge 40px past the viewport: shift left by the missing distance.
    stubRect(contentEl, { left: viewportWidth + 10, right: viewportWidth + 60, width: 50 });
    await fireEvent.pointerEnter(wrapper);
    expect(contentEl.style.getPropertyValue("--st-tooltip-clampShift")).toBe(
      `${viewportWidth - 8 - (viewportWidth + 60)}px`
    );

    // Fully inside: no shift property at all.
    stubRect(contentEl, { left: 100, right: 150, width: 50 });
    await fireEvent.pointerEnter(wrapper);
    expect(contentEl.style.getPropertyValue("--st-tooltip-clampShift")).toBe("");
    clientWidthSpy.mockRestore();
  });

  it("G1-04: OverflowMenu without presentation keeps the origin/main DOM and classes", async () => {
    const { container } = render(OverflowMenu, {
      props: { triggerLabel: "Row actions", items: [{ label: "Edit", value: "edit" }] }
    });
    const host = container.firstElementChild as HTMLElement;
    expect(host.className).toMatch(/^st-overflowMenu st-overflowMenu--bottom-end(\s|$)/);
    expect(host.classList.contains("st-overflowMenu--header")).toBe(false);
    const trigger = host.querySelector("button") as HTMLButtonElement;
    expect(trigger.classList.contains("st-overflowMenu__trigger")).toBe(true);
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-label")).toBe("Row actions");
    // Closed: aria-controls stays omitted (undefined, origin/main behaviour).
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    const svg = trigger.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("18");
    expect(svg.getAttribute("stroke-width")).toBe("2.25");

    // Open: the panel keeps the origin/main inline anchoring bytes.
    await fireEvent.click(trigger);
    await tick();
    const list = host.querySelector('[role="menu"]') as HTMLElement;
    expect(list.classList.contains("st-overflowMenu__list")).toBe(true);
    // Byte-identity of the origin/main inline anchoring (H04 keeps this
    // exactly when no shift is needed; jsdom re-serializes the style
    // attribute through the CSSOM, so the source `right: 0` reads `0px`).
    expect(list.getAttribute("style")).toMatch(
      /^position: absolute; right: 0px; top: calc\(100% \+ var\(--st-spacing-1, 0\.25rem\)\); z-index: var\(--st-component-popover-zIndex, 80\);/
    );
    expect(list.getAttribute("style")).toContain("max-height: var(--st-menu-maxHeight, calc(100vh - 2rem));");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(list.id);
  });

  it("G1-04: header presentation renders the header classes, trigger glyph and panel sizing", async () => {
    const overflowCss =
      compile(readFileSync(resolve("src/lib/OverflowMenu.svelte"), "utf8"), {
        css: "external",
        filename: "OverflowMenu.svelte"
      }).css?.code ?? "";
    const triggerMatch = overflowCss.match(
      /\.st-overflowMenu--header[^{]*\.st-overflowMenu__trigger[^{]*\{([^}]*)\}/
    );
    expect(triggerMatch).toBeTruthy();
    expect(triggerMatch![1]).toMatch(/height:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/);
    expect(triggerMatch![1]).toMatch(/width:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/);
    expect(overflowCss).toMatch(/\.st-overflowMenu--header\s+\.st-overflowMenu__item\s*\{[^}]*min-height:\s*2\.75rem/);
    expect(overflowCss).toMatch(/\.st-overflowMenu--header\s+\.st-overflowMenu__list\s*\{[^}]*min-width:\s*14rem/);

    const { container } = render(OverflowMenu, {
      props: {
        presentation: "header",
        triggerLabel: "Plus d'actions",
        items: [{ label: "Supprimer", value: "delete", danger: true }]
      }
    });
    const host = container.firstElementChild as HTMLElement;
    expect(host.classList.contains("st-overflowMenu--header")).toBe(true);
    const trigger = host.querySelector("button") as HTMLButtonElement;
    const svg = trigger.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("20");
    expect(svg.getAttribute("stroke-width")).toBe("1.75");
    // Header only: the class is absent on the default presentation.
    const { container: defaultContainer } = render(OverflowMenu, {
      props: { triggerLabel: "Row actions", items: [{ label: "Edit", value: "edit" }] }
    });
    expect(
      (defaultContainer.firstElementChild as HTMLElement).classList.contains("st-overflowMenu--header")
    ).toBe(false);
  });

  it("H03: triggerIcon replaces the default « … » glyph", () => {
    const { container } = render(OverflowMenu, {
      props: {
        triggerLabel: "Langue",
        triggerIcon: Globe,
        items: [{ label: "English", value: "en" }]
      }
    });
    const trigger = container.querySelector("button") as HTMLButtonElement;
    const svg = trigger.querySelector("svg") as SVGSVGElement;
    expect(svg).toBeTruthy();
    // The globe glyph carries a circle; the ellipsis does not.
    expect(svg.querySelector("circle")).toBeTruthy();
  });

  it("H04: header mode corrects the panel anchor when it sticks out of the viewport", async () => {
    const rect = (overrides: Partial<DOMRect>): DOMRect =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        toJSON: () => ({}),
        ...overrides
      }) as DOMRect;
    // jsdom has no layout, and the clamp measures right after open: stub the
    // prototype so the freshly mounted list reports the overflowing rect.
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(rect({ left: -20, right: 30, width: 50 }));
    try {
      const { container } = render(OverflowMenu, {
        props: {
          presentation: "header",
          triggerLabel: "Actions",
          items: [{ label: "Edit", value: "edit" }]
        }
      });
      const trigger = container.querySelector("button") as HTMLButtonElement;
      await fireEvent.click(trigger);
      await tick();
      let list = container.querySelector('[role="menu"]') as HTMLElement;
      // Left edge 20px out: the bottom-end anchor moves right by 0.5rem + 20.
      expect(list.getAttribute("style")).toContain("right: -28px;");

      // Reopen measures the natural position again: the shift must not
      // accumulate across closes.
      await fireEvent.click(trigger);
      await fireEvent.click(trigger);
      await tick();
      list = container.querySelector('[role="menu"]') as HTMLElement;
      expect(list.getAttribute("style")).toContain("right: -28px;");

      // Right edge 40px past the viewport: a bottom-start anchor moves left
      // by the missing distance (1024 - 8 - 1064 = -48).
      rectSpy.mockReturnValue(rect({ left: 1014, right: 1064, width: 50 }));
      const { container: startContainer } = render(OverflowMenu, {
        props: {
          presentation: "header",
          placement: "bottom-start",
          triggerLabel: "Actions",
          items: [{ label: "Edit", value: "edit" }]
        }
      });
      const startTrigger = startContainer.querySelector("button") as HTMLButtonElement;
      await fireEvent.click(startTrigger);
      await tick();
      const startList = startContainer.querySelector('[role="menu"]') as HTMLElement;
      expect(startList.getAttribute("style")).toContain("left: -48px;");
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("G1-06: AppHeader default layout renders the origin/main DOM", () => {
    const nav = createRawSnippet(() => ({ render: () => "<a href=\"/docs\">Docs</a>" }));
    const actions = createRawSnippet(() => ({ render: () => "<button type=\"button\">Fr</button>" }));
    const drawer = createRawSnippet(() => ({ render: () => "<p>Tiroir</p>" }));
    const { container } = render(AppHeader, {
      props: {
        brandName: "Sentropic",
        productName: "Pages",
        logoSrc: "/logo.svg",
        nav,
        actions
      }
    });
    const header = container.firstElementChild as HTMLElement;
    expect(header.tagName).toBe("HEADER");
    expect(header.classList.contains("st-appHeader")).toBe(true);
    const bar = header.firstElementChild as HTMLElement;
    expect(bar.classList.contains("st-appHeader__bar")).toBe(true);
    // The reader classes stay absent on the default layout.
    expect(bar.classList.contains("st-appHeader__bar--reader")).toBe(false);
    expect(bar.querySelector(".st-appHeader__readerContent")).toBeNull();
    // brandMode defaults to "icon": the mark without the name copy.
    const brand = bar.querySelector("a.st-appHeader__brand") as HTMLElement;
    expect(brand.querySelector(".st-appHeader__brandMark")).toBeTruthy();
    expect(brand.querySelector(".st-appHeader__brandName")).toBeNull();
    const navEl = bar.querySelector("nav");
    expect(navEl?.getAttribute("aria-label")).toBe("Primary");
    expect(navEl?.querySelector("a")?.textContent).toBe("Docs");
    const actionsEl = bar.querySelector(".st-appHeader__actions") as HTMLElement;
    expect(actionsEl.querySelector("button")?.textContent).toBe("Fr");
    expect(container.querySelectorAll("aside")).toHaveLength(0);

    // Compact keeps the burger + drawer shape of origin/main.
    const { container: compactContainer } = render(AppHeader, {
      props: { compact: true, menuOpen: true, brandName: "Sentropic", drawer }
    });
    const compactBar = (compactContainer.firstElementChild as HTMLElement)
      .firstElementChild as HTMLElement;
    expect(compactBar.querySelector("nav")).toBeNull();
    const burger = compactBar.querySelector(
      "button.st-appHeader__burgerButton"
    ) as HTMLElement;
    expect(burger.getAttribute("aria-expanded")).toBe("true");
    expect(compactContainer.querySelectorAll(".st-appHeader__scrim")).toHaveLength(1);
    const aside = compactContainer.querySelector("aside.st-appHeader__drawer") as HTMLElement;
    expect(aside.textContent).toContain("Tiroir");
  });

  it("G1-06: reader layout drops the nav and burger for brand, content, actions", () => {
    const css =
      compile(readFileSync(resolve("src/lib/AppHeader.svelte"), "utf8"), {
        css: "external",
        filename: "AppHeader.svelte"
      }).css?.code ?? "";
    // The reader grid survives Svelte's scoped-CSS pruning.
    expect(css).toMatch(
      /\.st-appHeader__bar--reader(?![\w-])[^{]*\{[^}]*grid-template-columns:\s*auto minmax\(0, 1fr\) auto/
    );
    expect(css).toMatch(
      /\.st-appHeader__bar--readerCentered[^{]*\{[^}]*grid-template-columns:\s*minmax\(23\.75rem, 1fr\) minmax\(0, 35rem\) minmax\(23\.75rem, 1fr\)/
    );
    expect(css).toMatch(
      /\.st-appHeader__bar--readerMedium[^{]*\.st-appHeader__bar--readerWide[^{]*\{[^}]*--st-component-appHeader-height:\s*4rem/
    );
    expect(css).toMatch(
      /\.st-appHeader__readerContent[^{]*\{[^}]*min-width:\s*0/
    );

    const readerContent = createRawSnippet(() => ({
      render: () => "<p>Titre du document</p>"
    }));
    const actions = createRawSnippet(() => ({
      render: () => "<button type=\"button\">Fr</button>"
    }));
    const { container } = render(AppHeader, {
      props: {
        layout: "reader",
        brandName: "Sentropic",
        productName: "Pages",
        readerContent,
        actions
      }
    });
    const bar = (container.firstElementChild as HTMLElement).firstElementChild as HTMLElement;
    expect(bar.classList.contains("st-appHeader__bar--reader")).toBe(true);
    expect(bar.classList.contains("st-appHeader__bar--readerCompact")).toBe(true);
    expect(bar.querySelector("nav")).toBeNull();
    expect(bar.querySelector(".st-appHeader__burger")).toBeNull();
    // readerProfile "compact" forces the icon brand mode.
    const brand = bar.querySelector(".st-appHeader__brand") as HTMLElement;
    expect(brand.querySelector(".st-appHeader__brandIconWrap")).toBeTruthy();
    expect(brand.querySelector(".st-appHeader__brandName")).toBeNull();
    // Order: brand, then the reader content zone, then the actions.
    const zones = Array.from(bar.children);
    expect(zones).toHaveLength(3);
    expect(zones[0].classList.contains("st-appHeader__brand")).toBe(true);
    expect(zones[1].classList.contains("st-appHeader__readerContent")).toBe(true);
    expect(zones[1].textContent).toContain("Titre du document");
    expect(zones[2].classList.contains("st-appHeader__actions")).toBe(true);
    // The drawer never renders in the reader layout.
    expect(container.querySelectorAll("aside")).toHaveLength(0);

    // medium and wide keep their profile classes; wide+centered centers.
    const wide = render(AppHeader, {
      props: {
        layout: "reader",
        readerProfile: "wide",
        readerCentered: true,
        brandName: "Sentropic",
        productName: "Pages",
        readerContent,
        actions
      }
    });
    let profileBar = (wide.container.firstElementChild as HTMLElement)
      .firstElementChild as HTMLElement;
    expect(profileBar.classList.contains("st-appHeader__bar--readerWide")).toBe(true);
    expect(profileBar.classList.contains("st-appHeader__bar--readerCentered")).toBe(true);
    // Wide forces the full brand mode (§4.2).
    expect(profileBar.querySelector(".st-appHeader__brandName")?.textContent).toBe("Sentropic");

    const medium = render(AppHeader, {
      props: {
        layout: "reader",
        readerProfile: "medium",
        brandName: "Sentropic",
        productName: "Pages",
        readerContent,
        actions
      }
    });
    profileBar = (medium.container.firstElementChild as HTMLElement)
      .firstElementChild as HTMLElement;
    expect(profileBar.classList.contains("st-appHeader__bar--readerMedium")).toBe(true);
    expect(profileBar.classList.contains("st-appHeader__bar--readerCentered")).toBe(false);
  });

  it("H07: the ReaderHeader type contract compiles", () => {
    const labels: ReaderHeaderLabels = {
      comments: "Commentaires",
      commentsLoading: "Chargement des commentaires",
      commentsNone: "Aucun commentaire",
      commentsCount: (count) => `${count} commentaires`,
      share: "Partager",
      copyLink: "Copier le lien",
      openStandalone: "Ouvrir seul",
      versions: "Versions",
      delete: "Supprimer",
      more: "Plus d'actions",
      actionsMenu: "Actions du document",
      language: (name) => `Langue : ${name}`,
      languageMenu: "Choisir la langue",
      login: "Se connecter",
      logout: "Se déconnecter"
    };
    const props: ReaderHeaderProps = {
      brand: { name: "Sentropic", product: "Pages", href: "/", label: "Sentropic Pages" },
      title: "Rapport annuel",
      actions: {
        comments: "enabled",
        share: "enabled",
        copyLink: "enabled",
        openStandalone: "hidden",
        versions: "disabled",
        delete: "enabled"
      },
      versionsMode: "publish",
      openThreadCount: 3,
      commentsOpen: false,
      commentsPanelId: "comments-panel",
      language: {
        locale: "fr",
        options: [{ value: "fr", label: "Français" }],
        onChange: () => {}
      },
      identity: { user: null, isAuthenticated: false },
      labels,
      onAction: () => {}
    };
    const request: ReaderHeaderActionRequest = {
      action: "share",
      source: "overflow",
      restoreFocus: () => false
    };
    const count: ReaderHeaderCommentCount = "unavailable";
    const action: ReaderHeaderAction = "comments";
    // Runtime witnesses for the values the contract carries.
    expect(props.actions[action]).toBe("enabled");
    expect(props.openThreadCount).toBe(3);
    expect(request.source).toBe("overflow");
    expect(count).toBe("unavailable");
    expect(labels.commentsCount(12)).toBe("12 commentaires");
  });

  it("G1-07: IdentityMenu compact size=\"touch\" carries the touch class on both triggers", () => {
    const css = compile(readFileSync(resolve("src/lib/IdentityMenu.svelte"), "utf8"), {
      css: "external",
      filename: "IdentityMenu.svelte"
    }).css?.code ?? "";
    // The 2.75rem rules survive Svelte's scoped-CSS pruning.
    expect(css).toMatch(
      /\.st-identityMenu--touch[^{]*\.st-identityMenu__trigger[^{]*\{[^}]*height:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/
    );
    expect(css).toMatch(
      /\.st-identityMenu__loginCompact[^{]*\.st-identityMenu--touch[^{]*\{[^}]*width:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/
    );

    // Signed-in: the compact avatar trigger.
    const signed = render(IdentityMenu, {
      props: {
        user: { displayName: "Fabien Antoine" },
        isAuthenticated: true,
        compact: true,
        size: "touch"
      }
    });
    const signedHost = signed.container.firstElementChild as HTMLElement;
    expect(signedHost.classList.contains("st-identityMenu--touch")).toBe(true);
    expect(signedHost.querySelector(".st-identityMenu__trigger")).toBeTruthy();

    // Anonymous: the compact login button is its own root and carries the
    // touch class directly.
    const anon = render(IdentityMenu, {
      props: { isAuthenticated: false, compact: true, size: "touch", loginLabel: "Se connecter" }
    });
    const anonHost = anon.container.firstElementChild as HTMLElement;
    expect(anonHost.classList.contains("st-identityMenu__loginCompact")).toBe(true);
    expect(anonHost.classList.contains("st-identityMenu--touch")).toBe(true);

    // Default unchanged: no touch class, and touch alone does nothing.
    const plain = render(IdentityMenu, {
      props: { user: { displayName: "Fabien Antoine" }, isAuthenticated: true, compact: true }
    });
    const plainHost = plain.container.firstElementChild as HTMLElement;
    expect(plainHost.classList.contains("st-identityMenu--touch")).toBe(false);
    expect(plainHost.classList.contains("st-identityMenu--compact")).toBe(true);
    const touchNoCompact = render(IdentityMenu, {
      props: { user: { displayName: "Fabien Antoine" }, isAuthenticated: true, size: "touch" }
    });
    expect(
      (touchNoCompact.container.firstElementChild as HTMLElement).classList.contains(
        "st-identityMenu--touch"
      )
    ).toBe(false);
    const full = render(IdentityMenu, {
      props: { user: { displayName: "Fabien Antoine" }, isAuthenticated: true }
    });
    const fullHost = full.container.firstElementChild as HTMLElement;
    expect(fullHost.classList.contains("st-identityMenu--touch")).toBe(false);
    expect(fullHost.classList.contains("st-identityMenu--compact")).toBe(false);
  });
});

