import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { mount } from "svelte";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { buildSafetyFloorScene, sceneName } from "./narrow-safety-floor-scenes";

const theme = document.createElement("style");
theme.textContent = compileTheme(sentTechTheme);
document.head.append(theme);
document.body.dataset["stTheme"] = "sent-tech";

mount(SvelteFigure as never, { target: document.querySelector("#scene")!, props: buildSafetyFloorScene() as never });
Object.assign(window, { safetyFloorScene: sceneName, safetyFloorHost: "svelte" });
