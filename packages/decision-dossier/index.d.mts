import type { ExplorerLinkRef, InspectorEntity } from "@sentropic/diagram-canvas";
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
  phoneScene?: DrawingData["scene"];
  collapsed?: string[];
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
export interface DiagramScene {
  documentId: string;
  schemaVersion: { major: number; minor: number };
  revision: number;
  profileRefs: readonly string[];
  typeDefinitions: Readonly<Record<string, unknown>>;
  entities: Readonly<Record<string, unknown>>;
  relations: Readonly<Record<string, unknown>>;
  ports: Readonly<Record<string, unknown>>;
  resources: Readonly<Record<string, unknown>>;
  extensions: readonly object[];
}
export type Visual =
  | { id: string; kind: "diagram"; title: string; alt: string; scene: DiagramScene; phoneScene?: DiagramScene; collapsed?: string[]; caption?: string }
  | ({ id: string; kind: "component"; caption?: string } & (
      { component: "DiagramView"; data: DrawingData } | { component: "Image"; data: ImageData }
    ));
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
  askAgain?: true;
}
export interface DossierSheet extends InspectorEntity {
  readonly kindEntityId?: string;
  readonly views?: readonly ExplorerLinkRef[];
  readonly properties: readonly (InspectorEntity["properties"][number] & { readonly source?: ExplorerLinkRef })[];
}
export interface DossierDocument {
  ref: string;
  round: string;
  title: string;
  subject?: string;
  sheets?: Readonly<Record<string, DossierSheet>>;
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
