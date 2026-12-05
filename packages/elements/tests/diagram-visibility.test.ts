import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS,
  DIAGRAM_VISIBILITY_PART_SELECTORS,
  DiagramLinkVisibilityError,
  resolveDiagramVisibilityProfileDir,
} from "../src/focus-diagrams/diagram-visibility.js";

describe("diagram link paint visibility helper (pure contract)", () => {
  it("ships with the desktop and phone viewports the check runs at", () => {
    expect(DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS).toEqual([
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]);
  });

  it("documents the discovery selectors for the DS and Focus-kit diagram anatomy", () => {
    expect(DIAGRAM_VISIBILITY_PART_SELECTORS.shafts).toContain("[data-scene-edge]");
    expect(DIAGRAM_VISIBILITY_PART_SELECTORS.shafts).toContain("g[data-relation-connector] path[data-connector-part='line']");
    expect(DIAGRAM_VISIBILITY_PART_SELECTORS.heads).toContain("[data-connector-part='head']");
    expect(DIAGRAM_VISIBILITY_PART_SELECTORS.heads).toContain("[data-flow-arrow]");
  });

  it("lists every invisible part, per viewport, with its kind", () => {
    const error = new DiagramLinkVisibilityError([
      { viewport: "1280x900", invisible: [] },
      { viewport: "390x844", invisible: ["relation:link.pilot (shaft)", "relation:link.pilot (head)"] },
    ]);
    expect(error.name).toBe("DiagramLinkVisibilityError");
    expect(error.message).not.toContain("1280x900");
    expect(error.message).toBe("Invisible diagram links at 390x844: relation:link.pilot (shaft), relation:link.pilot (head)");
    // The message skips clean viewports; `failures` keeps every report as given.
    expect(error.failures).toHaveLength(2);
    expect(error.failures[0]?.viewport).toBe("1280x900");
    expect(error.failures[1]?.viewport).toBe("390x844");
  });

  it("keeps Chromium profiles out of the OS temporary roots, wherever TMPDIR points", () => {
    expect(() => resolveDiagramVisibilityProfileDir("/tmp/diagram-visibility-profile")).toThrow(/Refusing a diagram-visibility Chromium profile/);
    expect(() => resolveDiagramVisibilityProfileDir("/var/tmp/diagram-visibility-profile")).toThrow(/Refusing/);
    expect(() => resolveDiagramVisibilityProfileDir("/tmpfoo/profile")).not.toThrow();
  });

  it("resolves the profile from the explicit argument, then the DS_DIAGRAM_VISIBILITY_PROFILE override", () => {
    const previous = process.env["DS_DIAGRAM_VISIBILITY_PROFILE"];
    delete process.env["DS_DIAGRAM_VISIBILITY_PROFILE"];
    try {
      expect(resolveDiagramVisibilityProfileDir("/repo/tmp/custom-profile")).toBe("/repo/tmp/custom-profile");
      expect(resolveDiagramVisibilityProfileDir()).toBe(join(process.cwd(), "tmp", "diagram-visibility-profile"));
      process.env["DS_DIAGRAM_VISIBILITY_PROFILE"] = "/repo/tmp/env-profile";
      expect(resolveDiagramVisibilityProfileDir()).toBe("/repo/tmp/env-profile");
    } finally {
      if (previous === undefined) delete process.env["DS_DIAGRAM_VISIBILITY_PROFILE"];
      else process.env["DS_DIAGRAM_VISIBILITY_PROFILE"] = previous;
    }
  });
});
