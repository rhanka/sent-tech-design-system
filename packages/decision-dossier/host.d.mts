import type { DossierDocument } from "./index.mjs";

export const protocol: "pages.decision.v1";
export const proposalLimit: 8192;
export interface BlockAnchor {
  readonly id: string;
  readonly kind: "context" | "question" | "option" | "annex" | "visual";
  readonly label: string;
}
export interface AnswerRow {
  readonly question: string;
  readonly option: string | null;
  readonly note: string;
}
export interface ReviewedAnswer {
  readonly ref: string;
  readonly cursor: string;
  readonly answers: readonly AnswerRow[];
  readonly note: string;
}
export interface ReviewQuestion {
  readonly id: string;
  readonly text: string;
  readonly recommended: string;
  readonly proof?: "claim-ok" | "native-required";
  readonly options: readonly { readonly id: string; readonly label: string }[];
}
export type ReviewMessage =
  | { type: "ready" }
  | { type: "comment"; block: BlockAnchor }
  | { type: "refused"; code: "empty-proposal" | "choice-required" }
  | { type: "propose"; snapshot: ReviewedAnswer; questions: readonly ReviewQuestion[] };
interface ReviewOptions {
  /** Consume one trusted, recent gesture observed by the host. */
  takeGesture(): boolean;
  readOnly?: boolean;
}
interface ReviewSession {
  confirm(snapshot: ReviewedAnswer): ReviewedAnswer | undefined;
  cancel(snapshot: ReviewedAnswer): void;
  close(): void;
}
export function byteLength(value: string): number;
export function fields(value: unknown, keys: string[]): value is Record<string, unknown>;
export function parseMessage(raw: unknown): unknown;
export function exactOrigin(value: string): string;
export function listBlocks(document: DossierDocument, locale?: "en" | "fr"): BlockAnchor[];
export function createDecisionReview(document: DossierDocument, options: ReviewOptions): ReviewSession & {
  receive(raw: unknown): ReviewMessage | undefined;
};
export function connectDecisionFrame(
  frame: HTMLIFrameElement, frameOrigin: string, document: DossierDocument,
  options: ReviewOptions & { onMessage(message: ReviewMessage): void },
): ReviewSession & { state(state: string, marks?: readonly string[]): void };
