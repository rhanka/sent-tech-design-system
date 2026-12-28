import { computed, onMounted, onUnmounted, shallowRef, type ShallowRef } from "vue";
import {
  resolveSceneLabels,
  resolveSceneLocale,
  sceneLabelOptions,
  type DiagramSceneFigureProps,
} from "@sentropic/diagram-canvas/diagramSceneModel";

export function useDiagramSceneLabels(
  props: Pick<DiagramSceneFigureProps, "document" | "locale" | "hostLocale" | "labels">,
  figure: ShallowRef<HTMLElement | undefined>,
) {
  const pageLanguage = shallowRef<string>();
  let observer: MutationObserver | undefined;
  onMounted(() => {
    const root = figure.value?.ownerDocument.documentElement;
    if (root === undefined) return;
    const update = () => { pageLanguage.value = root.lang; };
    update();
    observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["lang"] });
  });
  onUnmounted(() => observer?.disconnect());

  const locale = computed(() => resolveSceneLocale(props.document.profileRefs, props.locale, props.hostLocale ?? pageLanguage.value));
  const strings = computed(() => resolveSceneLabels(locale.value, props.labels));
  const textOptions = computed(() => sceneLabelOptions(props.document.profileRefs, props.labels, props.locale, props.hostLocale ?? pageLanguage.value));
  const figureLanguage = computed(() => props.locale !== undefined || props.hostLocale !== undefined || locale.value === "fr" ? locale.value : undefined);
  return { strings, textOptions, figureLanguage };
}
