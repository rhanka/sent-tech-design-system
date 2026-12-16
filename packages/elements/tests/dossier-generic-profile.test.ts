/**
 * The Focus dossier renders `generic@1` from the profile diagram-canvas ships,
 * with two declared additions: the container type is foldable (r7 creates fold
 * groups only for containers) and `link` carries the `strokeStyle` attribute a
 * lowered Mermaid flowchart uses for its dashed stroke. Pinning both here keeps
 * the derivation honest — without it, an edit to the shipped profile could
 * silently drop Focus foldability or the authored stroke.
 */
import { describe, expect, it } from "vitest";

import { focusSceneRegistry } from "../src/focus-diagrams/diagram-layout.js";

describe("Focus generic@1 profile", () => {
  const profile = focusSceneRegistry.get("generic@1");

  it("is served by the Focus registry", () => {
    expect(profile?.id).toBe("generic@1");
    expect(focusSceneRegistry.has("generic@1")).toBe(true);
  });

  it("declares the container type foldable and leaves node unfolded", () => {
    const foldable = profile?.entityTypes.filter((type) => type.container === true).map((type) => type.id);
    expect(foldable).toEqual(["container"]);
    expect(profile?.entityTypes.find((type) => type.id === "node")?.container).toBeUndefined();
  });

  it("keeps the authored strokeStyle attribute on the link relation", () => {
    const link = profile?.relationTypes.find((relation) => relation.id === "link");
    expect(link?.attributes).toContainEqual({ name: "strokeStyle", kind: "text", maxLength: 20 });
  });
});
