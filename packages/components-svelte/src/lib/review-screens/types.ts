import type { ReviewComment } from '@sentropic/design-system-review-core';
import type { ReviewAnchor } from '@sentropic/design-system-review-core/selection';
import type { CommentLayerCreatePayload } from '../CommentLayer.svelte';

export type ReviewScreenLocale = 'fr' | 'en';

/** Who wrote a comment. The host derives it from the stored attribution. */
export type CommentOrigin = 'page' | 'ai' | 'ai_approved' | 'unknown';
export interface CommentApproval { by: string; at: string; sameText: boolean }

export type ReaderRow = ReviewComment & {
  reviewAnchor?: ReviewAnchor;
  revision?: string;
  origin?: CommentOrigin;
  approval?: CommentApproval | null;
};
export type ReaderPost = CommentLayerCreatePayload & { reviewAnchor?: ReviewAnchor; draftKey?: string };

/** The listener of a page, as the host gives it to the page owner. */
export interface ReaderFollowState {
  state: 'on' | 'quiet' | 'stopped' | 'nobody';
  session: string | null;
  lastSeen: number | null;
  waiting: number | 'partial' | 'unknown';
  receivedAt: number | null;
  refreshedAt: number | null;
}
