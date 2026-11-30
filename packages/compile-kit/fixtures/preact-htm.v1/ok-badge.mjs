import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { Badge } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const count = signal(0);

export default function Island() {
  return html`<div><span>Badge</span><${Badge} tone="info">${count.value}<//></div>`;
}
