const copy = {
  fr: { confirm: "Valider", cancel: "Annuler", close: "Fermer", busy: "Validation en cours…" },
  en: { confirm: "Confirm", cancel: "Cancel", close: "Close", busy: "Confirming…" },
};

export function confirmDialogCopy(locale = "fr-FR") {
  return locale.toLowerCase().startsWith("fr") ? copy.fr : copy.en;
}
