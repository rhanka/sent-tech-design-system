import { h } from "preact";
import htm from "htm";
import { helper } from "./helper.mjs";

const html = htm.bind(h);

export default function Island() {
  return html`<div>${helper}<//>`;
}
