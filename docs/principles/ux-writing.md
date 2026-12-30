# Principes UX Writing — Sent Tech

- Éviter les signes de style qui nuisent à la lecture IA-aware, en particulier `—`, `--` en microcopy.
- Préférer une syntaxe simple : verbe + objet + contexte, phrases courtes, ponctuation explicite.
- Décrire un état important par du texte dans une page ou une carte et par un signe coloré avec un nom accessible dans une liste dense.
- Limiter le libellé visible d’un bouton à 15 caractères. Signaler les dépassements sans tronquer. Le nom accessible peut être plus long et doit contenir le libellé visible. Garder les choix fournis par un outil tels quels.
- Supprimer les redondances de lecture (ex : URL visible quand le lien est déjà connu).
- Une ligne de texte = une unité sémantique claire : limiter les phrases multiples dans les badges/labels visuels.

## Confirmation and dismissal

Put the positive action on the left and the negative action on the right. Use
ConfirmDialog for a confirmation. Its buttons read “Valider” and “Annuler” in
French, and “Confirm” and “Cancel” in English. The design system owns the order
and wording. Both labels are plain text, with one word per button and no icons.
When ConfirmDialog opens, focus goes to the negative action for every tone so
an immediate Enter press targets that action.
Explain the consequence in the dialog body. A plain message uses a single
“Fermer” button (“Close” in English). This rule does not apply to Back and Next
in a wizard.
