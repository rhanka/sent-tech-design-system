import type { Finding, Rule, RuleContext } from "../types.js";
import { checkHeaderBar } from "../headerBar.js";

export const headerBarRule: Rule = {
  id: "header-bar-order",
  description: "Checks navigation, services, colour mode, language and identity in that order.",
  principle: "docs/principles/header-bar.md HB-1",
  wp7Finding: "Controls after identity or stop and sign-out outside the identity menu",
  severity: "high",
  evaluate({ document }: RuleContext): Finding[] {
    return Array.from(document.querySelectorAll(".st-appChrome"))
      .filter((bar) => !bar.parentElement?.closest(".st-appChrome"))
      .flatMap((bar) => checkHeaderBar(bar))
      .map((finding) => ({ ...finding, ruleId: this.id }));
  }
};
