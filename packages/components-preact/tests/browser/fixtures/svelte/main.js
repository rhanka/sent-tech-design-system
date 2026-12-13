// Svelte leg of the visual-parity check: the BASELINE source
// (packages/components-svelte/src/lib), compiled by the Svelte compiler, so
// the comparison is against the component that defines the design, not against
// a copy of it. Its component CSS ships inside the compiled component, which is
// exactly the mechanism the Preact stylesheet reproduces.
import { mount } from "svelte";
import ListReportPage from "../../../../../components-svelte/src/lib/ListReportPage.svelte";
import ObjectPage from "../../../../../components-svelte/src/lib/ObjectPage.svelte";
import { listReportProps, objectPageProps } from "../shared/props.js";

const screen = new URLSearchParams(location.search).get("screen") ?? "list";
const target = document.getElementById("root");
const component = screen === "object" ? ObjectPage : ListReportPage;
const props = screen === "object" ? objectPageProps : listReportProps;

// `#root` already carries `data-st-theme`, so both legs have the same wrapper
// depth: one div around the screen.
mount(component, { target, props });

document.documentElement.dataset.ready = "1";
