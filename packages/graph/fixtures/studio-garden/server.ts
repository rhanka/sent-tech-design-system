import { createLocalSource, StudioDataError, type Passage, type StudioFetch } from "../../src/studio/navigator/index.js";
import * as wire from "../../src/studio/navigator/wire.js";
import { cutGarden, type GardenAudience } from "./cut.js";
import type { Garden } from "./garden.js";

export function createGardenSession(garden: Garden, audience: GardenAudience, canOpenHosted = () => true) {
  const { data } = cutGarden(garden, audience, "service");
  const local = createLocalSource(data);
  const hostedId = garden.passages.hosted.id;
  const hosted = data.evidence.find(item => item.id === hostedId && item.excerpt === "from-host");
  return { local, hosted, canOpenHosted };
}

const statuses = { "not-found": 404, refused: 403, "version-changed": 409, unavailable: 503, invalid: 400 };

/** In-process HTTP boundary. The caller supplies its own session and transport. */
export async function serveGarden(
  call: string, question: unknown, session: ReturnType<typeof createGardenSession>, signal?: AbortSignal,
): Promise<{ status: number; body: unknown }> {
  const { local, hosted, canOpenHosted } = session;
  try {
    signal?.throwIfAborted();
    const input = wire.dictionary(question);
    async function answer(): Promise<unknown> {
      switch (call) {
        case "open": {
          const start = await local.open(signal);
          return { ...start, kind: "service", can: { ...start.can, passages: start.can.passages || hosted !== undefined } };
        }
        case "search": return local.search(wire.searchQuery(input.query), wire.pageRequest(input.page), signal);
        case "table": return local.table(wire.tableQuery(input.query), wire.pageRequest(input.page), signal);
        case "read": return local.read(wire.string(input.id), signal);
        case "neighbours": return local.neighbours(wire.neighboursQuery(input.query), wire.pageRequest(input.page), signal);
        case "evidence": {
          const evidence = await local.evidence(wire.list(wire.string)(input.ids), signal);
          return evidence.map(item => item.id === hosted?.id ? hosted : item);
        }
        case "passage": {
          const id = wire.string(input.id);
          if (id !== hosted?.id) return local.passage(id, signal);
          if (!canOpenHosted()) throw new StudioDataError("refused");
          const quote = "Check the dial before opening the garden valve.";
          return {
            citation: {
              citationId: "hosted-citation", locatorKey: "hosted-locator", sourceId: "hosted-source",
              locator: { source_file: "garden-dial.txt", page: 1 },
              citedAnchor: { kind: "text", quote: { exact: quote } },
              evidence: { grounding: "verbatim" },
            },
            source: { kind: "text", text: quote },
          } satisfies Passage;
        }
        default: throw new StudioDataError("not-found");
      }
    }
    const body = await answer();
    signal?.throwIfAborted();
    return { status: 200, body };
  } catch (error) {
    if (!(error instanceof StudioDataError)) throw error;
    return { status: statuses[error.code], body: { code: error.code } };
  }
}

export function gardenFetch(session: ReturnType<typeof createGardenSession>): StudioFetch {
  return async (url, { body, signal }) => {
    const result = await serveGarden(url.slice(url.lastIndexOf("/") + 1), JSON.parse(body), session, signal);
    const json = JSON.stringify(result.body, (_key, value) => value instanceof Uint8Array ? [...value] : value);
    return { status: result.status, async json() { return JSON.parse(json); } };
  };
}
