declare const process: { env: { NODE_ENV?: string } };

export function buttonLabelDiagnosticsEnabled(): boolean {
  const viteEnv = (import.meta as ImportMeta & { env?: { DEV: boolean } }).env;
  if (viteEnv) return viteEnv.DEV;

  try {
    // Bundlers can substitute this expression even when the browser has no process global.
    const mode = process.env.NODE_ENV;
    return Boolean(mode && !mode.toLowerCase().startsWith("prod"));
  } catch {
    return false;
  }
}

function labelText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1 || (node as Element).matches('svg, [hidden], [aria-hidden="true"]')) return "";
  return Array.from(node.childNodes, labelText).join("");
}

/** Client-only diagnostic for slot content, including subsequent label changes. */
export function watchButtonLabel(button: HTMLButtonElement): () => void {
  const Observer = button.ownerDocument?.defaultView?.MutationObserver;
  if (!Observer) return () => {};

  const maxLabelLength = 15;
  let previous: string | undefined;
  const check = () => {
    const label = Array.from(button.childNodes, labelText).join("").replace(/\s+/gu, " ").trim();
    if (label !== previous && Array.from(label).length > maxLabelLength) {
      console.warn(`[Button] Label exceeds ${maxLabelLength} characters: ${JSON.stringify(label)}`);
    }
    previous = label;
  };
  check();
  const observer = new Observer(check);
  observer.observe(button, {
    childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ["hidden", "aria-hidden"],
  });
  return () => observer.disconnect();
}
