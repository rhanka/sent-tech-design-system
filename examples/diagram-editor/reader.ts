import { render } from "svelte/server";
import { cooperation, type EditorBinding, type Project } from "@sentropic/diagram-canvas/editor";
import DiagramEditor from "../../packages/components-svelte/src/lib/diagram-editor/DiagramEditor.svelte";
import Reader from "../../packages/components-svelte/src/lib/diagram-editor/Reader.svelte";

export const renderReader = (project: Project) => render(Reader, { props: { project } }).body;
export const renderEditor = (binding: EditorBinding) => render(DiagramEditor, { props: { binding } }).body;
export const fallback = renderReader(cooperation());
