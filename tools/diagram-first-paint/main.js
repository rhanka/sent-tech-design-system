import { mount } from 'svelte';
import { createApp, h } from 'vue';
import Harness from './Harness.svelte';
import { compileTheme, sentTechTheme } from '@sentropic/design-system-themes';
import { expectedRelations, fixture, rolesFixture } from './fixtures.js';

const style = document.createElement('style');
style.textContent = compileTheme(sentTechTheme);
document.head.append(style);
const params = new URLSearchParams(location.search);
const sceneName = params.get('scene');
const framework = params.get('framework');
const fitToWindow = params.has('fitToWindow')
  ? params.get('fitToWindow') !== 'false'
  : Boolean(sceneName?.startsWith('r7-'));
const props = { ...(sceneName === 'process-roles' ? rolesFixture() : fixture(sceneName)),
  // Keep the bounded framing exercised by the original geometry cases.
  ...(['narrow-archimate', 'process-roles'].includes(sceneName) ? {} : { portrait: false }),
  fitToWindow,
  onCameraChange: camera => { window.__camera = camera; } };
// Classify the authored input independently of the painter under test.
window.__architecture = props.document.profileRefs.length === 1
  && ['generic@1', 'generic@2'].includes(props.document.profileRefs[0])
  && Object.values(props.document.relations).some(relation => relation.type === 'link');
window.__relations = sceneName === 'process-roles' ? null : expectedRelations(sceneName);
const target = document.querySelector('#app');
if (framework === 'svelte') mount(Harness, { target, props: { props } });
else if (framework === 'vue') {
  const { default: VueFigure } = await import('../../packages/components-vue/src/DiagramSceneFigure.vue');
  await import('../../packages/components-vue/src/styles.css');
  createApp({ render: () => h(VueFigure, props) }).mount(target);
}
else if (sceneName === 'process-roles') {
  const { mountRoleFixture } = await import('./roles.js');
  await mountRoleFixture(framework, target, props);
}
else throw new Error('Unknown framework');
window.__mounted = true;
