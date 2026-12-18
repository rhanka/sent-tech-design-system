import { h, render } from "preact";
import { sentTechTheme } from "@sentropic/design-system-themes";
import baseCss from "@sentropic/design-system-themes/styles/base.css?inline";
import { Alert, AppShell, Hero, ThemeProvider } from "../../../../dist/index.js";
import "../../../../dist/styles.css";

render(
  h(ThemeProvider, { theme: sentTechTheme },
    h(AppShell, { variant: "site" }, [
      h(Hero, { title: "Hero title", subtitle: "Hero subtitle" }),
      h(Alert, { title: "Alert title", message: "Alert message" }),
    ])
  ),
  document.getElementById("root")
);

window.applyBaseStylesheet = () => {
  const style = document.createElement("style");
  style.textContent = baseCss;
  document.head.append(style);
};
