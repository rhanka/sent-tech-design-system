import { fireEvent, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import LabelledIconButton from "./LabelledIconButton.svelte";
import { ICONS, ICON_NAMES, type IconName } from "./icons.js";
// The catalogue maps to the package's own glyph components, so the identity
// witnesses below compare against that same barrel.
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Eye,
  EyeOff,
  Layers,
  MessageSquare,
  MessageSquarePlus,
  PanelRight,
  Send,
  Settings,
  Share2,
  Target,
  X
} from "./lucide/index.js";

// W-1.0 — CA-L1 fold-in witnesses (AS-1 performs the fold-in: the eight
// pre-existing icon mappings are unchanged and `comment` is added, plus
// `circle-dashed`, ten names total). Sentinel strings are non-real so nothing is
// hard-coded in the component. The three additive props (pressed /
// ariaKeyshortcuts / tooltipContent) are recorded as a CA-L1 amendment.

const SENTINEL = "SENTINEL";
const LABEL = `${SENTINEL}-LABEL`;
const TOOLTIP = `${SENTINEL}-TOOLTIP-CONTENT`;
// Non-real but WAI-ARIA-grammar-valid sentinel (Alt+Shift+Z).
const SHORTCUTS = "Alt+Shift+Z";

const PRE_EXISTING: Array<[IconName, unknown]> = [
  ["settings", Settings],
  ["eye", Eye],
  ["eye-off", EyeOff],
  ["layers", Layers],
  ["target", Target],
  ["close", X],
  ["chevron-down", ChevronDown],
  ["chevron-right", ChevronRight],
  ["comment", MessageSquare],
  ["circle-dashed", CircleDashed]
];

describe("W-1.0 LabelledIconButton (CA-L1 fold-in)", () => {
  it("the icon catalogue keeps the eight pre-existing mappings and adds comment -> MessageSquare and circle-dashed -> CircleDashed", () => {
    // Ten catalogue names, then the 62-name site marketing set, 10 UI action
    // icons, 4 comment icons and the diagram reader and editor controls.
    expect(ICON_NAMES.slice(86)).toEqual([
      "plus", "list", "undo-2", "redo-2", "save", "pencil", "shapes",
      "arrow-right", "arrow-up", "arrow-down", "move", "chevron-up",
      "zoom-out", "zoom-in", "scan", "maximize-2", "fold-vertical", "unfold-vertical",
    ]);
    expect(ICON_NAMES.slice(0, 10)).toContain("comment");
    for (const [name, glyph] of PRE_EXISTING) {
      expect(ICONS[name], `mapping for "${name}" changed`).toBe(glyph);
    }
    expect(ICON_NAMES).toContain("comment");
    expect(ICONS.comment).toBe(MessageSquare);
    expect(ICON_NAMES).toContain("circle-dashed");
    expect(ICONS["circle-dashed"]).toBe(CircleDashed);
  });

  it("H01c: the catalogue adds the share action icon mapping share -> Share2", () => {
    expect(ICON_NAMES).toContain("share");
    expect(ICONS.share).toBe(Share2);
    // The ten CA-L1/site-marketing witnesses stay untouched.
    for (const [name, glyph] of PRE_EXISTING) {
      expect(ICONS[name], `mapping for "${name}" changed`).toBe(glyph);
    }
  });

  it("the catalogue adds the four icons of the comment surfaces", () => {
    expect(ICONS.check).toBe(Check);
    expect(ICONS["comment-add"]).toBe(MessageSquarePlus);
    expect(ICONS["panel-right"]).toBe(PanelRight);
    expect(ICONS.send).toBe(Send);
  });

  it("renders exactly one button whose accessible name is exactly the label", () => {
    const { container } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment" } });
    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole("button", { name: LABEL })).toBe(buttons[0]);
    // no visible text node beside the glyph: the label lives in the
    // accessibility/tooltip layer only
    expect(buttons[0].textContent?.trim()).toBe("");
  });

  it("tooltip content defaults to the label; tooltipContent overrides it while the accessible name stays label", async () => {
    const { container, unmount } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment" } });
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe(LABEL);
    // focus reveals the tooltip content (real :focus-within visibility is the
    // browser row; jsdom asserts the content the focus path renders)
    const button = container.querySelector("button") as HTMLButtonElement;
    await fireEvent.focus(button);
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe(LABEL);
    unmount();

    const { container: c2 } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", tooltipContent: TOOLTIP }
    });
    expect(c2.querySelector('[role="tooltip"]')?.textContent).toBe(TOOLTIP);
    expect(screen.getByRole("button", { name: LABEL })).toBeTruthy();
  });

  it("the glyph is decorative (aria-hidden) inside the button", () => {
    const { container } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment" } });
    const svg = container.querySelector("button svg");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("forwards disabled / variant / size to the IconButton", () => {
    const { container } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", disabled: true, variant: "danger", size: "sm" }
    });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.className).toContain("st-iconButton--danger");
    expect(button.className).toContain("st-iconButton--sm");
  });

  it("CA-L1 amendment: pressed -> aria-pressed and ariaKeyshortcuts -> aria-keyshortcuts verbatim", () => {
    const { container } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", pressed: true, ariaKeyshortcuts: SHORTCUTS }
    });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.getAttribute("aria-keyshortcuts")).toBe(SHORTCUTS);
  });

  it("omits aria-keyshortcuts when the amendment prop is not set", () => {
    const { container } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment", pressed: false } });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("click fires onclick exactly once", async () => {
    const onclick = vi.fn();
    const { container } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment", onclick } });
    await fireEvent.click(container.querySelector("button") as HTMLButtonElement);
    expect(onclick).toHaveBeenCalledTimes(1);
  });

  it("falls back to label when tooltipContent is empty or whitespace-only", () => {
    const { container, unmount } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", tooltipContent: "" }
    });
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe(LABEL);
    unmount();

    const { container: c2 } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", tooltipContent: "   " }
    });
    expect(c2.querySelector('[role="tooltip"]')?.textContent).toBe(LABEL);
  });

  it("warns in dev when label is empty or whitespace-only", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { unmount } = render(LabelledIconButton, { props: { label: "", icon: "comment" } });
      expect(warn).toHaveBeenCalled();
      unmount();

      warn.mockClear();
      render(LabelledIconButton, { props: { label: "   ", icon: "comment" } });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("H01b: forwards expanded / controls / haspopup and renders the badge after the icon", () => {
    const { container, unmount } = render(LabelledIconButton, {
      props: {
        label: LABEL,
        icon: "comment",
        expanded: true,
        controls: "comments-panel",
        haspopup: "dialog",
        badge: createRawSnippet(() => ({ render: () => "<span>3</span>" }))
      }
    });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-controls")).toBe("comments-panel");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    // The badge snippet renders inside the button, after the icon svg.
    const children = Array.from(button.children);
    expect(children[0].tagName.toLowerCase()).toBe("svg");
    expect(children[1]?.tagName.toLowerCase()).toBe("span");
    expect(children[1]?.textContent).toBe("3");
    unmount();

    const { container: closed } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", expanded: false }
    });
    expect(
      (closed.querySelector("button") as HTMLButtonElement).getAttribute("aria-expanded")
    ).toBe("false");
  });

  it("H01b: forwards iconSize and iconStrokeWidth to the Icon", () => {
    const { container } = render(LabelledIconButton, {
      props: { label: LABEL, icon: "comment", iconSize: 20, iconStrokeWidth: 1.75 }
    });
    const svg = container.querySelector("button svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("20");
    expect(svg.getAttribute("height")).toBe("20");
    expect(svg.getAttribute("stroke-width")).toBe("1.75");
  });

  it("H01b: without the new props the DOM equals the origin/main default render", () => {
    const { container } = render(LabelledIconButton, { props: { label: LABEL, icon: "comment" } });
    const button = container.querySelector("button") as HTMLButtonElement;
    // Structure: tooltip wrapper > trigger span > button > one svg; tooltip
    // content span with the label. Nothing else, exactly as before H01b.
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild?.classList.contains("st-tooltip")).toBe(true);
    expect(container.querySelectorAll(".st-tooltip__trigger").length).toBe(1);
    expect(container.querySelectorAll("button").length).toBe(1);
    expect(button.className).toContain("st-iconButton");
    expect(button.className).toContain("st-iconButton--md");
    expect(button.className).toContain("st-iconButton--ghost");
    expect(button.children).toHaveLength(1);
    expect(button.children[0].tagName.toLowerCase()).toBe("svg");
    expect(button.getAttribute("aria-label")).toBe(LABEL);
    expect(button.hasAttribute("aria-expanded")).toBe(false);
    expect(button.hasAttribute("aria-controls")).toBe(false);
    expect(button.hasAttribute("aria-haspopup")).toBe(false);
    expect(container.querySelectorAll('[role="tooltip"]')).toHaveLength(1);
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe(LABEL);
  });
});
