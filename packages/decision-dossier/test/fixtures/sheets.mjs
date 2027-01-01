import example from '../../example/greenhouse.json' with { type: 'json' }
import { nestedZones } from './nested-zones.mjs'

export function sheetDossier() {
  const input = structuredClone(example)
  const { document } = input.root
  document.context.visuals = [document.context.visuals[0], nestedZones().root.document.context.visuals[2]]
  const sheet = (title, fields) => ({
    title, properties: [], provenance: [], slideRefs: [], workbookRefs: [], neighbours: [], ...fields,
  })
  document.sheets = {
    abri: sheet('Water shelter', {
      kindLabel: 'Building',
      kindEntityId: 'building',
      detail: 'Shelters the pump.',
      properties: [{ label: 'Owner', value: 'Garden', source: { label: 'The context', href: '#contexte' } }],
      views: [{ label: 'Garden plan', href: '#garden-sheet' }],
      neighbours: [{ entityId: 'entity:control', label: 'Water control', direction: 'out' }],
    }),
    'entity:control': sheet('Water control', { kindLabel: 'ArchiMate grouping' }),
    building: sheet('Building concept', {}),
  }
  return input
}
