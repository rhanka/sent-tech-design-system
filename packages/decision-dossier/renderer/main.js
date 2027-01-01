import { flushSync, hydrate } from "svelte"
import "@sentropic/design-system-themes/css/sent-tech.css"
import "@sentropic/design-system-themes/styles/base.css"
import "@sentropic/diagram-canvas/views/host.css"
import "./page.css"
import App from "./App.svelte"
import { serveFolds } from "./folds.js"
import { attachDrawings } from "./gestures.js"

// A page that folds drawings runs this script a second time, in a worker.
if (typeof document === "undefined") serveFolds()
else start(document.currentScript.textContent)

function start(script) {
  const source = JSON.parse(document.getElementById("dossier-data").textContent)
  const target = document.getElementById("dossier")
  const dossier = source.envelope.root.document
  // Native controls can be edited while the static page is still on its own.
  const active = document.activeElement
  const focused = target.contains(active) ? active : null
  const focusedOption = focused?.matches("input[type=radio]") ? focused.closest("[data-dossier-option]") : null
  const choices = [...target.querySelectorAll("[data-dossier-question] input[type=radio]:checked")]
  const comments = [...target.querySelectorAll("[data-dossier-comment] textarea")]
    .filter(field => field.value !== field.defaultValue)
    .map(field => ({ field, value: field.value, start: field.selectionStart,
      end: field.selectionEnd, direction: field.selectionDirection }))
  const { scrollX, scrollY } = window
  flushSync(() => hydrate(App, { target, props: { dossier, ...source.settings }, recover: false }))
  if (choices.length || comments.length) {
    // The first flush attaches the handlers and connects the answer to the draft.
    flushSync(() => {
      for (const radio of choices) {
        radio.checked = true
        radio.dispatchEvent(new Event("change", { bubbles: true }))
      }
      for (const { field, value, start, end, direction } of comments) {
        if (field.value !== value) field.value = value
        field.dispatchEvent(new Event("input", { bubbles: true }))
        field.setSelectionRange(start, end, direction)
      }
    })
  }
  // Hydrating the dynamic option label can replace its radio input.
  const focusTarget = focused?.isConnected ? focused : focusedOption?.querySelector("input[type=radio]")
  if (focusTarget && document.activeElement !== focusTarget) focusTarget.focus({ preventScroll: true })
  // Newly active choice controls can change the height above the reader.
  if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
    window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" })
  }
  attachDrawings(target, dossier, source.settings.locale, { packed: source.folds, script })
  target.dataset.dossierReady = ""
}
