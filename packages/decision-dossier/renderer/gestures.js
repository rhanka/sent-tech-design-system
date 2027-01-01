import { flushSync, mount } from "svelte"
import { dossierLabels } from "@sentropic/diagram-canvas/decision-dossier"
import NativeDiagram from "../../components-svelte/src/lib/DecisionDossierDiagram.svelte"
import { drawingFrame, drawingVariant, foldsToExpand, prepareFolds } from "./drawing.js"
import { fitLabelFrames } from "./label-frames.js"

const shortcuts = new Map([["+", "in"], ["=", "in"], ["-", "out"], ["0", "fit"], ["1", "actual"]])
const activation = new Set(["Enter", " "])

export function attachDrawings(root, dossier, locale) {
  const visuals = new Map()
  const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
  for (const block of blocks) for (const visual of block.visuals ?? []) visuals.set(visual.id, visual)
  const fr = locale === "fr"
  const percentage = new Intl.NumberFormat(locale, { style: "percent" })
  const first = [...root.querySelectorAll("[data-dossier-drawing]:has([data-scene-occurrence] [data-toggle])")]
    .find(figure => figure.getClientRects().length)
  if (first) prepareFolds(() => {
    const { dossierDrawing, variant, collapsed, spacing } = first.dataset
    try {
      drawingFrame(drawingVariant(visuals.get(dossierDrawing), variant), "dossier-prepare", locale, {
        collapsed: JSON.parse(collapsed), spacing: spacing && JSON.parse(spacing),
      })
    } catch {
      // Nothing to show here: the fold itself reports a refused drawing.
    }
  })

  for (const figure of root.querySelectorAll("[data-dossier-drawing]")) {
    const visual = visuals.get(figure.dataset.dossierDrawing)
    const drawing = drawingVariant(visual, figure.dataset.variant)
    const prefix = "dossier-drawing-" + visual.id + "-" + figure.dataset.variant
    const stage = figure.querySelector(".st-diagramView-stage")
    const svg = () => stage.firstElementChild
    const readout = figure.querySelector("[data-drawing-zoom]")
    let selected
    let zoom
    const pointers = new Map()
    let pinch
    let moved = false

    const fitWidth = () => drawing.portrait ? stage.clientWidth : Math.min(Number(svg().getAttribute("width")), stage.clientWidth)

    function syncZoom() {
      const fit = fitWidth()
      if (!fit) return
      fitLabelFrames(svg())
      const text = percentage.format(zoom ? svg().getBoundingClientRect().width / fit : 1)
      if (readout.textContent !== text) {
        readout.textContent = text
        readout.parentElement.setAttribute("aria-label", "Zoom " + text)
      }
    }

    function setZoom(action, factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
      const intrinsic = Math.max(Number(svg().getAttribute("width")), drawing.portrait ? svg().viewBox.baseVal.width : 0)
      const fit = fitWidth()
      const current = svg().getBoundingClientRect().width
      if (!current || !fit) return
      const next = action === "fit" ? fit : action === "actual" ? intrinsic :
        Math.min(Math.max(intrinsic, fit * 4), Math.max(fit, current * factor))
      zoom = next > fit + 0.1 ? next : undefined
      const ratio = next / current
      const left = (stage.scrollLeft + x) * ratio - x
      const top = (stage.scrollTop + y) * ratio - y
      stage.style.setProperty("--st-view-width", zoom ? zoom + "px" : "")
      stage.toggleAttribute("data-zoomed", !!zoom)
      stage.scrollTo(zoom ? left : 0, zoom ? top : 0)
      syncZoom()
    }

    function replaceDrawing(collapsed, focusId) {
      const error = figure.querySelector("[data-drawing-error]")
      let frame
      try {
        frame = drawingFrame(drawing, prefix, locale, {
          collapsed, selected, spacing: figure.dataset.spacing && JSON.parse(figure.dataset.spacing),
        })
      } catch {
        // Keep the last readable drawing if this fold arrangement is refused.
      }
      if (!frame || frame.problems.length) {
        error.hidden = false
        return
      }
      error.hidden = true
      stage.innerHTML = frame.svg
      figure.dataset.containers = JSON.stringify(frame.containers)
      figure.dataset.collapsed = JSON.stringify(frame.collapsed)
      const fold = figure.querySelector("[data-drawing-action=fold]")
      const control = frame.controls.find(control => control.action === "fold")
      if (fold && control) {
        fold.setAttribute("aria-label", control.label)
        fold.toggleAttribute("data-expand", foldsToExpand(drawing, frame.containers, frame.collapsed))
        fold.closest(".st-tooltip").querySelector('[role="tooltip"]').textContent = control.label
      }
      syncZoom()
      if (focusId) {
        const id = CSS.escape(focusId)
        stage.querySelector(`[data-card="${id}"] [data-toggle], [data-scene-occurrence="${id}"] [data-toggle]`)?.focus({ preventScroll: true })
      }
    }

    function choose(id) {
      const previous = selected && svg().querySelector(`[data-card="${CSS.escape(selected)}"]`)
      previous?.removeAttribute("aria-current")
      selected = id
      svg().querySelector(`[data-card="${CSS.escape(id)}"]`)?.setAttribute("aria-current", "true")
      const neighbours = figure.querySelector("[data-drawing-neighbours]")
      if (!neighbours) return
      const cards = new Map(drawing.scene.cards.map(card => [card.id, card]))
      const zone = card => cards.get(card).parent ?? card
      const current = zone(id)
      const ids = new Set()
      for (const { from, to } of drawing.scene.links) {
        if (zone(from) !== zone(to)) {
          if (zone(from) === current) ids.add(zone(to))
          if (zone(to) === current) ids.add(zone(from))
        } else {
          if (from === id) ids.add(to)
          if (to === id) ids.add(from)
        }
      }
      neighbours.querySelector("p").textContent = (fr ? "Lieu choisi : " : "Selected place: ") + cards.get(id).title
      const buttons = neighbours.querySelector("[data-neighbour-buttons]")
      buttons.replaceChildren(...[...ids].map(neighbour => {
        const button = document.createElement("button")
        button.type = "button"
        const title = cards.get(neighbour).title
        button.setAttribute("aria-label", title)
        button.textContent = title.length > 15 ? title.slice(0, 14) + "…" : title
        button.addEventListener("click", () => choose(neighbour))
        return button
      }))
    }

    async function fullscreen() {
      if (document.fullscreenElement === figure) return document.exitFullscreen()
      if (figure.hasAttribute("data-fullscreen-fallback")) {
        figure.removeAttribute("data-fullscreen-fallback")
        syncFullscreen()
        return
      }
      try {
        await figure.requestFullscreen()
      } catch {
        figure.setAttribute("data-fullscreen-fallback", "")
        syncFullscreen()
      }
    }
    function syncFullscreen() {
      figure.querySelector("[data-drawing-action=fullscreen]")?.setAttribute("aria-pressed",
        String(document.fullscreenElement === figure || figure.hasAttribute("data-fullscreen-fallback")))
    }

    function command(action) {
      if (action === "fullscreen") return fullscreen()
      if (action === "explore") {
        resize.disconnect()
        const target = document.createElement("div")
        figure.replaceChildren(target)
        flushSync(() => mount(NativeDiagram, { target, props: { visual: drawing, labels: dossierLabels(locale) } }))
        return
      }
      if (action !== "fold") return setZoom(action, action === "out" ? 1 / 1.25 : 1.25)
      const containers = JSON.parse(figure.dataset.containers)
      const collapsed = JSON.parse(figure.dataset.collapsed)
      replaceDrawing(foldsToExpand(drawing, containers, collapsed) ? [] : containers)
    }

    function activate(event) {
      if (moved && event.type === "click") { moved = false; return }
      const toggle = event.target.closest("[data-toggle]")
      const card = event.target.closest("[data-card][tabindex], [data-scene-occurrence]")
      if (toggle && card) {
        event.preventDefault()
        const id = card.dataset.card ?? card.dataset.sceneOccurrence
        const next = new Set(JSON.parse(figure.dataset.collapsed))
        if (!next.delete(id)) next.add(id)
        replaceDrawing([...next], id)
      } else if (card?.dataset.card) {
        event.preventDefault()
        choose(card.dataset.card)
      }
    }

    const resize = new ResizeObserver(syncZoom)
    resize.observe(stage)
    figure.addEventListener("fullscreenchange", syncFullscreen)
    figure.addEventListener("click", event => {
      const action = event.target.closest("[data-drawing-action]")?.dataset.drawingAction
      if (action) command(action)
    })
    figure.addEventListener("keydown", event => {
      if (event.key === "Escape" && figure.hasAttribute("data-fullscreen-fallback")) fullscreen()
    })
    stage.addEventListener("click", activate)
    stage.addEventListener("keydown", event => {
      const action = shortcuts.get(event.key)
      if (action) {
        event.preventDefault()
        command(action)
      } else if (activation.has(event.key)) activate(event)
    })
    stage.addEventListener("wheel", event => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const bounds = stage.getBoundingClientRect()
      setZoom("in", Math.exp(-event.deltaY * 0.002),
        event.clientX - bounds.left - stage.clientLeft, event.clientY - bounds.top - stage.clientTop)
    }, { passive: false })

    const distance = () => {
      const [a, b] = pointers.values()
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    }
    stage.addEventListener("pointerdown", event => {
      if (event.button !== 0) return
      if (!pointers.size) moved = false
      pointers.set(event.pointerId, event)
      if (pointers.size === 2) pinch = { distance: distance(), width: svg().getBoundingClientRect().width }
    })
    stage.addEventListener("pointermove", event => {
      const before = pointers.get(event.pointerId)
      if (!before) return
      pointers.set(event.pointerId, event)
      if (pinch?.distance && pointers.size === 2) {
        moved = true
        setZoom("in", pinch.width * distance() / pinch.distance / svg().getBoundingClientRect().width)
      } else if (zoom) {
        const dx = before.clientX - event.clientX
        const dy = before.clientY - event.clientY
        if (!moved && Math.hypot(dx, dy) < 4) return
        moved = true
        stage.setPointerCapture(event.pointerId)
        stage.scrollBy(dx, dy)
      }
    })
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
      stage.addEventListener(event, ({ pointerId }) => {
        pointers.delete(pointerId)
        pinch = undefined
      })
    }
  }
}
