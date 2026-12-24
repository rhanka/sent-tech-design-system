// Typed label pack for the Svelte review/comment kit (CommentLayer, ThreadPanel,
// CommentThread, OrphanList). Every user-visible string of those components comes
// from `ReviewLabels`; the defaults below are the historical strings, so hosts that
// pass no `labels` see byte-identical copy. A partial override is merged over the
// defaults by `resolveReviewLabels`.

import type { AnchorPayload } from "@sentropic/design-system-review-core";

export interface ReviewLabels {
  /** Live-region sentence after a thread is created. */
  threadCreated: string;
  /** Live-region sentence after one thread loses its anchor. */
  orphanAnnouncementOne: string;
  /** Live-region sentence after several threads lose their anchor. `{count}` is replaced. */
  orphanAnnouncementMany: string;
  /** Heading/title of the integrated thread panel. */
  panelTitle: string;
  /** Accessible name of the filter tab group. */
  panelFilterGroup: string;
  panelFilterAll: string;
  panelFilterOpen: string;
  panelFilterResolved: string;
  panelFilterMine: string;
  /** Live-region sentence after leaving the thread detail. */
  panelAllThreads: string;
  threadResolved: string;
  threadReopened: string;
  replyPosted: string;
  /** Accessible name of the close-panel icon button. */
  panelClose: string;
  /** `{count}` unread badge. */
  panelUnreadCount: string;
  /** `{count}` unattached/orphan badge. */
  panelUnattachedCount: string;
  panelEmptyTitle: string;
  panelEmptyHint: string;
  /** `{filter}` is replaced by the localized description of the active filter. */
  panelEmptyFilter: string;
  /** Filter description used in `panelEmptyFilter` for the `open` filter. */
  panelEmptyFilterOpen: string;
  /** Filter description used in `panelEmptyFilter` for the `resolved` filter. */
  panelEmptyFilterResolved: string;
  /** Filter description used in `panelEmptyFilter` for the `mine` filter. */
  panelEmptyFilterMine: string;
  /** Unread dot accessible name. */
  unread: string;
  /** State badge label for an open thread. */
  stateOpen: string;
  /** State badge label for a resolved thread. */
  stateResolved: string;
  /** `{count}` comment counter; the plural form is used from 2 upward. */
  commentCountOne: string;
  commentCountMany: string;
  /** Thread detail: assignee line, `{name}` is replaced. */
  assignedTo: string;
  /** Accessible name of the thread region, `{threadId}` is replaced. */
  threadSectionLabel: string;
  /** Thread detail: re-anchor action. */
  reanchor: string;
  resolve: string;
  reopen: string;
  /** Resolution reply banner, `{version}` is replaced. */
  resolvedIn: string;
  edited: string;
  /** `{date}` is replaced by the comment `updatedAt` ISO string. */
  editedTitle: string;
  /** `{runId}` is replaced. */
  runLink: string;
  editComment: string;
  deleteComment: string;
  save: string;
  cancel: string;
  /** Placeholder of the reply composer. */
  replyPlaceholder: string;
  replySubmit: string;
  replyLabel: string;
  /** Notice shown on a resolved thread. */
  resolvedNotice: string;
  /** Orphan section heading. */
  orphansHeading: string;
  orphansEmptyTitle: string;
  orphansEmptyMessage: string;
  /** `{threadId}` is replaced. */
  orphansOpenThread: string;
  /** `{count}` is replaced. */
  orphansOpen: string;
  /** Orphan excerpt when the thread no longer carries an anchor at all. */
  orphanAnchorRemoved: string;
  /** Accessible name of the composer dialog. */
  composerTitle: string;
  /** Floating "Add comment" trigger / flow button. */
  addComment: string;
  /** Capture mode status, phrase ending right before the `{cancel}` key. */
  capturePrompt: string;
  /** Capture mode cancel button. */
  captureCancel: string;
  captureError: string;
  /** Accessible name of the clustered-threads popover. */
  clusterTitle: string;
  /** Discard-draft alertdialog accessible name. */
  discardTitle: string;
  discardMessage: string;
  discardKeep: string;
  discardConfirm: string;
  /** Comment pins group accessible name. */
  pinsLabel: string;
  /** `{count}` clustered threads; the plural form is used from 2 upward. */
  clusterThreadsOne: string;
  clusterThreadsMany: string;
  /** Phrase introducing the anchor excerpt in a pin's accessible name. */
  pinOn: string;
  /**
   * Pin accessible name head, `{index}` and `{count}` are replaced. The optional
   * unread, resolved and on-excerpt segments are appended (comma-separated)
   * by the pin formatter and never interpolated into this template, so absent
   * parts cannot leave a dangling separator in a localized template.
   * `{count}` is the localized message count. `{index}` (thread order) is in
   * the default template so pins that would otherwise share a spoken name
   * stay distinct; the drawn pin still shows no order number.
   */
  pinLabel: string;
  /** Pin accessible name keyword when the thread is resolved. */
  pinResolved: string;
  /** Announcement of a cluster open in the pins list, `{details}` is replaced. */
  clusterAnnouncement: string;
  /** Anchor description used when the anchor carries no text excerpt. */
  anchorElement: string;
  /**
   * Anchor description for a paragraph block (`<p>`) with no text excerpt.
   * Optional for compatibility: hosts with a complete literal pack keep
   * compiling; when absent, the host's own `anchorElement` applies (else
   * the English default).
   */
  anchorParagraph?: string;
  /** Anchor description for a heading block (`<h1>`–`<h6>`) with no text excerpt. Optional, see `anchorParagraph`. */
  anchorTitle?: string;
  /** Anchor description for a list-item block (`<li>`) with no text excerpt. Optional, see `anchorParagraph`. */
  anchorListItem?: string;
  // CommentComposer
  /** Placeholder of the comment composer textarea. */
  composerPlaceholder: string;
  /** Accessible name of the comment composer textarea. */
  composerLabel: string;
  composerSubmit: string;
  composerCancel: string;
  composerEmptyBody: string;
  /** Keyboard hint when cancelling is possible. */
  composerHintCancel: string;
  /** Keyboard hint when the composer has no cancel action. */
  composerHint: string;
  actionFailed: string;
  /** `{limit}` is replaced by the section-key character cap. */
  anchorTooLong: string;
  /**
   * Localized message per package-defined adapter error code (the fixture
   * adapter ships English copy for each). A code the pack does not know keeps
   * the host-authored error message.
   */
  adapterNotFound: string;
  adapterForbidden: string;
  adapterProvenanceRequired: string;
  adapterInvalidAssignee: string;
  adapterInvalidBody: string;
  adapterInvalidState: string;
  adapterInvalidTarget: string;
  /** Accessible name head for a comment author, `{name}` is replaced. */
  commentBy: string;
  /** Accessible name for a non-human author, `{name}` and `{kind}` are replaced. */
  commentByKind: string;
  /** Accessible name for a sponsored author; `{name}`, `{kind}` and `{sponsor}` are replaced. */
  commentByKindSponsor: string;
  /** Visible sponsor line, `{name}` is replaced by the sponsor display label. */
  onBehalfOf: string;
  /** Author-kind wording inside the accessible name (historical raw kind values). */
  kindHuman: string;
  kindAgent: string;
  kindNhi: string;
  /** Visible kind badge for an agent author. */
  badgeAgent: string;
  /** Visible kind badge for an NHI author. */
  badgeNhi: string;
  /** Accessible name of the bottom-sheet Drawer close button (compact panel). */
  drawerClose: string;
  /** ReviewModeToggle accessible open counter, `{count}` is replaced. */
  reviewToggleOpenCount: string;
  /** ReviewModeToggle accessible unread counter, `{count}` is replaced. */
  reviewToggleUnreadCount: string;
  /** Localized copy when a selection cannot be encoded as an anchor (`INVALID_ANCHOR`). */
  anchorInvalid: string;
  // Floating surfaces of the frame path. Optional: complete literal packs keep
  // compiling, and an absent key falls back to the English default.
  /** Button that opens the optional side panel. */
  allComments?: string;
  /** Button that scrolls the commented block back into view. */
  goToPassage?: string;
  /** Back from a thread to the list of a cluster. */
  backToList?: string;
  /** Close button of a floating thread or cluster list. */
  surfaceClose?: string;
  /** Discard question when the floating composer is left with a draft. */
  discardOnCloseMessage?: string;
  /** Language of the dates, a BCP 47 tag such as `fr-CA`. Empty: that of the browser. */
  dateLocale?: string;
}

export const defaultReviewLabels: ReviewLabels = {
  threadCreated: "Comment thread created.",
  orphanAnnouncementOne: "1 comment thread is now unattached (orphan).",
  orphanAnnouncementMany: "{count} comment threads are now unattached (orphans).",
  panelTitle: "Comments",
  panelFilterGroup: "Filter comment threads",
  panelFilterAll: "All",
  panelFilterOpen: "Open",
  panelFilterResolved: "Resolved",
  panelFilterMine: "Mine",
  panelAllThreads: "All threads",
  threadResolved: "Thread resolved.",
  threadReopened: "Thread reopened.",
  replyPosted: "Reply posted.",
  panelClose: "Close comments panel",
  panelUnreadCount: "{count} unread",
  panelUnattachedCount: "{count} unattached",
  panelEmptyTitle: "No matching threads",
  panelEmptyHint: "Select text or click an element in Review mode to start a thread.",
  panelEmptyFilter: 'No threads match the "{filter}" filter.',
  panelEmptyFilterOpen: "open",
  panelEmptyFilterResolved: "resolved",
  panelEmptyFilterMine: "mine",
  unread: "Unread",
  stateOpen: "Open",
  stateResolved: "Resolved",
  commentCountOne: "{count} comment",
  commentCountMany: "{count} comments",
  assignedTo: "Assigned to {name}",
  threadSectionLabel: "Comment thread {threadId}",
  reanchor: "Re-anchor",
  resolve: "Resolve",
  reopen: "Reopen",
  resolvedIn: "Resolved in {version}",
  edited: "edited",
  editedTitle: "Edited {date}",
  runLink: "Run {runId}",
  editComment: "Edit comment",
  deleteComment: "Delete comment",
  save: "Save",
  cancel: "Cancel",
  replyPlaceholder: "Reply…",
  replySubmit: "Reply",
  replyLabel: "Reply to thread",
  resolvedNotice: "Comment resolved. Reopen to reply.",
  orphansHeading: "No longer attached",
  orphansEmptyTitle: "No unattached threads",
  orphansEmptyMessage: "All comment threads are currently anchored to the document.",
  orphansOpenThread: "Open thread {threadId}",
  orphansOpen: "Open ({count})",
  orphanAnchorRemoved: "Original location removed",
  composerTitle: "Add comment",
  addComment: "Add comment",
  capturePrompt: "Choose a block in the document, or press Escape to cancel.",
  captureCancel: "Cancel",
  captureError: "This pick could not be attached. Choose another block.",
  clusterTitle: "Clustered comment threads",
  discardTitle: "Discard unsaved comment draft",
  discardMessage: "You have an unsaved comment draft. Discard it and exit review mode?",
  discardKeep: "Keep editing",
  discardConfirm: "Discard draft",
  pinsLabel: "Comment pins",
  clusterThreadsOne: "{count} thread clustered",
  clusterThreadsMany: "{count} threads clustered",
  pinOn: "on '{excerpt}'",
  pinLabel: "Comment thread {index}, {count}",
  pinResolved: "resolved",
  clusterAnnouncement: "{details}, {on}",
  anchorElement: "Document passage",
  anchorParagraph: "Paragraph",
  anchorTitle: "Title",
  anchorListItem: "List item",
  composerPlaceholder: "Add a comment…",
  composerLabel: "Comment body",
  composerSubmit: "Comment",
  composerCancel: "Cancel",
  composerEmptyBody: "Comment cannot be empty.",
  composerHintCancel: "Cmd/Ctrl+Enter to submit · Esc to cancel",
  composerHint: "Cmd/Ctrl+Enter to submit",
  actionFailed: "Action failed. Please try again.",
  anchorTooLong: "Selection anchor exceeds the {limit}-character limit.",
  adapterNotFound: "Comment thread not found.",
  adapterForbidden: "You do not have permission to do that.",
  adapterProvenanceRequired: "This action requires a tool-call id.",
  adapterInvalidAssignee: "The assignee is not a member of this workspace.",
  adapterInvalidBody: "Comment body must not be empty.",
  adapterInvalidState: "Invalid comment state.",
  adapterInvalidTarget: "Invalid comment target.",
  commentBy: "Comment by {name}",
  commentByKind: "Comment by {name}, {kind}",
  commentByKindSponsor: "Comment by {name}, {kind}, on behalf of {sponsor}",
  onBehalfOf: "on behalf of {name}",
  kindHuman: "human",
  kindAgent: "agent",
  kindNhi: "nhi",
  badgeAgent: "Agent",
  badgeNhi: "NHI",
  drawerClose: "Close",
  reviewToggleOpenCount: "{count} open",
  reviewToggleUnreadCount: "{count} unread",
  anchorInvalid: "This selection cannot be used as a comment anchor.",
  allComments: "All comments",
  goToPassage: "Go to passage",
  backToList: "Back to list",
  surfaceClose: "Close",
  discardOnCloseMessage: "You have an unsaved comment draft. Discard it?",
  dateLocale: "",
};

/** The whole pack in French; a host overrides the words it prefers. */
export const REVIEW_LABELS_FR: Required<ReviewLabels> = {
  threadCreated: "Fil de commentaires créé.",
  orphanAnnouncementOne: "1 fil de commentaires n'est plus rattaché (orphelin).",
  orphanAnnouncementMany: "{count} fils de commentaires ne sont plus rattachés (orphelins).",
  panelTitle: "Commentaires",
  panelFilterGroup: "Filtrer les fils de commentaires",
  panelFilterAll: "Tous",
  panelFilterOpen: "Ouverts",
  panelFilterResolved: "Résolus",
  panelFilterMine: "Les miens",
  panelAllThreads: "Tous les fils",
  threadResolved: "Fil résolu.",
  threadReopened: "Fil réouvert.",
  replyPosted: "Réponse publiée.",
  panelClose: "Fermer le panneau de commentaires",
  panelUnreadCount: "{count} non lus",
  panelUnattachedCount: "{count} non rattachés",
  panelEmptyTitle: "Aucun fil correspondant",
  panelEmptyHint:
    "Sélectionnez du texte ou cliquez sur un élément en mode Révision pour créer un fil.",
  panelEmptyFilter: "Aucun fil ne correspond au filtre « {filter} ».",
  panelEmptyFilterOpen: "ouverts",
  panelEmptyFilterResolved: "résolus",
  panelEmptyFilterMine: "les miens",
  unread: "Non lu",
  stateOpen: "Ouvert",
  stateResolved: "Résolu",
  commentCountOne: "{count} commentaire",
  commentCountMany: "{count} commentaires",
  assignedTo: "Assigné à {name}",
  threadSectionLabel: "Fil de commentaires {threadId}",
  reanchor: "Rattacher",
  resolve: "Résoudre",
  reopen: "Réouvrir",
  resolvedIn: "Résolu dans {version}",
  edited: "modifié",
  editedTitle: "Modifié le {date}",
  runLink: "Exécution {runId}",
  editComment: "Modifier le commentaire",
  deleteComment: "Supprimer le commentaire",
  save: "Enregistrer",
  cancel: "Annuler",
  replyPlaceholder: "Répondre…",
  replySubmit: "Répondre",
  replyLabel: "Répondre au fil",
  resolvedNotice: "Commentaire résolu. Réouvrez pour répondre.",
  orphansHeading: "Plus rattachés",
  orphansEmptyTitle: "Aucun fil non rattaché",
  orphansEmptyMessage: "Tous les fils de commentaires sont rattachés au document.",
  orphansOpenThread: "Ouvrir le fil {threadId}",
  orphansOpen: "Ouvrir ({count})",
  orphanAnchorRemoved: "Emplacement d'origine supprimé",
  composerTitle: "Ajouter un commentaire",
  addComment: "Ajouter un commentaire",
  capturePrompt: "Choisissez un bloc dans le document, ou appuyez sur Échap pour annuler.",
  captureCancel: "Annuler",
  captureError: "Ce choix n'a pas pu être rattaché. Choisissez un autre bloc.",
  clusterTitle: "Fils de commentaires regroupés",
  discardTitle: "Abandonner le brouillon non enregistré",
  discardMessage: "Vous avez un brouillon non enregistré. L'abandonner et quitter le mode Révision ?",
  discardKeep: "Continuer l'édition",
  discardConfirm: "Abandonner le brouillon",
  pinsLabel: "Repères de commentaires",
  clusterThreadsOne: "{count} fil regroupé",
  clusterThreadsMany: "{count} fils regroupés",
  pinOn: "sur « {excerpt} »",
  pinLabel: "Fil {index}, {count}",
  pinResolved: "résolu",
  clusterAnnouncement: "{details}, {on}",
  anchorElement: "Passage du document",
  anchorParagraph: "Paragraphe",
  anchorTitle: "Titre",
  anchorListItem: "Élément de liste",
  composerPlaceholder: "Rédigez le commentaire…",
  composerLabel: "Corps du commentaire",
  composerSubmit: "Commenter",
  composerCancel: "Annuler",
  composerEmptyBody: "Le commentaire ne peut pas être vide.",
  composerHintCancel: "Cmd/Ctrl+Entrée pour publier · Échap pour annuler",
  composerHint: "Cmd/Ctrl+Entrée pour publier",
  actionFailed: "Échec de l'action. Veuillez réessayer.",
  anchorTooLong: "L'ancre de sélection dépasse la limite de {limit} caractères.",
  adapterNotFound: "Fil de commentaires introuvable.",
  adapterForbidden: "Vous n'avez pas la permission d'effectuer cette action.",
  adapterProvenanceRequired: "Cette action nécessite un identifiant d'appel d'outil.",
  adapterInvalidAssignee: "Le destinataire n'est pas membre de l'espace de travail.",
  adapterInvalidBody: "Le commentaire ne peut pas être vide.",
  adapterInvalidState: "État de commentaire invalide.",
  adapterInvalidTarget: "Cible de commentaire invalide.",
  commentBy: "Commentaire de {name}",
  commentByKind: "Commentaire de {name}, {kind}",
  commentByKindSponsor: "Commentaire de {name}, {kind}, au nom de {sponsor}",
  onBehalfOf: "au nom de {name}",
  kindHuman: "humain",
  kindAgent: "agent",
  kindNhi: "nhi",
  badgeAgent: "Agent",
  badgeNhi: "NHI",
  drawerClose: "Fermer",
  reviewToggleOpenCount: "{count} ouverts",
  reviewToggleUnreadCount: "{count} non lus",
  anchorInvalid: "Cette sélection ne peut pas servir d'ancre de commentaire.",
  allComments: "Tous les commentaires",
  goToPassage: "Aller au passage",
  backToList: "Retour à la liste",
  surfaceClose: "Fermer",
  discardOnCloseMessage: "Votre commentaire n'est pas publié. L'abandonner ?",
  dateLocale: "fr",
};

/** Merges a partial override over `defaultReviewLabels` (undefined entries keep the default). */
export function resolveReviewLabels(labels?: Partial<ReviewLabels> | null): ReviewLabels {
  if (!labels) return defaultReviewLabels;
  const merged: ReviewLabels = { ...defaultReviewLabels };
  for (const key of Object.keys(labels) as Array<keyof ReviewLabels>) {
    const value = labels[key];
    if (typeof value === "string") {
      merged[key] = value;
    }
  }
  // Older complete packs predate the block-kind keys and localized only
  // `anchorElement`: an absent kind key inherits that copy, never English.
  if (typeof labels.anchorElement === "string" && labels.anchorElement.length > 0) {
    for (const key of ["anchorParagraph", "anchorTitle", "anchorListItem"] as const) {
      if (typeof labels[key] !== "string") merged[key] = labels.anchorElement;
    }
  }
  return merged;
}

/** Fills `{placeholder}` slots; unknown slots are left untouched. */
export function fillLabel(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

const ELISION_INITIAL = /^[AÀÂÄÆEÉÈÊËIÎÏŒOÔÖUÙÛÜYÝŸH]/i;

/**
 * French elision of « de » before a placeholder value: when the value starts
 * with a vowel (accents included) or H, « de {placeholder} » becomes
 * « d'{placeholder} » before filling ("au nom d'Alice"). Templates with no
 * « de » before the placeholder (the English defaults) are returned unchanged.
 */
export function elideDeBeforePlaceholder(
  template: string,
  placeholder: string,
  value: string,
): string {
  if (!ELISION_INITIAL.test(value.trim())) return template;
  const pattern = new RegExp(`\\b(De|de)\\s+(?=\\{${placeholder}\\})`, "g");
  return template.replace(pattern, (_match, de: string) => `${de[0]}'`);
}

/** Higher-ranked label wins; falsy candidates fall through to the next one. */
export function pickLabel(...candidates: Array<string | null | undefined>): string {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) return candidate;
  }
  return "";
}

const ANCHOR_EXCERPT_MAX_LENGTH = 60;

function clampExcerpt(value: string, maxLength: number): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  const cps = Array.from(collapsed);
  if (cps.length <= maxLength) return collapsed;
  if (maxLength <= 1) return "…";
  return `${cps.slice(0, maxLength - 1).join("")}…`;
}

/**
 * Default anchor label: a short quoted excerpt of the anchored text, trimmed to
 * ~60 characters with an ellipsis. Anchors that carry no text (element, region,
 * gap between comments) get a plain block-kind label (`Paragraph`, `Title`,
 * `List item`, else the neutral `labels.anchorElement` copy).
 * A CSS selector, an anchor id or a path is never displayed.
 */
export function defaultFormatAnchorLabel(
  anchor: AnchorPayload | null,
  labels: ReviewLabels = defaultReviewLabels,
  maxLength: number = ANCHOR_EXCERPT_MAX_LENGTH,
): string {
  if (anchor !== null && anchor.t === "text") {
    const excerpt = clampExcerpt(anchor.q.exact, maxLength);
    if (excerpt.length > 0) return `“${excerpt}”`;
  }
  return anchorKindLabel(anchor, labels);
}

/**
 * Plain block-kind label for an anchor without a text excerpt, read from the
 * last step of its selector path (`p:nth-of-type(1)` → Paragraph). The
 * selector, an anchor id and a path are never returned — only localized
 * words. Unknown blocks keep the neutral `anchorElement` copy.
 */
function anchorKindLabel(anchor: AnchorPayload | null, labels: ReviewLabels): string {
  const sel = anchor !== null && "sel" in anchor ? anchor.sel : undefined;
  if (typeof sel !== "string" || sel.length === 0) return labels.anchorElement;
  const lastStep = sel.split(">").at(-1)!.trim();
  const tag = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(lastStep)?.[1]?.toLowerCase();
  const kind =
    tag === "p"
      ? "anchorParagraph"
      : tag === "li"
        ? "anchorListItem"
        : tag !== undefined && /^h[1-6]$/.test(tag)
          ? "anchorTitle"
          : undefined;
  return kind !== undefined ? (labels[kind] ?? defaultReviewLabels[kind]!) : labels.anchorElement;
}

/**
 * Raw text excerpt for pin accessible names (never quoted: the `labels.pinOn`
 * template supplies the quotes). Anchors that carry no text get the plain
 * block-kind label; a selector, an id or a path is never returned.
 */
export function anchorExcerpt(
  anchor: AnchorPayload | null,
  labels: ReviewLabels = defaultReviewLabels,
  maxLength: number = ANCHOR_EXCERPT_MAX_LENGTH,
): string {
  if (anchor !== null && anchor.t === "text") {
    const excerpt = clampExcerpt(anchor.q.exact, maxLength);
    if (excerpt.length > 0) return excerpt;
  }
  return anchorKindLabel(anchor, labels);
}

export type ReviewAnchorLabelFormatter = (anchor: AnchorPayload | null) => string;
