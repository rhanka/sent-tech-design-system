import { render } from "svelte/server";
import { cooperation } from "@sentropic/diagram-canvas/editor";
import Reader from "../../packages/components-svelte/src/lib/diagram-editor/Reader.svelte";

export const fallback = render(Reader, { props: { project: cooperation() } }).body;
