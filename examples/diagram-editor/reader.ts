import { render } from "svelte/server";
import { cooperation, type Project } from "@sentropic/diagram-canvas/editor";
import Reader from "../../packages/components-svelte/src/lib/diagram-editor/Reader.svelte";

export const renderReader = (project: Project) => render(Reader, { props: { project } }).body;
export const fallback = renderReader(cooperation());
