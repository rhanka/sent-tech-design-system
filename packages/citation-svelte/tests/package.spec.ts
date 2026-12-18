import { readFileSync } from "node:fs";
import { mount, unmount, type ComponentProps } from "svelte";
import { expect, expectTypeOf, it, vi } from "vitest";
import type * as Core from "@sentropic/design-system-citation-core";
import { getPdfjs, renderSourceHtml, setPdfWorkerSrc } from "@sentropic/design-system-citation-svelte";
import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";
import type Markdown from "@sentropic/design-system-citation-svelte/bodies/MarkdownBody.svelte";
import type Pdf from "@sentropic/design-system-citation-svelte/bodies/PdfBody.svelte";

it("exports the core props for the frame and each body", () => {
  expectTypeOf<ComponentProps<typeof Viewer>>().toEqualTypeOf<Core.CitedSourceViewerProps>();
  expectTypeOf<ComponentProps<typeof Markdown>>().toEqualTypeOf<Core.CitedSourceBodyProps<Core.TextSourcePayload>>();
  expectTypeOf<ComponentProps<typeof Pdf>>().toEqualTypeOf<Core.CitedSourceBodyProps<Core.PdfSourcePayload>>();
});

it("ships themed components with distinct Markdown headings and font-relative mark padding", () => {
  for (const file of ["CitedSourceViewer", "bodies/MarkdownBody", "bodies/PdfBody"]) {
    const source = readFileSync(`dist/${file}.svelte`, "utf8");
    expect(source).not.toMatch(/class[=:]"?csv|#[0-9a-f]{3,6}\b|rgba?\(/i);
    expect(source).toContain("var(--st-");
    expect(source).not.toMatch(/(?:padding|gap|margin|font-size)[\w-]*: [^;]*[\d.]rem/);
  }
  const markdown = readFileSync("dist/bodies/MarkdownBody.svelte", "utf8");
  expect(markdown).toContain("var(--st-typography-control-size)");
  expect(markdown).toContain("padding: 0 0.1em");
  expect(renderSourceHtml("first", "first").html).toContain('class="st-csv-mark"');
});

it("mounts the PDF body with evaluation and XFA disabled and reports load errors", async () => {
  vi.doMock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn(() => { throw Error("Bad PDF"); }) }));
  setPdfWorkerSrc("/pdf.worker.mjs");
  const data = new Uint8Array([1, 2, 3]);
  const target = document.createElement("div");
  const view = mount(Viewer, { target, props: { refs: [{}], resolveSource: async () => ({ kind: "pdf", data }) } });
  await vi.waitFor(() => expect(target.querySelector('[role="alert"]')?.textContent).toContain("Bad PDF"));
  expect((await getPdfjs()).getDocument).toHaveBeenCalledWith({ data, isEvalSupported: false, enableXfa: false });
  await unmount(view);
});
