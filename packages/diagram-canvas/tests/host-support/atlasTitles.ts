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
  const local = (id: string) => root.querySelector<HTMLElement>(`[data-scene-occurrence="occurrence:e.${id}"]`)!;
  const cli = local("cli").querySelector<HTMLElement>(".st-diagramCard")!;
  const tools = local("tools").querySelector<HTMLElement>(".st-diagramCard")!;
  const text = props.presentation.entities["occurrence:e.tools"]!.text;
  expect(local("tools").style.top).toBe(local("cli").style.top);
  expect(local("tools").style.height).toBe(tools.style.height);
  expect(tools.style.height).toBe(cli.style.height);
  expect(tools.style.height).toBe(cli.querySelectorAll(".st-diagramCard-title").length === 2 ? "211px" : "200px");
  const body = tools.querySelectorAll(".st-diagramCard-body .st-diagramCard-line");
  expect(Array.from(body, line => line.textContent).join(" ")).toBe(text.body);
  expect(tools.querySelector(".st-diagramCard-foot .st-diagramCard-rule")).not.toBeNull();
  expect(tools.querySelector(".st-diagramCard-foot .st-diagramCard-footerLine")?.textContent).toBe(text.footer);
}
