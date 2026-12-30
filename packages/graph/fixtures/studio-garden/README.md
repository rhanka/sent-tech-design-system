# Studio garden

This unpublished fixture describes an invented garden. `createGarden(seed, revision)` produces repeatable data and separate navigator settings. Revision zero is the initial snapshot. Revision one changes twelve connections. `expected.json` provides independent totals for the fixture and its partner extract.

Export with `cutGarden(garden, audience)` before constructing a local source or serializing anything. Serialize the returned `data` and `config` only. The generator also supplies test metadata describing the restricted values. The partner export removes restricted records, fields, links and unreferenced passages before the local reader computes counts. Field references and computations that depend on removed records become unknown. Passages kept as withheld carry a permitted place with no citation. Local exports omit original documents.

For service tests, use `gardenFetch(createGardenSession(garden, audience))` as the fetch supplied to `createServiceSource`. The fixture uses an in-process JSON round trip. Each session has its own audience cut and cursors, and the hosted passage is checked again when opened.
