import { createApp } from "vue";
import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import { buildSafetyFloorScene, sceneName } from "./narrow-safety-floor-scenes";

const theme = document.createElement("style");
theme.textContent = compileTheme(sentTechTheme);
document.head.append(theme);
document.body.dataset["stTheme"] = "sent-tech";

createApp(VueFigure as never, buildSafetyFloorScene() as never).mount(document.querySelector("#scene")!);
Object.assign(window, { safetyFloorScene: sceneName, safetyFloorHost: "vue" });
