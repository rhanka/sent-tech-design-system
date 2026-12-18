import { mount } from "svelte";
import type { ProposalPort, Snapshot } from "@sentropic/diagram-canvas/edit-bridge";
import { openEditor, tidyRequest } from "./host.js";
import { cooperation } from "./fixture.js";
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
    initial: cooperation(),
    host: openEditor(browserStorage()).editor,
    proposalNote: "Local demo · Tidy this view",
    ask: (state: Snapshot, id: string) => tidyRequest(state, id),
    ready: (port: ProposalPort) => {
      window.cooperation = port;
    },
  },
});
