import { h } from "preact";
import htm from "htm";
import "./island.css";

const html = htm.bind(h);

export default function Island() {
  return html`<div><span>styled</span><//>`;
}
