// Preact leg of the visual-parity check: the INSTALLED package build
// (packages/components-preact/dist) and its published component stylesheet,
// rendered with the same props as the Svelte fixture beside it.
import { h, render } from "preact";
import { ListReportPage, ObjectPage } from "../../../../dist/index.js";
import "../../../../dist/styles.css";
import { listReportProps, objectPageProps } from "../shared/props.js";

const screen = new URLSearchParams(location.search).get("screen") ?? "list";
const target = document.getElementById("root");

render(
  screen === "object" ? h(ObjectPage, objectPageProps) : h(ListReportPage, listReportProps),
  target,
);

// The harness waits for this instead of a timeout: the tree is committed and
// the stylesheet is applied once the flag is set.
document.documentElement.dataset.ready = "1";
