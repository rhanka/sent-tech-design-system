/** Visual kind to renderer. `R` is the component type of the framework. */
export interface DossierVisualRegistry<R> {
  readonly kinds: readonly string[];
  get(kind: string): R | undefined;
  /** A new registry with these renderers added or replaced. */
  extend(renderers: Readonly<Record<string, R>> | undefined): DossierVisualRegistry<R>;
}

export function createDossierVisualRegistry<R>(renderers: Readonly<Record<string, R>>): DossierVisualRegistry<R> {
  const entries = new Map(Object.entries(renderers));
  return {
    kinds: [...entries.keys()],
    get: (kind) => entries.get(kind),
    extend: (added) => createDossierVisualRegistry({ ...Object.fromEntries(entries), ...added }),
  };
}
