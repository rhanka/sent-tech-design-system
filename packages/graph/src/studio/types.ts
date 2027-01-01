export type View = 'workspace' | 'answer' | 'reconciliation'
export interface Citation {
  id: string
  file: string
  page?: number
  section?: string
  quote?: string
}
export type Detail = {
  type?: string
  community_name?: string
  description?: string | null
  provisional?: boolean
  references?: Citation[]
  citationCount?: number
}
export type PatchRequest = {
  rowId: string
  stage: 'validate' | 'dry-run' | 'apply'
  verdict: 'accept' | 'reject'
}
/**
 * Result of one `patch.run` call. `valid: true` = the host wrote or
 * accepted the row. `stale: true` = the host view is out of date, so
 * the batch stops after this row. Both together (`valid: true,
 * stale: true`) count the row as successful (merge preview NOT
 * undone, `onApply` includes it) and stop the batch; `valid: false,
 * stale: true` is a failure (merge undone) that also stops the batch.
 */
export type PatchResult = { valid: boolean; stale: boolean; message?: string; changes?: string[] }
export interface Entity {
  id: string
  label?: string
  type?: string
  description?: string
  references?: Citation[]
  community_name?: string
  [key: string]: unknown
}
export interface Edge { source: string; target: string; relation?: string; [key: string]: unknown }
export interface Graph {
  nodes: Entity[]
  edges?: Edge[]
  links?: Edge[]
  multigraph?: boolean
  stats?: { nodeCount?: number; edgeCount?: number; windowed?: boolean; windowLimit?: number }
}
type Grade = "verified" | "supported" | "tentative" | "unknown"
export interface Candidate {
  rowId: string
  leftId: string
  rightId: string
  score?: number | null
  /** Supplied only after calibration. Null when unavailable or withheld. */
  probability?: number | null
  /** @experimental Host-supplied reliability grade. */
  grade?: Grade | null
  /** @experimental Scores for individual observations. */
  observations?: { id: string; score: number | null }[]
  tier?: string
  /** @experimental Ordered alternatives for parallel native links. Neither ID identifies a graph node. */
  ambiguousGroup?: string
  shared_terms?: string[]
  reasons?: string[]
  evidence_refs?: string[]
  operation?: string
}
export interface Result { id: string; label: string; score?: number; excerpt?: string; type?: string; community?: string; quote?: string }
export interface Answer { results: Result[]; prose?: string; refusal?: string; details?: string; offline?: boolean; seeds?: { id: string; label: string; bm25?: number }[] }
type Finding = {
  findingId: string
  comparisonId?: string
  type?: string
  change: string
  grade?: Grade
  reason?: string
  evidence_refs?: string[]
} & ({ before: string; after: string } | { left: string; right: string })

export interface StudioDataset {
  id: string
  label: string
  revision: string
  modelId?: string
  graph?: Graph
  scene?: Graph
  /** Full corpus size, when known for a bounded scene. The window limit is not a total. */
  corpusNodeCount?: number
  /** Layout dispatch mode honored by the canvas layout client (`"sync"` = no worker). */
  layoutDispatch?: 'auto' | 'sync'
  taxonomy?: Record<string, unknown>
  forests?: Record<string, unknown>
  profile?: {
    shapes?: Record<string, string>
    dashes?: Record<string, string>
    variants?: Record<string, { fill?: string; border?: string }>
    hubTypes?: string[]
    typeOrder?: string[]
    rootOrder?: string[]
  }
  typeCounts?: { key: string; count: number }[]
  /** Absent when unavailable. A partial page has fewer items than total. */
  queue?: { items: Candidate[]; total: number; stale?: boolean }
  /** @experimental Inventory coverage is independent of candidate queue pagination. */
  comparisonSummary?: {
    coverage: "complete" | "partial" | "unknown"
    reason?: string
    total?: number
    items: Finding[]
  }
  search?: (query: string, signal: AbortSignal) => Promise<Answer>
}
export interface StudioState {
  activeView: View
  query: string
  question: string
  reviewQuery: string
  checked: string[]
  active: string | null
  focusId: string | null
  selection: { types: string[]; communities: string[]; entities: string[] }
  options: {
    groupBy: { grouped: string[] }
    visibility: { hidden: string[]; solo: string[] }
    showWeakLinks: boolean
    timeCursor: number | null
  }
  source: { owner: string; id: string; scope: 'entity' | 'selection' } | null
}
export type StudioIntent =
  | { type: 'view'; value: View }
  | { type: 'open' | 'entity' | 'type' | 'community' | 'active' | 'check' | 'query' | 'question' | 'reviewQuery'; value: string }
  | { type: 'source'; value: StudioState['source'] }
  | { type: 'time'; value: number | null }
  | { type: 'visibility'; key: string; value: 'normal' | 'hidden' | 'grouped' | 'solo' }
  | { type: 'clear' | 'weak' | 'reset' | 'search' | 'play' | 'selectAll' | 'communities' }
  | { type: 'entities'; value: string[] }
  | { type: 'level'; value: number }
  | { type: 'focus'; value: string | null }
  | { type: 'clearCommunities' }
export interface StudioProps {
  dataset: StudioDataset
  load?: 'loading' | { error: string }
  models?: { items: { id: string; label: string; nodeCount?: number }[]
             pending: boolean; select: (id: string) => void }
  details?: Readonly<Record<string, Detail>>
  indexSize?: number | 'loading' | null
  queueStatus?: 'loading' | 'error'
  patch?: { authorized: boolean
            run: (input: PatchRequest, signal: AbortSignal) => Promise<PatchResult> }
  state?: Partial<StudioState>
  labels?: Record<string, string>
  locale?: 'en' | 'fr'
  onIntent?: (event: StudioIntent, next: StudioState) => void
  /** @experimental Opens a finding supplied by the host. */
  onInspectFinding?: (findingId: string) => void
  /** @experimental Host capability for reviewing entity matches. */
  review?: {
    authorized: boolean
    decide: (pair: { leftId: string; rightId: string; verdict: "accept" | "reject" },
      signal: AbortSignal) => Promise<{ stale: boolean; refusal?: string }>
  }
  /** @experimental Host capability for exporting the ontology. */
  download?: {
    scope: string
    omissions?: string[]
    evolutionEligible?: boolean
    exportOntology: (includeEvolution: boolean, signal: AbortSignal) =>
      Promise<{ bytes: Uint8Array } | { refusal: string }>
    save: (bytes: Uint8Array) => void
  }
  embedded?: boolean
  renderCitations?: StudioSlot
  renderSource?: StudioSlot
}

export interface SlotContext {
  state: StudioState
  dataset: StudioDataset
  dispatch: (intent: StudioIntent) => void
}
export type StudioSlot = (element: HTMLElement, context: SlotContext) => void | (() => void)
