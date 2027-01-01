import { flushSync, mount } from "svelte"
import { dossierLabels } from "@sentropic/diagram-canvas/decision-dossier"
import NativeDiagram from "../../components-svelte/src/lib/DecisionDossierDiagram.svelte"
import { drawingVariant } from "./drawing.js"
import { foldsToExpand, toggled } from "./fold-states.js"
import { foldStates, foldWorker } from "./folds.js"
import { fitLabelFrames } from "./label-frames.js"

const shortcuts = new Map([["+", "in"], ["=", "in"], ["-", "out"], ["0", "fit"], ["1", "actual"]])
const activation = new Set(["Enter", " "])

/** `packed` holds the fold states stored by the build; `script` is the text of this page script. */
export function attachDrawings(root, dossier, locale, { packed = {}, script } = {}) {
  const visuals = new Map()
  const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
  for (const block of blocks) for (const visual of block.visuals ?? []) visuals.set(visual.id, visual)
  const fr = locale === "fr"
  const percentage = new Intl.NumberFormat(locale, { style: "percent" })
  const run = foldWorker(script)

  for (const figure of root.querySelectorAll("[data-dossier-drawing]")) {
    const visual = visuals.get(figure.dataset.dossierDrawing)
    const drawing = drawingVariant(visual, figure.dataset.variant)
    const prefix = "dossier-drawing-" + visual.id + "-" + figure.dataset.variant
    const stage = figure.querySelector(".st-diagramView-stage")
    const svg = () => stage.firstElementChild
    const readout = figure.querySelector("[data-drawing-zoom]")
    const containers = JSON.parse(figure.dataset.containers)
    const folds = containers.length ? foldStates({
      drawing, prefix, locale, containers, packed: packed[prefix], run,
      spacing: figure.dataset.spacing && JSON.parse(figure.dataset.spacing),
    }) : undefined
    // The fold state the reader asked for last, when it is not on screen yet.
    let wanted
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

    const foldState = () => wanted ?? JSON.parse(figure.dataset.collapsed)

    function replaceDrawing(collapsed, focusId) {
      wanted = collapsed
      const ready = folds.get(collapsed)
      if (ready !== undefined) return showState(collapsed, ready, focusId)
      stage.setAttribute("aria-busy", "true")
      folds.load(collapsed).then(markup => {
        // A later click replaces this one.
        if (wanted === collapsed) showState(collapsed, markup, focusId)
      })
    }

    function showState(collapsed, markup, focusId) {
      wanted = undefined
      stage.removeAttribute("aria-busy")
      // Keep the last readable drawing if this fold arrangement is refused.
      figure.querySelector("[data-drawing-error]").hidden = !!markup
      if (!markup) return
      stage.innerHTML = markup
      figure.dataset.collapsed = JSON.stringify(collapsed)
      if (selected) markSelected(true)
      const fold = figure.querySelector("[data-drawing-action=fold]")
      if (fold) {
        const expand = foldsToExpand(drawing, containers, collapsed)
        const label = expand ? (fr ? "Tout déplier" : "Expand all") : (fr ? "Tout replier" : "Collapse all")
        fold.setAttribute("aria-label", label)
        fold.toggleAttribute("data-expand", expand)
        fold.closest(".st-tooltip").querySelector('[role="tooltip"]').textContent = label
      }
      syncZoom()
      folds.ahead(collapsed)
      if (focusId) {
        const id = CSS.escape(focusId)
        stage.querySelector(`[data-card="${id}"] [data-toggle], [data-scene-occurrence="${id}"] [data-toggle]`)?.focus({ preventScroll: true })
      }
    }

    function markSelected(current) {
      svg().querySelector(`[data-card="${CSS.escape(selected)}"]`)?.setAttribute("aria-current", String(current))
    }

    function choose(id) {
      if (selected) markSelected(false)
      selected = id
      markSelected(true)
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
      replaceDrawing(foldsToExpand(drawing, containers, foldState()) ? [] : containers)
    }

    function activate(event) {
      if (moved && event.type === "click") { moved = false; return }
      const toggle = event.target.closest("[data-toggle]")
      const card = event.target.closest("[data-card][tabindex], [data-scene-occurrence]")
      if (toggle && card) {
        event.preventDefault()
        const id = card.dataset.card ?? card.dataset.sceneOccurrence
        replaceDrawing(toggled(foldState(), id), id)
      } else if (card?.dataset.card) {
        event.preventDefault()
        choose(card.dataset.card)
      }
    }

    const resize = new ResizeObserver(syncZoom)
    resize.observe(stage)
    if (folds) {
      const near = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        near.disconnect()
        folds.warm(foldState())
      })
      near.observe(stage)
    }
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
