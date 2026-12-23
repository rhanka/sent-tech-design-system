// Preact leg: the built package and its published stylesheet.
import { h, render } from "preact";
import { DiagramSceneFigure } from "../../../../dist/index.js";
import "../../../../dist/styles.css";
import { props } from "../shared/diagram.js";

render(h(DiagramSceneFigure, props), document.getElementById("root"));
document.documentElement.dataset.ready = "1";
