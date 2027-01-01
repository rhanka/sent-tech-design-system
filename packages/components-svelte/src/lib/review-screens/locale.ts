import { getContext, setContext } from 'svelte';
import { derived, readable, toStore, type Readable } from 'svelte/store';
import type { ReviewScreenLocale } from './types.js';

interface ScreenLocale {
  locale: Readable<ReviewScreenLocale>;
  translate: Readable<(fr: string, en: string) => string>;
}

const localeContext = Symbol('review-screens-locale');
const french: ScreenLocale = {
  locale: readable('fr'),
  translate: readable((fr) => fr),
};

/** The host owns the language: every screen below ReviewCapture follows its `locale`. */
export function provideLocale(read: () => ReviewScreenLocale): ScreenLocale {
  const locale = toStore(read);
  const translate = derived(locale, (current) => (fr: string, en: string) => current === 'fr' ? fr : en);
  return setContext<ScreenLocale>(localeContext, { locale, translate });
}

export function useLocale(): ScreenLocale {
  return getContext<ScreenLocale | undefined>(localeContext) ?? french;
}
