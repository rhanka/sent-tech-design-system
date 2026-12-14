import { createApp } from "vue";
import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import { buildSafetyFloorScene, safetyFloorSourceTitles, sceneName } from "./narrow-safety-floor-scenes";

const theme = document.createElement("style");
theme.textContent = compileTheme(sentTechTheme);
document.head.append(theme);
document.body.dataset["stTheme"] = "sent-tech";

const scene = buildSafetyFloorScene();
createApp(VueFigure as never, scene as never).mount(document.querySelector("#scene")!);
Object.assign(window, { safetyFloorScene: sceneName, safetyFloorHost: "vue", safetyFloorTitles: safetyFloorSourceTitles(scene) });
