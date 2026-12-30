import {
  createLocalSource, createServiceSource, type StudioConfig, type StudioDataSource, type StudioFetch,
} from "@sentropic/graph/studio/navigator";
import { createGarden } from "../../../../../../packages/graph/fixtures/studio-garden/garden.js";
import { cutGarden, type GardenAudience } from "../../../../../../packages/graph/fixtures/studio-garden/cut.js";
import { createGardenSession, gardenFetch } from "../../../../../../packages/graph/fixtures/studio-garden/server.js";

export type SourceChoice = "local" | "service" | "error";
export type { GardenAudience };

const garden = createGarden();
const unavailable: StudioFetch = async () => ({ status: 503, async json() { return { code: "unavailable" }; } });

export function gardenDemo(source: SourceChoice, audience: GardenAudience): {
  config: StudioConfig;
  dataSource: StudioDataSource;
} {
  const { config, data } = cutGarden(garden, audience, source === "local" ? "local" : "service");
  if (source === "local") return { config, dataSource: createLocalSource(data) };
  const fetch = source === "error" ? unavailable : gardenFetch(createGardenSession(garden, audience));
  return { config, dataSource: createServiceSource({ base: "/studio-garden", fetch }) };
}
