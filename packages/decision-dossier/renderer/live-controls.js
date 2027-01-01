// Zones fold and cards respond only once the script runs. The static page parks
// their control attributes, so a reader without scripts meets no dead button.
const parked = ["role", "tabindex", "aria-expanded"]

export const withoutControls = svg => svg.replace(/<g\b[^>]*\bdata-(?:toggle|card)="[^>]*>/g, tag => {
  const toggle = tag.includes('data-toggle="')
  const quiet = tag.replace(toggle ? / (role|tabindex|aria-expanded)="/g : / (tabindex)="/g, ' data-live-$1="')
  return toggle ? quiet.replace(/>$/, ' aria-hidden="true">') : quiet
})

export function restoreControls(root) {
  for (const name of parked) {
    for (const node of root.querySelectorAll(`[data-live-${name}]`)) {
      node.setAttribute(name, node.getAttribute("data-live-" + name))
      node.removeAttribute("data-live-" + name)
      if (node.hasAttribute("data-toggle")) node.removeAttribute("aria-hidden")
    }
  }
}
