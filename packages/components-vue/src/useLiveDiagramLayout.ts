import { computed, onMounted, onUnmounted, shallowRef, toRaw, watchEffect, type Ref } from 'vue';
import { layoutScene, type SceneLayoutInput, type SceneOccurrenceRef } from './diagramSceneModel.js';
import { createLiveFoldLayout } from '@sentropic/diagram-canvas/liveFoldLayout';

export function useLiveDiagramLayout(
    layoutInput: Readonly<Ref<SceneLayoutInput>>,
    layoutKeys: Readonly<Ref<readonly unknown[]>>,
    r7Mode: Readonly<Ref<boolean>>,
    presets: () => readonly (readonly SceneOccurrenceRef[])[],
) {
    const layoutRevision = shallowRef(0);
    const liveLayout = createLiveFoldLayout(
        layoutScene,
        () => new Worker(new URL('./diagramLayout.worker.js', import.meta.url), { type: 'module' }) as unknown as ReturnType<Parameters<typeof createLiveFoldLayout>[1]>,
        (run, continuation) => {
            const idle = continuation ? undefined : window.requestIdleCallback?.(run, { timeout: 500 });
            if (idle !== undefined) return () => window.cancelIdleCallback(idle);
            const timer = setTimeout(run, continuation ? 0 : 40);
            return () => clearTimeout(timer);
        },
        () => { layoutRevision.value += 1; },
        data => Object.fromEntries(Object.entries(data as object).map(([key, value]) => [key, toRaw(value)])) as typeof data,
    );
    const layoutPass = computed(() => {
        void layoutRevision.value;
        return liveLayout.read(layoutInput.value, layoutKeys.value, r7Mode.value);
    });
    onMounted(() => {
        if (typeof Worker !== 'undefined') liveLayout.start();
        watchEffect(() => {
            if (!layoutPass.value.pending) liveLayout.prewarm(layoutInput.value, presets(), r7Mode.value);
        });
    });
    onUnmounted(() => liveLayout.dispose());
    return layoutPass;
}
