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
simplified box workflow. The author declares the diagram family. A workflow
scene whose nodes denote components, or whose edge labels are call verbs
(appelle, calls, lit, reads, ecrit, writes, renvoie, returns), is refused with
a message naming the architecture profile to use. The refusal threshold is
explicit: a strict majority of node labels match the component vocabulary, or
any relation label is a call verb.

| Content | Family | Profile |
| --- | --- | --- |
| Components and the calls between them | Architecture | `generic@2` + `diagram-presentation@2` with r7 component cards and named call arrows |
| State machines and transitions | Lifecycle | shipped when available |

Bad example (components, refused as a workflow):

```mermaid
flowchart LR
api["Auth service"]
store["Ledger store"]
api -->|appelle| store
```

Declare `generic@2` + `diagram-presentation@2` for the bad example instead.
The `process@1` swimlane model was never validated and was unpublished on the
owner's request (21/12): do not author or recommend it as a workflow reference.

## Focus v1 cards with an origin

On phones, Focus uses component cards for `archimate@2` leaf cards with
`anatomy` set to `"v1"` in the `diagram-presentation@2` extension. Groupings,
containers and junctions keep their ArchiMate notation. Desktop uses that
notation for the whole sheet and shows the type and name only. Include any
essential source information in the dossier text so desktop readers see it too.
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

A fixed v1 card must measure exactly 460 × 200 SVG units. Focus tries
18-unit body and footer text if the normal type would overflow. Aim for a
one-line title and at most two lines each for the body and origin. If the
card still exceeds the limit, Focus refuses the drawing with `fixed-card-size`
and reports the entity and measured size. For example, shorten the footer to
`Source · Library register`, move the full citation into the dossier text
and reduce the body to the main action.

[TimeSeriesChart schema](../schemas/TimeSeriesChart.v1.json) ·
[BarChart schema](../schemas/BarChart.v1.json) ·
[Multiple-series example](../fixtures/time-series-multi.json)
