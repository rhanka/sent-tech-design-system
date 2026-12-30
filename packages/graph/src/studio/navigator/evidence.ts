import type { Evidence, Passage } from "./contract.js";
import type { PassageRef } from "./state.js";
import type { NavigatorWords } from "./words.js";

export interface OpenPassage {
  evidence: Evidence;
  preview?: Pick<Passage, "citation">;
  source?: Passage;
}

export function passageKey(ref: PassageRef) {
  return JSON.stringify(["evidence", ref.anchor, ref.id]);
}

export function previewKey(ref: PassageRef) {
  return JSON.stringify(["preview", passageKey(ref)]);
}

export function evidenceWords({ evidence, preview }: OpenPassage, words: NavigatorWords) {
  const citation = preview?.citation ?? evidence.citation;
  const excerpt = citation?.displayAnchor?.quote?.exact ?? citation?.citedAnchor?.quote?.exact;
  return {
    place: evidence.place === undefined ? words.word("noPlace") : words.text(evidence.place),
    precision: `${words.word("precision")}: ${words.word(evidence.precision)}`,
    excerpt: excerpt || (evidence.excerpt === "withheld" ? words.word("withheld") : words.word("missingExcerpt")),
  };
}
