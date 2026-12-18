---
name: sentropic-render
description: Choose a Sentropic catalogue chart and render numeric MCP results over time or by category.
---

# Render charts from MCP results

When an MCP result reports numeric measurements over time, select `TimeSeriesChart`.
For numeric measurements grouped by category, select `BarChart`.

Use `get_schema` for the selected component when the rendering service exposes it.
Call `render_TimeSeriesChart` or `render_BarChart` when the matching tool is
advertised. If the service exposes `render` and lists the component in its
catalogue, send a JSON envelope with that component in `root.component`.

For `TimeSeriesChart`, give each series a unique `id`, a `label`, and observations
with finite `y` values and strictly increasing `x` values in whole UTC Unix epoch
milliseconds. Convert timestamps whose timezone is known before sending the data.
Use the shared temporal domain for series measured at different instants.

Use the renderer's output for the chart. In a text host, present the bounded
Markdown table. For validated temporal props the package exports
`formatTimeSeriesMarkdown`, which enforces the 4096-byte limit.

## Diagram families: declare the family, do not simplify components into steps

When a diagram talks about components (services, applications, APIs, stores,
routers, databases, tools, modules...), it is an architecture view, never a
simplified box workflow. The author declares the diagram family; a workflow
only ever describes a real sequence of steps performed by actors. A
`process@1` workflow scene whose nodes denote components, or whose edge
labels are call verbs (appelle, calls, lit, reads, ecrit, writes, renvoie,
returns), is refused with a message naming the architecture profile to use.
The refusal threshold is explicit: a strict majority of node labels match the
component vocabulary, or any relation label is a call verb.

| Content | Family | Profile |
| --- | --- | --- |
| Components and the calls between them | Architecture | `generic@2` + `diagram-presentation@2` with r7 component cards and named call arrows |
| Steps performed by actors, in sequence | Workflow | `process@1` box flow |
| State machines and transitions | Lifecycle | shipped when available |

Good example (steps by actors):

```mermaid
flowchart LR
intake["Intake"]
triage["Triage"]
review["Review"]
intake -->|Submit| triage
triage -->|Approve| review
```

Bad example (components, refused as a workflow):

```mermaid
flowchart LR
api["Auth service"]
store["Ledger store"]
api -->|appelle| store
```

Declare `generic@2` + `diagram-presentation@2` for the bad example instead.

## Focus v1 cards with an origin

In a Focus `archimate@2` view, set `anatomy` to `"v1"` in the
`diagram-presentation@2` extension to show component cards with body text.
Put a short source or origin in the card's optional `text.footer` field.

```json
{
  "form": "card",
  "text": {
    "kicker": "Staff",
    "title": "Service desk",
    "body": "Verify the requested collection and record the scheduled pickup",
    "footer": "Source · Library operations register"
  }
}
```

The card reserves space for the footer inside 460 × 200. When needed, the
body and footer use smaller type. Aim for a one-line title and up to two
lines each for body and origin. If the copy still exceeds the footprint,
shorten it or move the full citation to the dossier text.

## Archify look: recommend a palette, never rely on the neutral default

A `process@1` step paints a neutral raised card by default: the renderer tints a
card only when the *view declares a palette for the step's `category`* (option
B). The tinted, colour-coded workflow readers recognise (option C) is therefore
an authoring decision, not a renderer switch. When the reader should see the
Archify look, declare the palette in the same move that declares the flow; do
not ship a workflow with categories and no palette, which paints every card
white and quietly drops the colour coding the author intended.

Declare the palette on the same `category` values the steps carry. Two
equivalent surfaces exist, and the figure prop wins when both are set:

- figure `palette`, keyed by category:
  `palette={{ cadrage: "category1", revue: "#0f766e" }}` — a `category1` …
  `category8` slot name, or any CSS colour;
- presentation `categoryTokens`, for a document that ships its own
  presentation: `[{ legendRef, category: "cadrage", token: "category1" }]`.

Recommended example (both categories declared, so both cards tint):

```mermaid
flowchart LR
intake["Intake"] -->|Submit| triage["Triage"]
triage -->|Approve| review["Review"]
```

Author `category: cadrage` on `intake`, `category: revue` on `triage` and
`review`, and map both: `palette={{ cadrage: "category1", revue: "category3" }}`.
A category the palette omits keeps an engine-assigned outline but paints a
neutral surface, so a partial palette is a partial Archify look: declare one
entry per category the flow uses. Leave the palette out on purpose only when a
neutral, monochrome workflow is what the reader needs.

[TimeSeriesChart schema](../schemas/TimeSeriesChart.v1.json) ·
[BarChart schema](../schemas/BarChart.v1.json) ·
[Multiple-series example](../fixtures/time-series-multi.json)
