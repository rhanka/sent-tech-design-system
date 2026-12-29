import { mount } from 'svelte'
import '@sentropic/design-system-themes/css/sent-tech.css'
import '@sentropic/design-system-themes/styles/base.css'
import '@sentropic/diagram-canvas/views/host.css'
import App from './App.svelte'

const source = JSON.parse(document.getElementById('dossier-data').textContent)
mount(App, {
  target: document.getElementById('dossier'),
  props: { dossier: source.envelope.root.document, ...source.settings },
})
