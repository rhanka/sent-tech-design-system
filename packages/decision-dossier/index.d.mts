import type { Diagnostic, Result } from "./verify.mjs";
export { verify } from "./verify.mjs";
export type { Diagnostic, Manifest, Result, Verification } from "./verify.mjs";

interface Block {
  id: string;
  body?: string;
  visuals?: Visual[];
}
interface Card {
  id: string;
  type: string;
  title: string;
  parent?: string;
  container?: boolean;
  kicker?: string;
  subtitle?: string;
  body?: string;
  detail?: string;
  footer?: string;
}
interface Link {
  id: string;
  type: string;
  from: string;
  to: string;
  label: string;
}
export interface DrawingData {
  notation: "simple" | "archimate" | "atlas";
  layout: "workflow" | "architecture";
  scene: { cards: Card[]; links: Link[] };
  title: string;
  textAlternative: string;
}
export interface ImageData {
  src: string;
  alt: string;
  title?: string;
  width?: number;
  height?: number;
}
export type Visual = { id: string; kind: "component"; caption?: string } & (
  { component: "DiagramView"; data: DrawingData } | { component: "Image"; data: ImageData }
);
export interface DossierOption extends Block {
  kind: "option";
  label: string;
  consequence: string;
}
export interface DossierQuestion extends Block {
  kind: "question";
  question: string;
  shortTitle?: string;
  options: DossierOption[];
  recommendedOptionId: string;
  recommendation: string;
  proof?: "claim-ok" | "native-required";
}
export interface DossierDocument {
  ref: string;
  cursor: string;
  title: string;
  subject?: string;
  context: Block & { kind: "context" };
  questions: DossierQuestion[];
  annexes?: (Block & { kind: "annex"; title: string })[];
}
export interface Envelope {
  contract: "2.0";
  catalogId?: string;
  mode?: "snapshot";
  root: { id: "root"; component: "DecisionDossier"; document: DossierDocument };
}
export interface CheckOptions {
  imageBaseDir?: string;
}
export interface BuildOptions extends CheckOptions {
  locale?: "en" | "fr";
  colorScheme?: "system" | "light" | "dark";
  theme?: "sent-tech";
  readOnly?: boolean;
}
export class DossierError extends Error {
  readonly result: Result;
  constructor(result: Result);
}
export const schema: Readonly<Record<string, unknown>>;
export function check(input: unknown, options?: CheckOptions): Promise<Result>;
export function build(input: unknown, options?: BuildOptions): Promise<string>;
export function buildResult(input: unknown, options?: BuildOptions): Promise<{ html: string; warnings: Diagnostic[] }>;
