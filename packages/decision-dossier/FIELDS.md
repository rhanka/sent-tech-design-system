# Decision dossier field reference

Generated from the contract schema. See [the JSON Schema](DecisionDossier.v2.json) for machine validation.

Envelope size limit is 1048576 UTF-8 bytes. In DiagramView, leaf cards fit within 285 × 124 CSS pixels at 100% and diagram titles use at most 20 CSS pixels.

## envelope
Sentropic JSON render envelope with the native dossier document.

| Field | Required | Value |
| --- | --- | --- |
| `catalogId` | No | `https://design-system.sent-tech.ca/catalogs/elements/v2/catalog.json`. Defaults to this renderer’s catalogue. |
| `contract` | Yes | `2.0` |
| `mode` | No | `snapshot`. Snapshot is the default. |
| `root` | Yes | [`component`](#component) |

## id
Stable identifier. Block and visual IDs are unique across the dossier.
string. up to 96 characters. Stable identifier. Block and visual IDs are unique across the dossier.

## body
Paragraphs, lists, pipe tables, strong emphasis, inline code and HTTPS links.
string. aim for at most 4000 characters. Paragraphs, lists, pipe tables, strong emphasis, inline code and HTTPS links.

## document
Native dossier document. ref identifies the dossier and round identifies its decision round.

| Field | Required | Value |
| --- | --- | --- |
| `ref` | Yes | [`id`](#id) |
| `round` | Yes | [`id`](#id) |
| `title` | Yes | string. aim for at most 160 characters |
| `subject` | No | string. aim for at most 800 characters |
| `context` | Yes | [`context`](#context) |
| `questions` | Yes | array. [`question`](#question). 1–24 items |
| `sheets` | No | object. Entity sheets keyed by card ID or native entity ID, with additional entries for navigation. |
| `annexes` | No | array. [`annex`](#annex). 0–24 items |

## sheet

| Field | Required | Value |
| --- | --- | --- |
| `title` | Yes | string |
| `kindLabel` | No | string |
| `kindEntityId` | No | [`id`](#id) |
| `detail` | No | string. The element’s role. |
| `properties` | Yes | array. [`sheetProperty`](#sheetproperty) |
| `provenance` | Yes | array. [`sheetLink`](#sheetlink) |
| `slideRefs` | Yes | array. [`sheetLink`](#sheetlink) |
| `workbookRefs` | Yes | array. [`sheetLink`](#sheetlink) |
| `views` | No | array. [`sheetLink`](#sheetlink) |
| `neighbours` | Yes | array. [`sheetNeighbour`](#sheetneighbour) |

## sheetProperty

| Field | Required | Value |
| --- | --- | --- |
| `label` | Yes | string |
| `value` | Yes | string |
| `source` | No | [`sheetLink`](#sheetlink) |

## sheetLink

| Field | Required | Value |
| --- | --- | --- |
| `label` | Yes | string |
| `href` | No | string. HTTP(S) or same-page anchor. |
| `anchor` | No | [`sheetLink`](#sheetlink) |

## sheetNeighbour

| Field | Required | Value |
| --- | --- | --- |
| `entityId` | Yes | [`id`](#id) |
| `label` | Yes | string |
| `direction` | Yes | `in`, `out` |
| `linkLabel` | No | string |

## context
Opening context.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `context` |
| `body` | No | [`body`](#body) |
| `visuals` | No | array. [`visual`](#visual). 0–8 items |

## question
One decision.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `question` |
| `body` | No | [`body`](#body) |
| `visuals` | No | array. [`visual`](#visual). 0–8 items |
| `question` | Yes | string. aim for at most 240 characters |
| `shortTitle` | No | string. aim for at most 100 characters |
| `askAgain` | No | `true`. Optional author instruction carried in the Pages declaration. |
| `options` | Yes | array. [`option`](#option). at least 2 items |
| `recommendedOptionId` | Yes | [`id`](#id) |
| `recommendation` | Yes | string. aim for at most 1200 characters. Explain the recommendation. The ID must identify an option in this question. |

## option
One choice and its consequence.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `option` |
| `body` | No | [`body`](#body) |
| `visuals` | No | array. [`visual`](#visual). 0–8 items |
| `label` | Yes | string. aim for at most 120 characters |
| `consequence` | Yes | string. aim for at most 1200 characters |

## annex
Supporting material.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `annex` |
| `body` | No | [`body`](#body) |
| `visuals` | No | array. [`visual`](#visual). 0–8 items |
| `title` | Yes | string. aim for at most 120 characters |

## visual
Visual evidence associated with a block.
Visual evidence associated with a block.
[`diagram`](#diagram) or [`componentVisual`](#componentvisual)

## diagram
Full Diagram Core visual. The drawing opens in overview with its authored presentation and layout.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `diagram` |
| `title` | Yes | string. aim for at most 120 characters |
| `alt` | Yes | string. aim for at most 1600 characters |
| `caption` | No | [`visualCaption`](#visualcaption) |
| `scene` | Yes | [`diagramScene`](#diagramscene) |
| `phoneScene` | No | [`diagramScene`](#diagramscene). Optional scene for viewports up to 600 CSS pixels. |
| `collapsed` | No | array. string. up to 200 characters. Zones folded when the page opens, by occurrence id (occurrence:e.NAME for entity:NAME) or by card id in a DiagramView. Readers open them one level at a time. |

## diagramScene
Diagram Core semantic document. The engine validates records and profiles. Keep authored presentation and layout hints in the scene extensions.

| Field | Required | Value |
| --- | --- | --- |
| `documentId` | Yes | string |
| `schemaVersion` | Yes | object |
| `revision` | Yes | integer. 0–undefined |
| `profileRefs` | Yes | array. string. at least 1 items |
| `typeDefinitions` | Yes | object |
| `entities` | Yes | object |
| `relations` | Yes | object |
| `ports` | Yes | object |
| `resources` | Yes | object |
| `extensions` | Yes | array. object |

## visualCaption
string. aim for at most 240 characters

## componentVisual
Visual evidence with component data.

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `kind` | Yes | `component` |
| `component` | Yes | string |
| `caption` | No | [`visualCaption`](#visualcaption) |
| `data` | Yes | object |
[`drawing`](#drawing) or [`image`](#image)

## component
A2UI v0.9.1 DecisionDossier component object.

| Field | Required | Value |
| --- | --- | --- |
| `component` | Yes | `DecisionDossier` |
| `id` | Yes | `root` |
| `document` | Yes | [`document`](#document) |

## drawing
Foldable native diagram.

| Field | Required | Value |
| --- | --- | --- |
| `component` | No | `DiagramView` |
| `data` | No | [`drawingData`](#drawingdata) |

## image
Raster image embedded by build.

| Field | Required | Value |
| --- | --- | --- |
| `component` | No | `Image` |
| `data` | No | [`imageData`](#imagedata) |

## imageData

| Field | Required | Value |
| --- | --- | --- |
| `title` | No | string. aim for at most 120 characters |
| `alt` | Yes | string. aim for at most 400 characters |
| `src` | Yes | string. up to 786432 image bytes. Relative image file path or padded base64 raster data URL. PNG, JPEG, GIF, WebP and AVIF are supported. Image bytes must match the extension or declared media type. |
| `width` | No | integer. 1–4096 |
| `height` | No | integer. 1–4096 |

## drawingData

| Field | Required | Value |
| --- | --- | --- |
| `collapsed` | No | array. string. up to 200 characters. Zones folded when the page opens, by occurrence id (occurrence:e.NAME for entity:NAME) or by card id in a DiagramView. Readers open them one level at a time. |
| `notation` | Yes | `simple`, `archimate`, `atlas` |
| `layout` | Yes | `workflow`, `architecture` |
| `scene` | Yes | [`scene`](#scene) |
| `phoneScene` | No | [`scene`](#scene). Optional scene for viewports up to 600 CSS pixels. |
| `title` | Yes | string. aim for at most 120 characters |
| `textAlternative` | Yes | string. aim for at most 1600 characters |

## scene
Parent references must be acyclic. A parent with children can be folded.

| Field | Required | Value |
| --- | --- | --- |
| `cards` | Yes | array. [`card`](#card). 1–240 items. warns above 40 items |
| `links` | Yes | array. [`link`](#link). 0–200 items. warns above 80 items |

## card

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `type` | Yes | string. aim for at most 48 characters |
| `title` | Yes | string. aim for at most 96 characters |
| `kicker` | No | string. aim for at most 36 characters |
| `subtitle` | No | string. aim for at most 96 characters |
| `body` | No | string. aim for at most 180 characters |
| `detail` | No | string. aim for at most 160 characters |
| `footer` | No | string. aim for at most 80 characters |
| `container` | No | boolean |
| `parent` | No | [`id`](#id) |

## link

| Field | Required | Value |
| --- | --- | --- |
| `id` | Yes | [`id`](#id) |
| `type` | Yes | string. aim for at most 48 characters |
| `from` | Yes | [`id`](#id) |
| `to` | Yes | [`id`](#id) |
| `label` | Yes | string. aim for at most 48 characters. aim for one to 3 words. Use a short label for the arrow. |
