import type { Handle } from "@sveltejs/kit";
import { THEMES, isPrivateTheme } from "./lib/theme-catalog";

// Partager le catalogue avec le script synchrone sans deuxième registre ni
// requête réseau. Le build externalise ensuite ce même script sur chaque page.
const privateIds = THEMES.map(({ id }) => id).filter(isPrivateTheme);
const literal = JSON.stringify(privateIds).replaceAll("<", "\\u003c");

export function injectBootThemes(html: string): string {
  return html.replace("[/* private-theme-ids */]", () => literal);
}

export const handle: Handle = ({ event, resolve }) =>
  resolve(event, { transformPageChunk: ({ html }) => injectBootThemes(html) });
