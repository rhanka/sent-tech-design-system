# Contrat d'alignement du header commun Sent Tech

La référence commune aux sites et aux applications est la barre de `design-system.sent-tech.ca`, dans le thème Sent Tech en mode clair et sombre.

## Decisions de cadrage

| Sujet            | Decision                                                                 |
|------------------|--------------------------------------------------------------------------|
| Famille          | Un seul contrat commun. Pas de variante `app shell` pour l'instant.      |
| Référence visuelle | La barre de `design-system.sent-tech.ca`. Un hero transparent ne change que le fond. |
| Logo             | Bloc marque uniforme: logo SENT carre + titre/sous-titre du service. Pour les docs: `Sentropic` / `Design System`. Le texte reste du HTML, pas integre dans l'asset logo. |
| Favicon          | `SENT-logo-squared.svg` sur toutes les surfaces. Pas de favicon dedie par produit. |
| Zone droite | Ordre fixe `services → mode de couleur → langue → identité` selon [la règle commune](principles/header-bar.md). Un site sans comptes omet l’identité. |
| Bouton de menu | Sous 768 px uniquement, tout à droite. Il ouvre un volet depuis la droite. Les panneaux de la page gardent leur propre commande. |
| Nav centrale     | Contextuelle par surface. Seuls le pattern visuel (typo, espacement, alignement, hover) et le slot horizontal sont partages. Libelles par surface a valider. |

## Anatomie

Trois zones horizontales:

1. `Gauche` - logo SENT carre + titre/sous-titre du service. Cliquable, ramene au point d'entree du produit.
2. `Centre` - nav contextuelle horizontale. Les libelles dependent du produit.
3. `Droite` - services, mode de couleur, langue, identité.

La barre tient sur une ligne. Sous 768 px, elle garde la marque, les éventuels raccourcis de HB-4 et le bouton de menu. Le reste passe dans le volet.

## Tokens et metriques

- Sur ordinateur, hauteur de `5rem` (80 px), ligne du bas comprise.
- Sous 768 px, hauteur de `4rem` (64 px), ligne comprise, sur une seule rangée collante.
- Padding horizontal: `1.5rem` desktop, `1rem` mobile.
- Fond `--st-semantic-surface-default` à 96 % et ligne `--st-semantic-border-subtle` dans les deux modes.
- Fond `hero-transparent`: transparent jusqu'au depart du hero, transition `background-color 200ms ease` au scroll vers `sticky-blanc`. Le contour, la typo et le layout restent identiques.
- La barre utilise `z-index: 30`. Les volets et les dialogues la recouvrent.

## Logo

Structure standard, uniforme sur toutes les surfaces:

```
[Logo SENT carre] [Titre service]
                  [Sous-titre service]
```

- Marque carrée de `2rem` à toute largeur.
- Sur fond transparent du hero (variante `hero-transparent`), filtre `brightness(0) invert(1)` pour passer en blanc; sur fond `sticky-blanc`, couleur native.
- Le logo est dans un `<a>` qui pointe vers le point d'entree du produit local.
- **Intégrité Visuelle du Logo** : Il est strictement interdit d'appliquer un rognage arrondi (`border-radius`) ou un recadrage sur l'icône ou le wordmark de marque SENT. Le logo conserve ses proportions rectangulaires ou carrées d'origine sans aucune altération de ses angles.
- **Libelle de service dans le header**: le titre et le sous-titre du service apparaissent a droite du logo carre. Le but est d'identifier clairement la surface active sans multiplier les assets de marque. Exemple docs: `Sentropic` en titre, `Design System` en sous-titre.

### Favicon

`SENT-logo-squared.svg` sur toutes les surfaces, declare via `<link rel="icon" href="/SENT-logo-squared.svg" type="image/svg+xml" />` dans le `app.html` / `index.html` correspondant. Pas de favicon `Design System` ou `Sentropic` dedie.

## Nav centrale

- **Pattern de style strict (Validé)** :
  - **Forme** : Style strictement carré, sans aucun arrondi (`border-radius: 0`).
  - Souligner le lien actif avec `border-bottom: 2px solid var(--st-semantic-action-primary)`.
  - Hover : Léger fond translucide `--sent-surface-subtle` sans arrondi.
- Largeur des libelles: courts, un seul mot ou deux quand possible.
- Le contenu de la nav est defini par chaque surface. Pas de cross-link inter-produits dans la nav centrale au moment de ce contrat. Un éventuel menu `Produits SENT` irait dans la zone de navigation, jamais dans la zone droite.

Inventaire actuel des nav centrales par surface (etat 2026-05):

| Surface                | Items                                                                 |
|------------------------|-----------------------------------------------------------------------|
| `www.sent-tech.ca`     | Services, Secteurs, Valeurs, Blog, A propos, Contact                  |
| `design-system.sent-tech.ca` | Fondations, Composants, Tokens, Themes, Contrats                  |
| `top-ai-ideas.sent-tech.ca` (Sentropic) | Accueil, Dossiers, Organisations, Cas d'usage, Matrice, Tableau de bord |
| `nc.sent-tech.ca`      | Defini par l'application (sections internes).                          |

## Zone droite

À partir de 768 px, suivre l’ordre de HB-1.

1. Services de la page, recherche, version, thème, liens externes et « plus ».
2. Mode de couleur clair, sombre ou selon l’appareil.
3. Langue avec globe, code courant et flèche. Proposer le français, l’anglais et la langue du navigateur.
4. Identité dans un bouton carré encadré comme ses voisins. Les initiales sont dans un carré intérieur. Le menu regroupe connexion, compte, arrêt éventuel et déconnexion.

Sur un site sans comptes, la langue vient en dernier.

## Burger mobile

- Tout à droite, uniquement sous 768 px.
- Icone: `Menu` Lucide, `aria-label="Menu"` localise.
- Ouverture d’un volet depuis la droite. Il contient la navigation, les services sans raccourci visible, le mode de couleur, la langue et l’identité. Sa croix, Échap ou un appui à côté le ferment et rendent le focus.
- Pas de second burger ou de toggle gauche. Un futur rail applicatif lateral serait declenche par un bouton dans la page, pas par un element du header.

## Variations de fond

- Le fond par défaut reprend la surface du thème à 96 %.
- `hero-transparent` (optionnel) - fond transparent par-dessus le hero. Transition vers `sticky-blanc` au scroll, declenchee via un observer sur le bord bas du hero ou via `IntersectionObserver`. Pas une autre famille de header, seulement une couche de fond differente.
- L'utilisation de `hero-transparent` est limitee au site principal et eventuellement aux pages marketing futures. Les surfaces applicatives gardent `sticky-blanc`.

## Responsive

- À partir de 1200 px, trois services au plus, « plus » compris.
- De 768 à 1199 px, deux au plus, « plus » compris.
- Sous 768 px, conserver la marque et le bouton de menu. Les seuls raccourcis admis sont ceux de HB-4.

## Questions encore ouvertes

A trancher avant implementation:

- Libelles de nav centrale par surface: valider l'inventaire actuel ou ajuster (par exemple harmoniser `A propos` / `About`, ordre, regroupements).

## Hors perimetre

- Cross-linking inter-produits via la nav centrale.
- Header "small" pour applications gourmandes.
- Personnalisation tenant white-label du header lui-meme.

Ces points pourront etre adresses dans des avenants ulterieurs.

## Implémentation commune

Utiliser `AppChrome` et `IdentityMenu` avec [les options de la barre](site-bar-api.md). Vérifier les états du menu et du volet selon [HB-1 à HB-10](principles/header-bar.md).
