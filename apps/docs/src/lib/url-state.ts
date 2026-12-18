// Synchronisation bidirectionnelle des paramètres d'URL pour le thème et le framework.
// Toutes les opérations nécessitent le contexte browser (jamais appelées en SSR).

import type { FrameworkId } from "./framework.svelte";
import { FRAMEWORKS, DEFAULT_FRAMEWORK } from "./framework.svelte";

// ── Thèmes valides ────────────────────────────────────────────────────────────
import { THEMES, isPrivateTheme } from "./theme-catalog";
export type ThemeId = string;
export const VALID_THEME_IDS: readonly ThemeId[] = THEMES.map((theme) => theme.id);
export const DEFAULT_THEME_ID: ThemeId = "sent-tech";

function isThemeId(value: string | null): value is ThemeId {
  return VALID_THEME_IDS.includes(value as ThemeId);
}

function isFrameworkId(value: string | null): value is FrameworkId {
  return FRAMEWORKS.some((f) => f.id === value);
}

// ── Lecture initiale depuis l'URL ────────────────────────────────────────────

export interface UrlParams {
  theme: ThemeId | null;
  themeRejected: boolean;
  framework: FrameworkId | null;
}

/** Un thème refusé impose le défaut, même si l'onglet a un autre thème.
 * Inspecter toutes les occurrences pour ne jamais relayer un doublon privé. */
export function readUrlParams(search = window.location.search): UrlParams {
  const params = new URLSearchParams(search);
  const themes = params.getAll("theme");
  const themeRejected = themes.some(isPrivateTheme);
  const rawFramework = params.get("framework");
  return {
    themeRejected,
    theme: themeRejected ? DEFAULT_THEME_ID : themes[0] ?? null,
    framework: isFrameworkId(rawFramework) ? rawFramework : null
  };
}

export function resolveTheme(
  urlValue: ThemeId | null,
  storageKey: string,
  allowPrivate = false
): ThemeId {
  if (urlValue !== null) return enforceThemePrivacy(urlValue, false);
  if (allowPrivate) {
    try {
      const session = sessionStorage.getItem(storageKey);
      if (isThemeId(session) && isPrivateTheme(session)) return session;
    } catch { /* stockage de session indisponible */ }
  }
  const saved = localStorage.getItem(storageKey);
  return saved && !isPrivateTheme(saved) ? saved : DEFAULT_THEME_ID;
}

/** La démo de cet onglet laisse intact le dernier choix public. */
export function persistTheme(
  id: ThemeId,
  storageKey: string,
  allowPrivate: boolean,
  themeRejected = false
): void {
  const privateDemo = allowPrivate && isPrivateTheme(id) && isThemeId(id);
  try {
    if (privateDemo) sessionStorage.setItem(storageKey, id);
    else sessionStorage.removeItem(storageKey);
  } catch { /* la démo reste en mémoire uniquement */ }
  if (!privateDemo && !themeRejected) localStorage.setItem(storageKey, enforceThemePrivacy(id, false));
}

export function resolveFramework(
  urlValue: FrameworkId | null,
  storageKey: string
): FrameworkId {
  if (urlValue !== null) return urlValue;
  const saved = localStorage.getItem(storageKey);
  if (isFrameworkId(saved)) return saved;
  return DEFAULT_FRAMEWORK;
}

// Une navigation sans paramètre conserve le thème courant, y compris en démo.
// Un paramètre explicite ne peut sélectionner qu'un thème public.
export function reconcileTheme(urlValue: ThemeId | null, current: ThemeId): ThemeId {
  return urlValue === null ? current : enforceThemePrivacy(urlValue, false);
}

export function enforceThemePrivacy(id: ThemeId, allowPrivate: boolean): ThemeId {
  if (allowPrivate) return id;
  return isPrivateTheme(id) ? DEFAULT_THEME_ID : id;
}

export function reconcileFramework(
  urlValue: FrameworkId | null,
  current: FrameworkId
): FrameworkId {
  return urlValue !== null ? urlValue : current;
}

// ── Calcul de l'URL mise à jour (sans effet de bord) ─────────────────────────

/**
 * Calcule la `search` string pour `?theme` et `?framework`.
 * Les paramètres égaux à leur valeur par défaut sont omis pour garder l'URL propre.
 * Préserve les paramètres existants non liés (ex. `?compare`, `?scenario`).
 * Cette fonction est browser-only (ne pas appeler en SSR).
 */
export function buildUpdatedSearch(themeId: ThemeId, frameworkId: FrameworkId): string {
  // Partir des paramètres actuels pour préserver les params tierces (compare, scenario…).
  const params = new URLSearchParams(window.location.search);

  if (themeId === DEFAULT_THEME_ID || isPrivateTheme(themeId)) {
    params.delete("theme");
  } else {
    params.set("theme", themeId);
  }

  if (frameworkId === DEFAULT_FRAMEWORK) {
    params.delete("framework");
  } else {
    params.set("framework", frameworkId);
  }

  const search = params.toString();
  return search ? `?${search}` : "";
}
