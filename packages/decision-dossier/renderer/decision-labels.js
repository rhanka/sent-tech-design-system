export const stateLabels = {
  ready: ['Decision available', 'Décision disponible'],
  none: ['No decision available', 'Aucune décision disponible'],
  refused: ['Decision unavailable', 'Décision indisponible'],
  draft: ['Draft', 'Brouillon'],
  review: ['Under review', 'En vérification'],
  sending: ['Sending', 'Envoi en cours'],
  uncertain: ['Delivery unconfirmed', 'Envoi non confirmé'],
  sent: ['Saved', 'Envoyé'],
  transmitted: ['Delivered', 'Transmis'],
  taken: ['In progress', 'En cours'],
  answered: ['Answered', 'Répondu'],
  closed: ['Closed', 'Fermé'],
  withdrawn: ['Withdrawn', 'Retiré'],
  not_sent: ['Not sent', 'Réponse non envoyée'],
}

export const stateMarks = {
  sent: ['nobody', 'quiet', 'stopped', 'expired'],
  transmitted: ['late', 'expired'],
  taken: ['silent', 'changed'],
}

export const markLabels = {
  nobody: ['No session is listening', 'Aucune session à l’écoute'],
  quiet: ['Session paused', 'Session en pause'],
  stopped: ['Delivery stopped', 'Transmission arrêtée'],
  expired: ['Delivery window expired', 'Délai de transmission dépassé'],
  late: ['Awaiting acknowledgement', 'En attente de prise en charge'],
  silent: ['No recent update', 'Sans nouvelles récentes'],
  changed: ['Revision awaiting review', 'Modification à consulter'],
}

export const refusalLabels = {
  tag_cut: ['The declaration extends past the Pages reading window.', 'La déclaration dépasse la zone lue par Pages.'],
  tag_repeated: ['The page contains more than one declaration.', 'La page contient plusieurs déclarations.'],
  tag_attributes: ['The declaration tag has invalid attributes.', 'Les attributs de la balise de déclaration sont invalides.'],
  too_large: ['The declaration is too large.', 'La déclaration est trop volumineuse.'],
  encoding: ['The declaration encoding is invalid.', 'L’encodage de la déclaration est invalide.'],
  invalid_json: ['The declaration JSON is invalid.', 'Le JSON de la déclaration est invalide.'],
  unknown_schema: ['Pages does not recognize the declaration schema.', 'Pages ne reconnaît pas le schéma de la déclaration.'],
  unknown_field: ['The declaration contains an unknown field.', 'La déclaration contient un champ inconnu.'],
  invalid_value: ['A declaration value is missing or invalid.', 'Une valeur de la déclaration est manquante ou invalide.'],
  invalid_id: ['The declaration contains an invalid identifier.', 'La déclaration contient un identifiant invalide.'],
  duplicate_id: ['The declaration repeats an identifier.', 'La déclaration répète un identifiant.'],
  unknown_recommended: ['A recommendation refers to an unknown option.', 'Une recommandation désigne une option inconnue.'],
  hidden_characters: ['The declaration contains hidden characters.', 'La déclaration contient des caractères invisibles.'],
  different: ['The page and bundle declarations differ.', 'Les déclarations de la page et du fichier groupé diffèrent.'],
}

export const notSentLabels = {
  offline: ['The browser is offline.', 'Le navigateur est hors ligne.'],
  unauthorized: ['Sign in again to continue.', 'Reconnectez-vous pour continuer.'],
  not_found: ['The page is unavailable to this account.', 'Cette page est inaccessible à ce compte.'],
  unavailable: ['Decisions are currently unavailable.', 'Les décisions sont actuellement indisponibles.'],
  too_large: ['Shorten your notes to propose the answer.', 'Raccourcissez les notes pour proposer la réponse.'],
  invalid_request: ['This answer contains invalid data for this version.', 'Cette réponse contient des données invalides pour cette version.'],
  hidden_characters: ['Remove hidden characters from your notes.', 'Retirez les caractères invisibles de vos notes.'],
  nothing_chosen: ['Choose at least one option to propose the answer.', 'Choisissez au moins une option pour proposer la réponse.'],
  conflict: ['Another answer already used this request key.', 'Une autre réponse a déjà utilisé la clé de cette demande.'],
  version_changed: ['The page was published again. Read the new version.', 'La page a été republiée. Lisez la nouvelle version.'],
  changed: ['The answer changed in another tab.', 'La réponse a changé dans un autre onglet.'],
  recipient_changed: ['A different session is listening now.', 'Une autre session est maintenant à l’écoute.'],
}
