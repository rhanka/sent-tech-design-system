export interface LoginProvider {
  id: string;
  label: string;
}

export interface LoginLabels {
  title: string;
  subtitle: string;
  passkey: string;
  busy: string;
  lostDevice: string;
  register: string;
  divider: string;
  /** {label} is replaced with the provider's display name. */
  provider: string;
}

export type LoginLocale = "fr" | "en";

export const loginLabels: Record<LoginLocale, LoginLabels> = {
  fr: {
    title: "Connexion",
    subtitle: "Utilisez votre passkey ou biométrie",
    passkey: "Se connecter avec WebAuthn",
    busy: "Connexion…",
    lostDevice: "J'ai perdu mon appareil",
    register: "Pas encore de compte ? S'inscrire",
    divider: "ou",
    provider: "Continuer avec {label}"
  },
  en: {
    title: "Sign in",
    subtitle: "Use a passkey to continue.",
    passkey: "Sign in with passkey",
    busy: "Signing in…",
    lostDevice: "Lost your device?",
    register: "Don't have an account? Sign up",
    divider: "or",
    provider: "Continue with {label}"
  }
};

export const defaultProviders: readonly LoginProvider[] = [{ id: "google", label: "Google" }];

// Google Identity Services, standard 18px sign-in mark. Preserve the brand colours.
export const googleGlyph = [
  { fill: "#4285F4", d: "M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.614z" },
  { fill: "#34A853", d: "M9 18c2.43 0 4.467-.806 5.956-2.181l-2.908-2.258c-.806.54-1.837.859-3.048.859-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" },
  { fill: "#FBBC05", d: "M3.964 10.709A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.96H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.041l3.007-2.332z" },
  { fill: "#EA4335", d: "M9 3.58c1.321 0 2.508.454 3.441 1.346l2.581-2.581C13.463.892 11.426 0 9 0a8.997 8.997 0 0 0-8.043 4.96l3.007 2.33C4.672 5.163 6.656 3.58 9 3.58z" }
] as const;

// A provider ID identifies one action and one glyph slot. First valid entry wins.
export function loginProviders(value: unknown): LoginProvider[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.filter(item => {
    if (typeof item?.id !== "string" || !item.id.trim() || ids.has(item.id)
      || typeof item.label !== "string" || !item.label.trim()) return false;
    ids.add(item.id);
    return true;
  });
}

export function providerText(template: string, provider: LoginProvider) {
  return template.replaceAll("{label}", () => provider.label);
}
