import { flushSync, hydrate } from "svelte"
import "@sentropic/design-system-themes/css/sent-tech.css"
import "@sentropic/design-system-themes/styles/base.css"
import "@sentropic/diagram-canvas/views/host.css"
import "./page.css"
import App from "./App.svelte"
import { attachDrawings } from "./gestures.js"

const source = JSON.parse(document.getElementById("dossier-data").textContent)
const target = document.getElementById("dossier")
const dossier = source.envelope.root.document
flushSync(() => hydrate(App, { target, props: { dossier, ...source.settings }, recover: false }))
attachDrawings(target, dossier, source.settings.locale)
target.dataset.dossierReady = ""
