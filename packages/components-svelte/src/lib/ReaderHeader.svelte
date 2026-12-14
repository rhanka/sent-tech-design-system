<script lang="ts" module>
  import type { IdentityUser } from "./IdentityMenu.svelte";

  // H07 (ROWS-r2 §4.7) : contrat public du header lecteur — types seulement au
  // groupe 1 ; le rendu arrive au groupe 2 (H13a) et rien n'est encore exporté
  // du barrel.

  export type ReaderHeaderAction =
    | "comments"
    | "share"
    | "copyLink"
    | "openStandalone"
    | "versions"
    | "delete";

  export type ReaderHeaderActionState = "hidden" | "disabled" | "enabled";

  export type ReaderHeaderCommentCount = number | null | "unavailable";

  export interface ReaderHeaderActionRequest {
    action: ReaderHeaderAction;
    source: "direct" | "overflow";
    /** Focuses the action's current trigger, else « … », language, identity, brand. */
    restoreFocus: () => boolean;
  }

  export interface ReaderHeaderLabels {
    comments: string;
    commentsLoading: string;
    commentsNone: string;
    commentsCount: (count: number) => string;
    share: string;
    copyLink: string;
    openStandalone: string;
    versions: string;
    delete: string;
    more: string;
    actionsMenu: string;
    language: (name: string) => string;
    languageMenu: string;
    login: string;
    logout: string;
  }

  export interface ReaderHeaderProps {
    brand: {
      name: string;
      product: string;
      logoSrc?: string;
      href: string;
      label: string;
    };
    title?: string;
    actions: Record<ReaderHeaderAction, ReaderHeaderActionState>;
    /** Default "history". */
    versionsMode?: "history" | "publish";
    openThreadCount: ReaderHeaderCommentCount;
    commentsOpen: boolean;
    commentsPanelId?: string;
    language?: {
      locale: string;
      options: { value: string; label: string }[];
      onChange: (value: string) => void;
    };
    identity?: {
      user?: IdentityUser | null;
      isAuthenticated: boolean;
      onLogin?: () => void;
      onLogout?: () => void;
    };
    labels: ReaderHeaderLabels;
    /** Synchronous, once per activation. */
    onAction: (request: ReaderHeaderActionRequest) => void;
    class?: string;
  }
</script>
