import { convertEngramErdScene, type EngramErdScene } from "@sentropic/diagram-core";
import hubFixture from "../fixtures/erd/erd-hub-12.json";
import coreFixture from "../fixtures/erd/erd-core-4.json";
import erdScenes from "../../../diagram-core/tests/fixtures/erd/ERD-SCENES.json";

const ONTOLOGIES = erdScenes.ontologies as EngramErdScene[];

export function loadErdWitnessScene(id: string) {
  const source: EngramErdScene | undefined =
    id === "erd-core-4" ? (coreFixture as unknown as EngramErdScene)
    : id === "erd-hub-12" ? (hubFixture as unknown as EngramErdScene)
    : ONTOLOGIES.find((scene) => scene.id === id);
  if (source === undefined) throw new Error(`Unknown ERD witness scene: ${id}`);
  return convertEngramErdScene(source);
}
