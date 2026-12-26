# @sentropic/design-system-citation-svelte

Svelte 5 viewer for cited PDF, Markdown and text sources: `CitedSourceViewer`
with its `bodies/MarkdownBody` and `bodies/PdfBody` renderers, plus the pure
helpers (`renderSourceHtml`, `computeHighlightRects`, `registerBodyRenderer`,
`getPdfjs`, `setPdfWorkerSrc`).

The sources are transplanted from `@sentropic/cited-source-viewer` 0.2.0 (MIT,
same owner); `TRANSPLANT.sha256` rides in the tarball as the provenance
register, and the upstream MIT notice is reproduced in `LICENSE`.

## Install

```sh
npm install @sentropic/design-system-citation-svelte
```

Peer dependencies:

- `svelte` `^5.53.2` — the component runtime.
- `@sentropic/design-system-svelte` `^0.68.0 || ^0.72.0 || ^0.73.0 || ^0.74.0 || ^0.75.1`
  — the viewer renders its controls (`Button`, `ContentSwitcher`, `IconButton`,
  `Link`) from the design system.
- `pdfjs-dist` `^4.10.38 || ^5.0.0` — **optional** (see below).

Load a design system theme such as
`@sentropic/design-system-themes/css/sent-tech.css`. The viewer relies on
theme variables without standalone fallbacks. It uses label typography for
compact text and control sizing for Markdown headings.

When styling `renderSourceHtml` output, use `.st-csv-mark` in place of
citation-core's `.csv-mark`.

## The pdf.js dependency choice

`pdfjs-dist` is declared as an **optional peer**, not a dependency, and the
PDF engine imports it **lazily** — only when a PDF source is actually opened
(`getPdfjs()` memoizes the module and wires the worker once). Markdown and
text sources never load it, so a host that only renders those pays nothing.

Two consequences for consumers:

- A host that renders PDFs installs `pdfjs-dist` itself and, for non-Vite
  bundlers or CSP-restricted hosts, calls `setPdfWorkerSrc(url)` before the
  first PDF load to wire the worker (the default wiring uses Vite's `?url`
  asset import, which needs the bundle to be served over http/https).
- A host that neutralises PDF rendering — for example engram, which stubs
  `pdfjs-dist` with an empty package — can omit the peer entirely: the
  optional-peer declaration means npm does not auto-install it, and the lazy
  import means nothing breaks until a PDF source is opened, where the body
  surfaces the load error instead of crashing the viewer.

The engine also disables PDF.js evaluation (`isEvalSupported: false`) and XFA
(`enableXfa: false`) on every `getDocument` call.
