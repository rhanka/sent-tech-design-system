import { mount } from "svelte";
import ParentApp from "./ParentApp.svelte";

mount(ParentApp, { target: document.getElementById("app")! });
