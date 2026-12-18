import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { archimateEdgeFragments, archimateHeadLayer, LINK_STROKE } from '@sentropic/diagram-canvas';
import type { SceneModel } from './diagramSceneModel.js';

/** Reactive Sparx archimate@2 shaft and shared-head SVG fragments for a Vue scene host. */
export function useArchimatePaint(
  scene: MaybeRefOrGetter<SceneModel | undefined>,
  radius: MaybeRefOrGetter<number>,
  bridges?: () => Parameters<typeof archimateEdgeFragments>[1]["bridges"],
) {
  const edges = computed(() => toValue(scene)?.edges ?? []);
  const hasArchimateEdges = computed(() => edges.value.some((edge) => edge.archimate !== undefined));
  const options = computed(() => ({ radius: toValue(radius), ink: LINK_STROKE }));
  const shafts = computed<ReadonlyMap<string, string>>(() =>
    hasArchimateEdges.value ? archimateEdgeFragments(edges.value, { ...options.value, bridges: bridges?.() }) : new Map(),
  );
  const heads = computed(() =>
    hasArchimateEdges.value ? archimateHeadLayer(edges.value, options.value) : '',
  );
  return { hasArchimateEdges, shafts, heads };
}
