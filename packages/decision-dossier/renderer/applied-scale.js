/** Scale really applied to a drawing svg: rendered width over viewBox width.
 *  Published as `--st-diagram-zoom` by the dossier gestures so the shared
 *  fold-button hit rule keeps a 44 px on-screen target at any fit or zoom,
 *  including a phone stage that CSS-shrinks the svg. 0 when unmeasurable. */
export function appliedDiagramScale(svg) {
  const viewWidth = svg?.viewBox?.baseVal?.width
  const width = svg?.getBoundingClientRect?.().width
  return viewWidth > 0 && width > 0 ? width / viewWidth : 0
}
