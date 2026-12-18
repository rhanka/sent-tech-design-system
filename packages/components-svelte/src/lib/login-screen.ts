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

// Decorative monochrome mark from auth-ui 0.7.3, AuthProviderGlyph.
export const googlePath = "M21.35 11.1H12v2.98h5.35c-.23 1.5-1.62 4.4-5.35 4.4a5.48 5.48 0 0 1 0-10.96c1.56 0 2.6.66 3.2 1.23l2.18-2.1A8.4 8.4 0 0 0 12 3.6a8.4 8.4 0 1 0 0 16.8c4.85 0 8.05-3.4 8.05-8.2 0-.55-.06-.96-.15-1.4Z";

export function providerText(template: string, provider: LoginProvider) {
  return template.replaceAll("{label}", () => provider.label);
}
