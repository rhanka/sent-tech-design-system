import { drawingFrame } from "./drawing.js"
import { nextStates, stateKey, unpackStates } from "./fold-states.js"

/** Drawings a page prepares after a fold, nearest states first, and the most it then keeps for one drawing. */
const AHEAD = 20
const KEPT = 60

const layouts = new Map()

/** The SVG of one fold state, or `null` when the state is refused. The build already validated the drawing. */
function layOut({ prefix, drawing, locale, spacing, collapsed, fixed }) {
  if (!layouts.has(prefix)) layouts.set(prefix, { drawing, reuse: { ...fixed, validated: true } })
  const known = layouts.get(prefix)
  try {
    const frame = drawingFrame(known.drawing, prefix, locale, { collapsed, spacing, reuse: known.reuse })
    return frame.problems.length ? null : frame.svg
  } catch {
    return null
  }
}

/** The page runs its own script again in a worker, where only this answers. */
export function serveFolds() {
  addEventListener("message", ({ data }) => postMessage(layOut(data)))
}

// A layout can take several seconds on a throttled phone. Bound the wait even if a worker stays silent.
const WORKER_TIMEOUT = 5000

/** One worker for the page, one layout at a time. What a reader waits for goes first. */
export function foldWorker(script) {
  const queue = []
  let worker
  let current
  let timer
  let failed = false

  function complete(svg) {
    clearTimeout(timer)
    const { done } = current
    current = undefined
    done(svg)
    next()
  }

  function fail() {
    worker?.terminate()
    worker = undefined
    failed = true
    // Speculation is optional. Only a layout requested by the reader may run on this thread.
    if (current) complete(current.urgent ? layOut(current.job) : undefined)
  }

  function start() {
    const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }))
    try {
      const active = new Worker(url)
      worker = active
      const revoke = () => URL.revokeObjectURL(url)
      active.addEventListener("message", ({ data }) => {
        revoke()
        if (worker === active) complete(data)
      })
      const onError = () => {
        revoke()
        if (worker === active) fail()
      }
      active.addEventListener("error", onError)
      active.addEventListener("messageerror", onError)
      return revoke
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }

  function next() {
    if (current) return
    while (queue.length) {
      current = queue.shift()
      if (!failed || current.urgent) break
      current.done(undefined)
      current = undefined
    }
    if (!current) return
    let revoke
    try {
      if (!worker) revoke = start()
      failed = false
      timer = setTimeout(() => {
        revoke?.()
        fail()
      }, WORKER_TIMEOUT)
      worker.postMessage(current.job)
    } catch {
      revoke?.()
      fail()
    }
  }

  return function run(job, urgent, done) {
    const entry = { job, urgent, done }
    if (urgent) queue.unshift(entry)
    else queue.push(entry)
    next()
  }
}

async function decode(packed) {
  const bytes = Uint8Array.from(atob(packed), character => character.charCodeAt(0))
  const text = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
  const stored = JSON.parse(await text)
  return { states: unpackStates(stored), fixed: stored.fixed }
}

/** The fold states of one drawing: those the build stored in the page, then those the worker prepares. */
export function foldStates({ drawing, prefix, locale, spacing, containers, packed, run }) {
  const known = new Map()
  const prepared = new Set()
  const waiting = new Map()
  let aim = 0
  let opened
  let fixed
  // The stored states stay packed until the reader comes near the drawing.
  const open = () => opened ??= (packed ? decode(packed) : Promise.reject()).catch(() => ({ states: new Map() })).then(stored => {
    fixed = stored.fixed
    for (const [key, svg] of stored.states) if (!known.has(key)) known.set(key, svg)
  })

  function prepare(collapsed, urgent) {
    const key = stateKey(containers, collapsed)
    const entry = waiting.get(key) ?? { listeners: [] }
    const answer = new Promise(resolve => entry.listeners.push(resolve))
    if (!waiting.has(key) || urgent && !entry.urgent) {
      entry.urgent = urgent
      waiting.set(key, entry)
      run({ prefix, drawing, locale, spacing, collapsed, fixed }, urgent, svg => {
        // A failed speculative request must leave its promoted request waiting.
        if (svg === undefined && !urgent && entry.urgent) return
        if (svg !== undefined) keep(key, svg)
        if (waiting.get(key) === entry) waiting.delete(key)
        for (const resolve of entry.listeners.splice(0)) resolve(svg)
      })
    }
    return answer
  }
  function keep(key, svg) {
    known.set(key, svg)
    prepared.delete(key)
    prepared.add(key)
    if (prepared.size <= KEPT) return
    const [oldest] = prepared
    prepared.delete(oldest)
    known.delete(oldest)
  }

  return {
    open,
    /** Wake the worker up with the drawing already on screen. */
    warm: collapsed => open().then(() => prepare(collapsed, false)),
    /** The SVG of a state, `null` when it is refused, `undefined` when it is not ready. */
    get: collapsed => known.get(stateKey(containers, collapsed)),
    async load(collapsed) {
      await open()
      const svg = known.get(stateKey(containers, collapsed))
      return svg === undefined ? prepare(collapsed, true) : svg
    },
    /** Prepare the states around the one on screen. A new call replaces the one before. */
    async ahead(collapsed) {
      const turn = ++aim
      await open()
      const seen = new Set([stateKey(containers, collapsed)])
      const round = [collapsed]
      let left = AHEAD
      for (const state of round) {
        const svg = known.get(stateKey(containers, state)) ?? (left-- > 0 ? await prepare(state, false) : undefined)
        if (turn !== aim || left <= 0) return
        if (!svg) continue
        for (const near of nextStates(drawing, { svg, containers, collapsed: state })) {
          const key = stateKey(containers, near)
          if (!seen.has(key)) round.push(near)
          seen.add(key)
        }
      }
    },
  }
}
