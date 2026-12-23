/** The one copyable answer: per question the option and the comment, then the general comment. */

import type { DossierAnswer, DossierDocument } from "./types.js";

const PLAIN = /^[A-Za-z][A-Za-z0-9._:/-]*$/;
const RESERVED = /^(?:true|false|null|yes|no|on|off|y|n)$/i;
// Characters a YAML reader refuses or treats as a line break, beyond JSON's own escapes.
const UNPRINTABLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\ufeff\ufffe\uffff]/g;
// JSON escapes lone surrogates; a literal block could not carry them.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const escapeCharacter = (character: string): string => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;
const quoted = (value: string): string => JSON.stringify(value).replace(UNPRINTABLE, escapeCharacter);
const scalar = (value: string): string =>
  PLAIN.test(value) && !value.endsWith(":") && !RESERVED.test(value) ? value : quoted(value);
const oneLine = (value: string): string => value.replace(UNPRINTABLE, " ").replace(/\s+/g, " ").trim();

/** A one-line comment is quoted; a multi-line comment is a literal block. */
function commentScalar(source: string, indent: number): string {
  const value = source.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
  const lines = value.split("\n");
  if (lines.length === 1 || lines.some((line) => /^[ \t]/.test(line)) || value.search(UNPRINTABLE) >= 0 || LONE_SURROGATE.test(value)) {
    return quoted(value);
  }
  const pad = " ".repeat(indent);
  return `|-\n${lines.map((line) => (line === "" ? "" : pad + line)).join("\n")}`;
}

/** `A`, `B`, ... `Z`, `AA`. */
export function dossierOptionLetter(index: number): string {
  let letters = "";
  for (let rest = index; rest >= 0; rest = Math.floor(rest / 26) - 1) letters = String.fromCharCode(65 + (rest % 26)) + letters;
  return letters;
}

/** Choices are upper-case letters, so this value cannot be one. */
const UNANSWERED = "sans_reponse";

/**
 * The keys are fixed and in French, whatever the interface language: every
 * dossier answers the same way. A question without a choice reads
 * `choix: sans_reponse`; a default the reader never confirmed carries
 * `preselection: true`.
 */
export function dossierAnswerYaml(document: DossierDocument, answer: DossierAnswer): string {
  const lines = [`dossier: ${scalar(document.ref)}`];
  if (document.cursor !== undefined) lines.push(`tour: ${scalar(document.cursor)}`);
  lines.push("questions:");
  document.questions.forEach((question, index) => {
    const given = answer.questions.find(({ questionId }) => questionId === question.id);
    const optionIndex = question.options.findIndex(({ id }) => id === given?.optionId);
    const option = question.options[optionIndex];
    lines.push(
      `  # Q${index + 1} — ${oneLine(question.shortTitle ?? question.question)} -> ${option === undefined ? "sans réponse" : oneLine(option.label)}`,
      `  q${index + 1}:`,
      `    choix: ${option === undefined ? UNANSWERED : scalar(dossierOptionLetter(optionIndex))}`,
      `    option: ${option === undefined ? '""' : scalar(option.id)}`,
      ...(given?.preselected === true ? ["    preselection: true"] : []),
      `    commentaire: ${commentScalar(given?.comment ?? "", 6)}`,
    );
  });
  lines.push(`commentaire_general: ${commentScalar(answer.generalComment, 2)}`);
  return `${lines.join("\n")}\n`;
}
