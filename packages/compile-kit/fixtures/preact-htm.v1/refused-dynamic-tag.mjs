import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island(props) {
  return html`<div><${props.tag}>hi<//></div>`;
}
