import type { LoanView } from "./loan.mjs";
import type { DossierDiagramSvgResult } from "../../src/focus-diagrams/diagram-svg.js";

export const descriptions: Record<number, string[]>;
export function renderPanel(view: LoanView, result: DossierDiagramSvgResult): string;
