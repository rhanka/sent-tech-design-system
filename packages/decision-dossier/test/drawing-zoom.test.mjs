import assert from "node:assert/strict"
import { test } from "node:test"
import { appliedDiagramScale } from "../renderer/applied-scale.js"

const fakeSvg = (renderedWidth, viewBoxWidth) => ({
  viewBox: { baseVal: { width: viewBoxWidth } },
  getBoundingClientRect: () => ({ width: renderedWidth }),
})

test("appliedDiagramScale derives the scale really applied to the drawing", () => {
  // Phone stage: CSS shrinks a 924-unit drawing into 374 px.
  assert.equal(appliedDiagramScale(fakeSvg(374, 924)), 374 / 924)
  // Zoomed past fit.
  assert.equal(appliedDiagramScale(fakeSvg(1848, 924)), 2)
  // Natural size.
  assert.equal(appliedDiagramScale(fakeSvg(924, 924)), 1)
})

test("appliedDiagramScale falls back to 0 when unmeasurable", () => {
  assert.equal(appliedDiagramScale(fakeSvg(0, 924)), 0)
  assert.equal(appliedDiagramScale(fakeSvg(374, 0)), 0)
  assert.equal(appliedDiagramScale(null), 0)
  assert.equal(appliedDiagramScale(undefined), 0)
})
