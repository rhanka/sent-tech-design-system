# Dossier de décision — « Cibles manquantes »

Contenu du dossier, prêt à être mis en forme. État : proposé le 07/12/2026, non présenté.

## En-tête

- **Titre** : Cibles manquantes des diagrammes : valider les planches proposées
- **Demande d'origine** (citation littérale, 07/12) : « attention : on avait deja un plan pour archify, je veux toujours mes cibles archimate putain, et bpmn. je veux un cadre de référence carré et complet »
- **Enjeu** : Dix-neuf planches servent de référence aux corrections à venir. Aucune correction qui dépend d'une planche ne démarre avant votre validation.
- **Niveau d'enjeu** : élevé
- **Temps de lecture prévu** : 12 minutes, soit 2 minutes par question.

## Ce que montre le dossier

Chaque planche est une image de référence, dessinée à la main selon le cadre de référence. Toutes utilisent le même exemple fictif : un atelier qui prête des outils. Aucune ne contient de contenu client.

Chaque planche porte la mention « cible proposée, non validée » dans sa légende. Une planche validée devient la cible que le rendu réel doit atteindre.

Les planches sont montrées avant les questions, dans l'ordre des questions.

## Vocabulaire

| Mot | Sens dans ce dossier |
|---|---|
| Planche | Image de référence d'un diagramme, dessinée hors du produit. |
| Carte | Boîte d'un composant : étiquette, titre, description, origine. |
| Statut | Existant, nouveau ou tiers. |
| Ligne d'origine | Bas de carte qui nomme le dépôt, puis le paquet, puis la fonction. |
| Couche | Niveau ArchiMate : métier, application, technologie, et les autres. |
| Emboîtement | Un élément dessiné à l'intérieur d'un autre, sans lien tracé. |
| Bassin, couloir | Participant d'un BPMN, et ses subdivisions. |
| Passerelle | Losange BPMN qui sépare ou réunit des chemins. |

## Question 1 — Architecture large avec statuts

**Planches** : `a01-large-statuts.png`, `a01-large-statuts-sombre.png`.

**Contexte.** La planche montre neuf composants au format 16:9. Cinq sont existants, deux nouveaux, deux tiers. Chaque statut se lit par le fond, la bordure, un mot et la légende.

Chaque carte porte sa ligne d'origine. La carte compacte actuelle ne loge pas la description et l'origine ensemble. La planche propose une carte compacte plus haute : 198 unités au lieu de 154.

**Question.** Validez-vous cette planche comme cible de l'architecture large avec statuts ?

| Option | Conséquence |
|---|---|
| A. Valider avec la carte compacte rehaussée | Les trois corrections liées démarrent. La carte compacte passe de 154 à 198 unités de haut. |
| B. Revenir à la carte pleine taille | Aucune nouvelle taille de carte. La planche est refaite à plus petite échelle, texte moins lisible. |
| C. Garder 154 unités et retirer la description | Carte la plus dense. La règle de la carte complète doit être modifiée. |
| D. Demander une reprise | Vous indiquez le défaut. Les trois corrections liées attendent la nouvelle planche. |

**Recommandation : A.** C'est la seule option qui garde ensemble la carte complète, l'origine et neuf cartes lisibles en 16:9.

## Question 2 — Trois vues ArchiMate

**Planches** : `archimate-couches`, `archimate-exposition`, `archimate-trajectoire`, chacune en large clair, large sombre et étroit.

**Contexte.** La première vue empile métier, application et technologie. La deuxième montre ce qui est exposé, et à qui. La troisième va de la motivation à la migration.

Chaque élément garde la forme standard de son concept et son icône en haut à gauche. Les couleurs de couche viennent des jetons du système de design. Elles diffèrent à la marge des planches déjà validées.

Les fiches de structure prévues n'ont jamais été fournies. Les trois vues utilisent donc le seul exemple de l'atelier de prêt.

**Question.** Validez-vous ces trois vues, construites sur l'exemple de l'atelier ?

| Option | Conséquence |
|---|---|
| A. Valider les trois vues sur l'exemple de l'atelier | Les corrections ArchiMate démarrent. Les fiches de structure ne sont plus attendues. |
| B. Valider la notation, attendre vos fiches pour le contenu | La notation est figée. Les trois vues sont redessinées à réception de vos fiches. |
| C. Demander une reprise d'une ou de plusieurs vues | Vous nommez la vue et le défaut. Les corrections liées à cette vue attendent. |

**Recommandation : A.** L'exemple de l'atelier couvre les éléments et les relations prévus pour les trois dossiers de démonstration.

## Question 3 — Couverture des relations ArchiMate

**Planches** : `archimate-relations.png`, `archimate-relations-sombre.png`.

**Contexte.** La planche montre les onze relations, une par ligne, avec les quatre modes d'accès. Chaque ligne nomme le trait et ses extrémités. Les tailles sont exprimées en épaisseurs de trait.

La petite flèche de l'accès n'avait pas de taille écrite. La planche propose 2,9 épaisseurs, contre 3,7 pour la flèche ouverte.

**Question.** Validez-vous cette planche et la taille proposée pour la petite flèche ?

| Option | Conséquence |
|---|---|
| A. Valider la planche et la taille proposée | Les corrections sur les relations démarrent avec neuf extrémités figées. |
| B. Valider, avec une seule taille de flèche ouverte | Une taille de moins. Accès et service rendu ne diffèrent plus que par le pointillé. |
| C. Demander une reprise | Vous indiquez la relation à corriger. Les corrections sur les relations attendent. |

**Recommandation : A.** Deux tailles gardent la différence visible entre accès et service rendu, même sur un petit écran.

## Question 4 — Emboîtement

**Planches** : `archimate-imbrication.png`, `archimate-imbrication-sombre.png`.

**Contexte.** La planche dessine le même modèle deux fois : en liens, puis emboîté. Seule la composition simple s'emboîte d'office. Cela reprend votre réponse du 30/11.

Une composition peut rester un lien si l'auteur le demande. L'agrégation et l'affectation restent des liens. Le cadre de référence autorise pourtant l'emboîtement pour ces relations aussi.

**Question.** Confirmez-vous que seule la composition simple s'emboîte d'office ?

| Option | Conséquence |
|---|---|
| A. Confirmer : seule la composition s'emboîte d'office | Lecture prévisible. Les autres relations restent visibles en liens. |
| B. Emboîter aussi agrégation, affectation et réalisation | Moins de liens à l'écran. La relation emboîtée ne se lit plus sans légende. |
| C. Demander une reprise | Vous indiquez le cas à revoir. La correction de l'emboîtement attend. |

**Recommandation : A.** Une boîte dans une boîte ne dit qu'une chose. La réserver à la composition évite toute ambiguïté.

## Question 5 — BPMN complet

**Planches** : `bpmn-complet.png`, `bpmn-complet-sombre.png`.

**Contexte.** La planche montre une demande de prêt. Elle contient deux couloirs, deux passerelles et deux flux de message. L'emprunteur y figure comme un bassin replié.

Aucune planche actuelle ne montre de passerelle ni de flux de message. L'habillage est neutre et vient des jetons, en clair et en sombre.

**Question.** Validez-vous cette planche comme cible du BPMN complet ?

| Option | Conséquence |
|---|---|
| A. Valider la planche | Elle devient la référence des contrôles de fidélité BPMN. |
| B. Valider, avec le bassin de l'emprunteur déplié | Planche plus haute. Elle montre aussi les tâches de l'emprunteur. |
| C. Demander une reprise | Vous indiquez le symbole à corriger. Les corrections BPMN attendent. |

**Recommandation : A.** Le bassin replié suffit à montrer les flux de message. La planche reste lisible à 720 pixels de large.

## Question 6 — Graphiques : cascade de valeurs et diagramme de flux

**Planches** : `cascade-valeurs.png`, `sankey.png`.

**Contexte.** Deux graphiques n'ont pas de planche : la cascade de valeurs et le diagramme de flux. Les planches proposées utilisent des chiffres fictifs de l'atelier.

La cascade affiche la valeur signée sur chaque barre. Le composant actuel ne l'affiche pas encore. Hausse et baisse s'y lisent surtout par la couleur.

**Question.** Validez-vous ces deux planches, avec les valeurs affichées sur les barres ?

| Option | Conséquence |
|---|---|
| A. Valider les deux planches, valeurs sur les barres | Le composant devra afficher ces valeurs. Le sens ne repose plus sur la seule couleur. |
| B. Valider sans valeurs sur les barres | Aucun changement du composant. Hausse et baisse se lisent surtout par la couleur. |
| C. Reporter ces deux graphiques | Les autres cibles avancent. Ces deux graphiques restent sans référence. |

**Recommandation : A.** Le cadre de référence interdit de porter un sens par la seule couleur. La valeur signée le respecte.

## Ce que le dossier ne couvre pas

Deux cibles restent sans planche. Le calendrier n'est pas planifié. La disposition d'exposition en cartes de composants sera spécifiée après la validation de la vue d'exposition.

Le statut d'un élément à l'intérieur d'une vue ArchiMate n'est montré par aucune planche. État : non couvert.

## Correspondance (métadonnées, hors texte du dossier)

| Question | Cibles | Familles | Corrections en attente |
|---|---|---|---|
| 1 | T-M1 | A-01 | RD-20, RD-21, RD-22 |
| 2 | T-M2, T-M3, T-M4 | M-08, M-09, M-10 | AN-L14c, AN-L18, AN-L21 |
| 3 | T-M8 | M-11 | AN-L13, AN-L14a |
| 4 | T-M9 | M-12 | AN-L15 |
| 5 | T-M10 | B-07 | lots BPMN |
| 6 | T-M5, T-M6 | C-04, C-05 | AR-L5c, lot Sankey |

Identifiants des options recommandées : 1-A, 2-A, 3-A, 4-A, 5-A, 6-A. Spécification des planches : `SPEC.md`. Recette : `../recipe/RECIPE.md`.
