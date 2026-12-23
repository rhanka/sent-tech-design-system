/**
 * The scenes of the Svelte/Preact parity suite: every scene of the r7 contract
 * (`tools/r7-contract/scenes.mjs`, read from that module, never copied) and two
 * archimate@2 fixtures of `diagram-canvas`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { shippedSceneBindings, shippedSceneRegistry, type DiagramSceneFigureProps } from "@sentropic/diagram-canvas/diagramSceneModel";

type SceneProps = Omit<DiagramSceneFigureProps, "contentSize"> & { defaultFolds: readonly string[] };

const root = resolve(import.meta.dirname, "../../../..");
const shipped = { registry: shippedSceneRegistry, bindings: shippedSceneBindings };
const r7 = r7Scenes();

/** The module bundles its TypeScript sources relative to the repository root, hence the process. */
function r7Scenes(): Record<string, SceneProps> {
  const script = "import('./tools/r7-contract/scenes.mjs').then(({ scenes }) => process.stdout.write(JSON.stringify(scenes)))";
  const scenes = JSON.parse(execFileSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 })) as Record<string, SceneProps>;
  return Object.fromEntries(Object.entries(scenes).map(([name, scene]) => [name, { ...scene, ...shipped, defaultFolds: scene.defaultFolds ?? [] }]));
}

interface SparxFile {
  title: string;
  scene: {
    extensions: { namespace: string; source: string }[];
    relations: Record<string, { type: string; endpoints: { role: string; target: string }[] }>;
  };
}

/** Same reading of the fixture as `components-vue/src/vapor-runtime.test.ts`. */
function archimateScene(name: string): SceneProps {
  const file = resolve(root, `packages/diagram-canvas/tests/fixtures/archimate-sparx/${name}.scene.json`);
  const { title, scene } = JSON.parse(readFileSync(file, "utf8")) as SparxFile;
  const source = scene.extensions.find((extension) => extension.namespace === "sentropic:diagram-presentation")?.source ?? "{}";
  const entries = (JSON.parse(source) as { entities?: Record<string, { text?: object }> }).entities ?? {};
  const parents = new Set(Object.values(scene.relations)
    .filter((relation) => relation.type === "groupingContainment")
    .flatMap((relation) => relation.endpoints.filter((endpoint) => endpoint.role === "parent").map((endpoint) => endpoint.target)));
  const occurrence = (entity: string) => entity.replace(/^entity:/, "occurrence:e.");
  return {
    ...shipped,
    title,
    document: scene,
    presentation: {
      contractPin: r7["request"].presentation.contractPin,
      entities: Object.fromEntries(Object.entries(entries).map(([entity, { text }]) =>
        [occurrence(entity), { form: parents.has(entity) ? "container" : "card", anatomy: "v2", text: text ?? {} }])),
      legends: {},
      categoryTokens: [],
    },
    defaultFolds: [...parents].map(occurrence),
  } as unknown as SceneProps;
}

export const scenes: Record<string, SceneProps> = {
  ...r7,
  "archimate organization": archimateScene("organization"),
  "archimate cross-layer": archimateScene("cross-layer-relationships"),
};
