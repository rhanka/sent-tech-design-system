import type { Finding, Rule, RuleContext } from "../types.js";
import { checkHeaderBar } from "../headerBar.js";

export const headerBarRule: Rule = {
  id: "header-bar-order",
  description: "Flags an AppChrome whose controls leave the order: navigation, services, safety, language, identity.",
  principle: "docs/principles/header-bar.md HB-1",
  wp7Finding: "Owner picture of the Remote header, 23 December 2026: controls right of the language, sign-out outside identity",
  severity: "high",
  evaluate({ document }: RuleContext): Finding[] {
    return Array.from(document.querySelectorAll(".st-appChrome"))
      .filter((bar) => !bar.parentElement?.closest(".st-appChrome"))
      .flatMap((bar) => checkHeaderBar(bar))
      .map((finding) => ({ ...finding, ruleId: this.id }));
  }
};
