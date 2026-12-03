import { computed, onMounted, onUnmounted, shallowRef, toRaw, toValue, watchEffect, type Ref } from 'vue';
import { layoutScene, type SceneLayoutInput, type SceneOccurrenceRef } from './diagramSceneModel.js';
import { createLiveFoldLayout } from '@sentropic/diagram-canvas/liveFoldLayout';

/** The worker payload contains plain records and arrays, which can hold nested Vue proxies. */
function unwrapWorkerData<T>(data: T): T {
    const seen = new WeakMap<object, object>();
    function snapshot(value: unknown): unknown {
        if (value === null || typeof value !== 'object') return value;
        const raw = toRaw(value);
        const existing = seen.get(raw);
        if (existing !== undefined) return existing;
        if (Array.isArray(raw)) {
            const copy: unknown[] = new Array(raw.length);
            seen.set(raw, copy);
            raw.forEach((entry, index) => { copy[index] = snapshot(entry); });
            return copy;
        }
        const prototype = Object.getPrototypeOf(raw);
        if (prototype !== Object.prototype && prototype !== null) return raw;
        const copy = Object.create(null) as Record<string, unknown>;
        seen.set(raw, copy);
        for (const [key, entry] of Object.entries(raw)) copy[key] = snapshot(entry);
        return copy;
    }
    return snapshot(data) as T;
}

export function useLiveDiagramLayout(
    layoutInput: Readonly<Ref<SceneLayoutInput>>,
    layoutKeys: Readonly<Ref<readonly unknown[]>>,
    reuseFoldSeed: boolean | Readonly<Ref<boolean>>,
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
        unwrapWorkerData,
    );
    const layoutPass = computed(() => {
        void layoutRevision.value;
        return liveLayout.read(layoutInput.value, layoutKeys.value, toValue(reuseFoldSeed));
    });
    onMounted(() => {
        if (typeof Worker !== 'undefined') liveLayout.start();
        watchEffect(() => {
            if (!layoutPass.value.pending) liveLayout.prewarm(layoutInput.value, presets(), toValue(reuseFoldSeed));
        });
    });
    onUnmounted(() => liveLayout.dispose());
    return layoutPass;
}
