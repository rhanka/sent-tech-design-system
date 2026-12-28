import { expect } from "vitest";
import { atlasTitles } from "../../test-support/atlasTitles.js";
import { lineBoxHeight } from "../../src/presentation/diagramCardModel.js";

export { atlasTitles };

/** All five hosts leave the full-size font to the theme and position each line explicitly. */
export function expectAtlasTitles(root: Element, props: ReturnType<typeof atlasTitles>) {
  for (const [occurrence, entry] of Object.entries(props.presentation.entities)) {
    const card = root.querySelector(`[data-scene-occurrence="${occurrence}"]`);
    expect(card, occurrence).not.toBeNull();
    const lines = Array.from(card!.querySelectorAll<HTMLElement>(".st-diagramCard-title"));
    expect(lines.map(line => line.textContent).join(" ")).toBe(entry.text.title);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const line of lines) {
      expect(line.style.fontSize).toBe("");
      expect(line.style.lineHeight).toBe(`${lineBoxHeight(32)}px`);
      expect(line.style.height).toBe(line.style.lineHeight);
    }
  }
}
