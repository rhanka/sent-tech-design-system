import { mount } from "svelte";
import "../../../../../themes/css/sent-tech.css";
import Fixture from "./Fixture.svelte";

const query = new URLSearchParams(location.search);
window.submissions = 0;
mount(Fixture, { target: document.getElementById("app"), props: { site: query.get("site"), lang: query.get("lang") } });
window.__fixtureReady = true;
