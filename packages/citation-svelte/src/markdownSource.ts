import { renderSourceHtml as render } from "@sentropic/design-system-citation-core";
export { escapeHtml, type RenderedSourceHtml } from "@sentropic/design-system-citation-core";

export function renderSourceHtml(...args: Parameters<typeof render>) {
  const result = render(...args);
  return { ...result, html: result.html.replaceAll('class="csv-', 'class="st-csv-') };
}
