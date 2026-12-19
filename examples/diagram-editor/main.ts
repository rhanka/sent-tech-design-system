import { mount } from "svelte";
import { tidyRequest, type ProposalPort } from "@sentropic/diagram-canvas/editor";
import { DiagramEditor } from "../../packages/components-svelte/src/lib/diagram-editor/index.js";
import { browserStorage } from "./storage.js";

declare global {
  interface Window {
    cooperation?: ProposalPort;
  }
}

const target = document.getElementById("app")!;
target.replaceChildren();
mount(DiagramEditor, {
  target,
  props: {
    storage: browserStorage(),
    proposalNote: "Local demo · Tidy this view",
    ask: (state, id) => tidyRequest(state, id),
    ready: (port) => {
      window.cooperation = port;
    },
  },
});
