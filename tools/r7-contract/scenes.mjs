import { build } from 'esbuild';
import { renderSceneSvg } from '@sentropic/diagram-canvas/diagram-render';
import {
  shippedSceneRegistry as registry, shippedSceneBindings as bindings,
} from '@sentropic/diagram-canvas/diagramSceneModel';

// Bundle the actual authoring inputs, including the lab's retained view and
// root ordering. No snapshots of the semantic model or paths are inputs.
const fixture = await build({
  stdin: { resolveDir: process.cwd(), contents: [
    'export * from "./apps/docs/src/lib/diagram-scenes/governance.ts";',
    'export * from "./packages/diagram-canvas/tests/layout/fold-click-scene.ts";',
    'export * from "./examples/apps-script-demo/src/data.ts";',
    'export * from "./packages/diagram-canvas/test-support/r7ConnectorsFixture.ts";',
  ].join('\n') },
  bundle: true, tsconfigRaw: {}, write: false, platform: 'node', format: 'esm',
});
const {
  governanceDocument, governancePresentation, governanceDepthParityStart, governanceContainers,
  diagramDocument, diagramPresentation, diagramFoldLevels, FOLDED, buildFoldClickScene, r7ConnectorsFixture,
} = await import('data:text/javascript;base64,' + Buffer.from(fixture.outputFiles[0].contents).toString('base64'));

const lab = buildFoldClickScene();
const request = { document: diagramDocument, presentation: diagramPresentation, defaultFolds: diagramFoldLevels[2] };
// Two independent directed emphasis links survive folding. Keep the original
// styles case too so its undirected emphasis and normal heads stay covered.
const emphasis = r7ConnectorsFixture(true);
for (const id of ['relation:r-dashed', 'relation:r-dotted']) {
  emphasis.presentation.relations[id].emphasis = 'emphasis';
}
export const scenes = {
  request,
  compact: {
    ...request,
    presentation: {
      ...diagramPresentation, contractPin: lab.presentation.contractPin,
      entities: Object.fromEntries(Object.entries(diagramPresentation.entities)
        .map(([id, entry]) => [id, { ...entry, anatomy: 'v2' }])),
    },
  },
  styles: r7ConnectorsFixture(true),
  emphasis,
  governance: {
    document: governanceDocument, presentation: governancePresentation,
    depthParityStart: governanceDepthParityStart, legend: 'none', defaultFolds: governanceContainers,
  },
  lab: { ...lab, defaultFolds: FOLDED },
};

export function render(name, targetWidth, folded) {
  const { defaultFolds, ...scene } = scenes[name];
  return renderSceneSvg({
    ...scene, registry, bindings, collapsed: folded ? defaultFolds : [], targetWidth,
  }, { windowHeight: targetWidth === 390 ? 844 : 900 });
}
