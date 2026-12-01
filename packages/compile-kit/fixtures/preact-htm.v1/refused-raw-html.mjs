import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";

const html = htm.bind(h);
const body = signal("hi");

export default function Island() {
  return html`<div dangerouslySetInnerHTML=${{ __html: body.value }}><//>`;
}
