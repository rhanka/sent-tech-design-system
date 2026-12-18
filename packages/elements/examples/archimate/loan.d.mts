import type { SemanticDocument } from "@sentropic/diagram-core";

export interface LoanView {
  number: number;
  id: string;
  title: string;
  alt: string;
  scene: SemanticDocument;
  identities: Record<string, string>;
}

export const steps: string[];
export const stages: string[][];
export const views: LoanView[];
export function stream(number: 22 | 23, sequence?: string[]): LoanView;
