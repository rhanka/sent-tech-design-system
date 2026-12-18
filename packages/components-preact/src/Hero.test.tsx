import { signal } from "@preact/signals";
import { cleanup, render, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { Hero } from "./index.js";

afterEach(cleanup);

describe("Hero", () => {
  it("defaults to a full, centered section with a decorative overlay", () => {
    const { container } = render(<Hero title="Architecture IA" />);
    const root = container.querySelector("section.st-hero")!;
    expect(root.className).toBe("st-hero st-hero--full st-hero--align-center");
    const backdrop = root.querySelector(".st-hero__backdrop")!;
    expect(backdrop.getAttribute("aria-hidden")).toBe("true");
    expect(backdrop.querySelector(".st-hero__overlay")).toBeTruthy();
    expect(backdrop.querySelector("img")).toBeNull();
    expect(root.querySelector(".st-container--lg h1.st-hero__title")?.textContent).toBe("Architecture IA");
    expect(root.querySelector(".st-hero__scrollCue")).toBeNull();
    expect(root.hasAttribute("title")).toBe(false);
  });

  it("prioritizes the decorative image and can omit both overlay and intro", () => {
    const { container } = render(<Hero image="/hero.jpg" overlay={false} />);
    const img = container.querySelector("img.st-hero__image")!;
    expect(img.getAttribute("src")).toBe("/hero.jpg");
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(img.getAttribute("fetchpriority")).toBe("high");
    expect(container.querySelector(".st-hero__overlay, .st-hero__intro")).toBeNull();
  });

  it("aligns compact content to start and accepts an h2", () => {
    const { container } = render(
      <Hero size="compact" image="/article.jpg" title="Article" subtitle="Résumé" headingLevel={2} />,
    );
    const root = container.querySelector(".st-hero--compact.st-hero--align-start")!;
    expect(root.querySelector("h2.st-hero__title")?.textContent).toBe("Article");
    expect(root.querySelector("p.st-hero__subtitle")?.textContent).toBe("Résumé");
    expect(root.querySelector("img")!.hasAttribute("fetchpriority")).toBe(false);
  });

  it("orders leading, title and actions before the separate content container", () => {
    const { container } = render(
      <Hero title="T" leading={<a href="/blog">Retour</a>} actions={<button>Contact</button>}>
        <div className="cards">Cards</div>
      </Hero>,
    );
    const intro = container.querySelector(".st-hero__intro")!;
    expect(Array.from(intro.children, (el) => el.className)).toEqual([
      "st-hero__leading", "st-hero__title", "st-hero__actions",
    ]);
    expect(container.querySelector(".st-container--xl .st-hero__content .cards")).toBeTruthy();
    expect(container.textContent).toBe("RetourTContactCards");
  });

  it("renders a decorative cue or a labelled link with a hidden wheel", () => {
    const { container, getByRole, rerender } = render(<Hero scrollCue />);
    expect(container.querySelector("span.st-hero__scrollCue")?.getAttribute("aria-hidden")).toBe("true");
    rerender(<Hero scrollCue scrollCueHref="#services" />);
    expect(getByRole("link", { name: "Faire défiler" }).getAttribute("href")).toBe("#services");
    rerender(<Hero scrollCue scrollCueHref="#services" scrollCueLabel="Voir les services" />);
    const link = getByRole("link", { name: "Voir les services" });
    expect(link.querySelector(".st-hero__scrollCueWheel")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("forwards attributes and honors tag, align and independent widths", () => {
    const { container } = render(
      <Hero as="header" id="top" aria-label="Accueil" class="extra" align="start" title="T" width="sm" contentWidth="md">
        Body
      </Hero>,
    );
    const root = container.querySelector("header#top.st-hero--align-start.extra")!;
    expect(root.getAttribute("aria-label")).toBe("Accueil");
    expect(root.querySelector(".st-container--sm .st-hero__intro")).toBeTruthy();
    expect(root.querySelector(".st-container--md .st-hero__content")).toBeTruthy();
  });

  it("tracks signal changes to the title and overlay", async () => {
    const title = signal("");
    const overlay = signal(true);
    const { container } = render(<Hero title={title} overlay={overlay} />);
    expect(container.querySelector(".st-hero__intro")).toBeNull();
    title.value = "Accueil";
    overlay.value = false;
    await waitFor(() => expect(container.querySelector("h1")?.textContent).toBe("Accueil"));
    expect(container.querySelector(".st-hero__overlay")).toBeNull();
  });
});
