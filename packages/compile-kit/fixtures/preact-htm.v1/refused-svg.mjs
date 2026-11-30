import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island() {
  return html`<div><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /><//></svg></div>`;
}
