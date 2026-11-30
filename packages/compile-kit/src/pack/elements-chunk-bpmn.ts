// Private pack Elements BPMN chunk (L1b preview). Lazy member of the chunk
// closure: the entry imports it only on the first st-bpmn-canvas mount,
// through the stable pack-local mapping. It renders the order-process
// document envelope (process name, flow-element count) into a registered
// placeholder instance and emits typed intents. It defines no custom
// element itself: the tag stays registered exactly once by the entry.

import { dispatchIntent } from "./elements-chunk-core.js";
import type { ElementRuntime } from "./elements-chunk-core.js";
import type { BpmnEnvelope } from "./elements-chunk-core.js";

interface FlowDocument {
  $type?: string;
  id?: string;
  name?: string;
  targetNamespace?: string;
  rootElements?: Array<{
    $type?: string;
    id?: string;
    name?: string;
    flowElements?: unknown[];
  }>;
}

function summarize(document: unknown): { name: string; count: number } {
  const doc = document as FlowDocument | undefined;
  const process = doc?.rootElements?.find((entry) => entry.$type === "bpmn:Process");
  return {
    name: process?.name ?? process?.id ?? "BPMN",
    count: Array.isArray(process?.flowElements) ? (process?.flowElements as unknown[]).length : 0,
  };
}

export function renderBpmn(host: HTMLElement, runtime: ElementRuntime, value: BpmnEnvelope): void {
  const root = host.shadowRoot;
  if (root === null) return;
  const summary = summarize(value.root.document);
  void runtime;
  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.setAttribute("class", "st-bpmn");
  const heading = document.createElement("h2");
  heading.textContent = summary.name;
  const meta = document.createElement("p");
  meta.textContent = `${String(summary.count)} etapes`;
  const button = document.createElement("button");
  button.setAttribute("type", "button");
  button.textContent = "Selectionner le processus";
  button.addEventListener("click", () => {
    dispatchIntent(host, "select", value.root.id, { kind: "bpmn-process", name: summary.name });
  });
  wrap.append(heading, meta, button);
  root.append(wrap);
}
