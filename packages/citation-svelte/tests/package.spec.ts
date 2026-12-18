import { readFileSync } from "node:fs";
import { mount, unmount } from "svelte";
import { expect, it, vi } from "vitest";
import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";

it("ships DS classes and theme variables in the frame and both bodies", async () => {
  for (const file of ["CitedSourceViewer", "bodies/MarkdownBody", "bodies/PdfBody"]) {
    const source = readFileSync(`dist/${file}.svelte`, "utf8");
    expect(source).not.toMatch(/class[=:]"?csv|#[0-9a-f]{3,6}\b|rgba?\(/i);
    expect(source).toContain("var(--st-");
    expect(source).not.toMatch(/(?:padding|gap|margin|font-size): [^;]*[\d.]rem/);
  }
  const target = document.createElement("div");
  const view = mount(Viewer, { target, props: {
    refs: [{ excerpt: "first" }, { excerpt: "second" }],
    resolveSource: async () => ({ kind: "markdown", text: "# Notes\n\nfirst and second" })
  } });
  const mark = () => target.querySelector("mark.st-csv-mark")?.textContent;
  await vi.waitFor(() => expect(mark()).toBe("first"));
  target.querySelector<HTMLButtonElement>('[aria-label="Next citation"]')!.click();
  await vi.waitFor(() => expect(mark()).toBe("second"));
  expect(target.querySelector('[class^="csv"]')).toBeNull();
  await unmount(view);
});

it("passes bytes to PDF.js with evaluation and XFA disabled", async () => {
  vi.doMock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn(() => ({ promise: Promise.resolve() })) }));
  const { setPdfWorkerSrc, loadPdfDocument, getPdfjs } = await import("@sentropic/design-system-citation-svelte");
  setPdfWorkerSrc("/pdf.worker.mjs");
  const data = new Uint8Array([1, 2, 3]);
  await loadPdfDocument(data);
  expect((await getPdfjs()).getDocument).toHaveBeenCalledWith({ data, isEvalSupported: false, enableXfa: false });
});
