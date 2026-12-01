// Trusted registry for L1a: derivation of format/target/filename from profileId.
// Only preact-htm.v1 ships in L1a; the other three island profiles are
// registered with their frozen derivation but unavailable until engine lots.

import { PACK_JSON } from "./kit-identity.js";

export type ProfileId = "preact-htm.v1" | "svelte-runes.v1" | "vue-vapor.v1" | "preact-jsx.v1";

/** DS custom-element tags declared by the pinned pack manifest: the four
 * Elements registrations (bar chart, BPMN canvas, decision dossier and time
 * series chart, including the lazily loaded semantic elements) staged as the
 * elements.js closure. Admission admits exactly these tag names. */
export const DS_CUSTOM_ELEMENT_TAGS: readonly string[] = [...PACK_JSON.elementTags];

export interface ProfileEntry {
  profileId: ProfileId;
  format: "htm" | "svelte" | "vue" | "tsx";
  target: "client";
  filename: "Island.mjs" | "Island.svelte" | "Island.vue" | "Island.tsx";
  shipped: boolean;
  authoredImports: readonly string[];
  admission: string;
  customElements: readonly string[];
}

export const PROFILES: Record<ProfileId, ProfileEntry> = {
  "preact-htm.v1": {
    profileId: "preact-htm.v1",
    format: "htm",
    target: "client",
    filename: "Island.mjs",
    shipped: true,
    authoredImports: [
      "@preact/signals",
      "@sentropic/dataviz-preact",
      "@sentropic/design-system-preact",
      "htm",
      "preact",
    ],
    admission:
      "Standard JS ESM with a default component. Bind htm to Preact h. Read signals in render. " +
      "Admit literal intrinsic tags and component interpolations resolved to permitted bindings. Refuse JSX/TSX.",
    customElements: DS_CUSTOM_ELEMENT_TAGS,
  },
  "svelte-runes.v1": {
    profileId: "svelte-runes.v1",
    format: "svelte",
    target: "client",
    filename: "Island.svelte",
    shipped: false,
    authoredImports: [
      "@sentropic/dataviz-svelte",
      "@sentropic/design-system-svelte",
      "svelte",
    ],
    admission:
      "One Svelte 5 client island, instance script with runes, template, optional erasable TS. " +
      "Refuse preprocessors, external or module scripts, and {@html}. Available in L2.",
    customElements: [],
  },
  "vue-vapor.v1": {
    profileId: "vue-vapor.v1",
    format: "vue",
    target: "client",
    filename: "Island.vue",
    shipped: false,
    authoredImports: ["@sentropic/dataviz-vue/vapor", "@sentropic/design-system-vue/vapor", "vue"],
    admission:
      "One inline <script setup> and one inline <template>, optional erasable TS. " +
      "The adapter selects native Vapor. Refuse custom blocks, external scripts/templates and v-html. Available in L3.",
    customElements: [],
  },
  "preact-jsx.v1": {
    profileId: "preact-jsx.v1",
    format: "tsx",
    target: "client",
    filename: "Island.tsx",
    shipped: false,
    authoredImports: ["@sentropic/dataviz-preact", "@sentropic/design-system-preact", "react", "react/jsx-runtime"],
    admission:
      "External TSX with erasable types and a default component. Refuse unsupported React APIs, " +
      "raw-HTML props and dependencies outside the producer fixture. Conditional L44.",
    customElements: [],
  },
};

export function lookupProfile(profileId: string): ProfileEntry | undefined {
  return (PROFILES as Record<string, ProfileEntry | undefined>)[profileId];
}
