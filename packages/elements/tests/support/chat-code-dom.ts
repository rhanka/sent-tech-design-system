/** Every element under root, including those inside nested open shadow roots. */
export function deep(root: ParentNode): Element[] {
  return Array.from(root.querySelectorAll("*")).flatMap((node) => [node, ...(node.shadowRoot ? deep(node.shadowRoot) : [])]);
}
