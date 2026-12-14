/**
 * `./dom` subpath of @sentropic/design-system-citation-core (DESIGN cited-viewer
 * §1.1): what needs a document. The main entry stays free of DOM access.
 */

/**
 * Downloads ledger text as a file (lot 12b). It is the only DOM access of the
 * bundle host: `serializeLedger` in the main entry produces the text.
 */
export function downloadLedger(text: string, fileName = "verdict-intents.json", doc: Document = document): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = doc.createElement("a");
  link.href = url;
  link.download = fileName;
  doc.body.append(link);
  link.click();
  link.remove();
  // Revoked on the next task: a browser may still be reading the URL when `click` returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
