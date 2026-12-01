import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island() {
  const next = eval("1 + 1");
  return html`<div>${next}<//>`;
}
