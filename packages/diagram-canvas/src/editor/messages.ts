import type { EditorReason } from "./core/contracts.js";

const messages: Record<string, readonly [string, string]> = {
  revoked: ["Editing permission has ended.", "L’autorisation de modifier a pris fin."],
  denied: ["You do not have permission for this action.", "Vous n’avez pas l’autorisation d’effectuer cette action."],
  coverage: ["This change requires all views of the document.", "Cette modification exige toutes les vues du document."],
  source: ["Open the matching project and view to edit this drawing.", "Ouvrez le projet et la vue correspondants pour modifier ce dessin."],
  profile: ["The editing rules do not match this document.", "Les règles de modification ne correspondent pas à ce document."],
  busy: ["Wait for the current save to finish.", "Attendez la fin de l’enregistrement."],
  conflict: ["Another version was saved. Your draft is still here.", "Une autre version a été enregistrée. Votre brouillon est conservé."],
  storage: ["Save failed. Your draft is still here. Try again.", "Échec de l’enregistrement. Votre brouillon est conservé. Réessayez."],
  load: ["Could not open the saved project. Check its version.", "Impossible d’ouvrir le projet enregistré. Vérifiez sa version."],
  invalid: ["The change would leave an invalid drawing.", "Cette modification rendrait le dessin invalide."],
  missing: ["Choose an occurrence in this view.", "Choisissez une occurrence dans cette vue."],
  unchanged: ["The drawing is already in this state.", "Le dessin est déjà dans cet état."],
  history: ["No further change to restore.", "Aucune autre modification à rétablir."],
  fold: ["Choose a group with children to fold.", "Choisissez un groupe avec des enfants à replier."],
};

export function reason(locale: string | undefined, code: string, original?: EditorReason): EditorReason {
  const french = locale?.toLowerCase().startsWith("fr");
  const message = french ? (messages[code] ?? messages.invalid)![1] : original?.message ?? (messages[code] ?? messages.invalid)![0];
  return { ...original, code, message };
}

export class Refusal extends Error {
  constructor(readonly code: string, readonly detail?: EditorReason) { super(code); }
}

export function refuse(code: string, detail?: EditorReason): never {
  throw new Refusal(code, detail);
}
