# Contrat d'alignement du header commun Sent Tech

Perimetre: contrat visuel et fonctionnel du header partage entre toutes les surfaces Sent Tech (site principal, design system docs, Sentropic, NC, et tout produit a venir). Cible une experience uniforme avec `www.sent-tech.ca` plutot que des familles separees `site public` vs `app shell`.

## Decisions de cadrage

| Sujet            | Decision                                                                 |
|------------------|--------------------------------------------------------------------------|
| Famille          | Un seul contrat commun. Pas de variante `app shell` pour l'instant.      |
| Reference visuelle | Etat blanc de `sent-tech.ca/#blog`. Le hero transparent est une variation de fond, pas une autre famille. |
| Logo             | Bloc marque uniforme: logo SENT carre + titre/sous-titre du service. Pour les docs: `Sentropic` / `Design System`. Le texte reste du HTML, pas integre dans l'asset logo. |
| Favicon          | `SENT-logo-squared.svg` sur toutes les surfaces. Pas de favicon dedie par produit. |
| Zone droite      | Ordre fixe `services → sûreté → langue → identité`, défini par `docs/principles/header-bar.md`. Pas de bouton d'identité sur un site sans comptes. |
| Bouton de menu   | Dans la zone de navigation, jamais à droite des services. Uniforme sur toutes les surfaces. Les rails applicatifs latéraux (ex: NC) sont ouverts par un contrôle interne à la page. |
| Nav centrale     | Contextuelle par surface. Seuls le pattern visuel (typo, espacement, alignement, hover) et le slot horizontal sont partages. Libelles par surface a valider. |

## Anatomie

Trois zones horizontales:

1. `Gauche` - logo SENT carre + titre/sous-titre du service. Cliquable, ramene au point d'entree du produit.
2. `Centre` - nav contextuelle horizontale. Les libelles dependent du produit.
3. `Droite` - services, sûreté, langue, identité, dans l'ordre fixe de `docs/principles/header-bar.md`.

En desktop, les trois zones s'alignent sur une seule ligne. En mobile, la navigation se replie derrière son bouton; services, sûreté, langue et identité restent dans la barre.

## Tokens et metriques

- Hauteur standard desktop: `5rem` (80px). Variable: `--sent-header-height`. Aligne sur `www.sent-tech.ca` (`h-20` Tailwind). Le docs actuel est a `4rem` et doit migrer.
- Hauteur standard mobile (<768px): `4rem` (64px) au minimum, barre collante (`position: sticky`) à toute largeur; une seconde ligne plutôt qu'un contenu coupé.
- Padding horizontal: `1.5rem` desktop, `1rem` mobile.
- Fond `sticky-blanc`: `rgb(255 255 255 / 0.96)` avec `border-bottom: 1px solid var(--sent-border-subtle, #e2e8f0)`.
- Fond `hero-transparent`: transparent jusqu'au depart du hero, transition `background-color 200ms ease` au scroll vers `sticky-blanc`. Le contour, la typo et le layout restent identiques.
- z-index header: `30` minimum, au-dessus des contenus de page. Aucun calque de la page ne couvre une barre qui porte un bouton de sûreté.

## Logo

Structure standard, uniforme sur toutes les surfaces:

```
[Logo SENT carre] [Titre service]
                  [Sous-titre service]
```

- Asset: `SENT-logo-squared.svg` (marque carree) ou export bitmap equivalent selon dispo locale, taille `2rem` desktop / `1.75rem` mobile.
- Sur fond transparent du hero (variante `hero-transparent`), filtre `brightness(0) invert(1)` pour passer en blanc; sur fond `sticky-blanc`, couleur native.
- Le logo est dans un `<a>` qui pointe vers le point d'entree du produit local.
- **Intégrité Visuelle du Logo** : Il est strictement interdit d'appliquer un rognage arrondi (`border-radius`) ou un recadrage sur l'icône ou le wordmark de marque SENT. Le logo conserve ses proportions rectangulaires ou carrées d'origine sans aucune altération de ses angles.
- **Libelle de service dans le header**: le titre et le sous-titre du service apparaissent a droite du logo carre. Le but est d'identifier clairement la surface active sans multiplier les assets de marque. Exemple docs: `Sentropic` en titre, `Design System` en sous-titre.

### Favicon

`SENT-logo-squared.svg` sur toutes les surfaces, declare via `<link rel="icon" href="/SENT-logo-squared.svg" type="image/svg+xml" />` dans le `app.html` / `index.html` correspondant. Pas de favicon `Design System` ou `Sentropic` dedie.

## Nav centrale

- **Pattern de style strict (Validé)** :
  - **Forme** : Style strictement carré, sans aucun arrondi (`border-radius: 0`).
  - **État Sélectionné / Actif** : L'item sélectionné est mis en valeur de manière élégante par un **soulignement** (bordure inférieure d'accent colorée de 2px, `border-bottom: 2px solid var(--st-semantic-action-accent, #2563eb)`).
  - Hover : Léger fond translucide `--sent-surface-subtle` sans arrondi.
- Largeur des libelles: courts, un seul mot ou deux quand possible.
- Le contenu de la nav est defini par chaque surface. Pas de cross-link inter-produits dans la nav centrale au moment de ce contrat - eventuellement ajoute plus tard via un dropdown `Produits SENT` dans la zone droite.

Inventaire actuel des nav centrales par surface (etat 2026-05):

| Surface                | Items                                                                 |
|------------------------|-----------------------------------------------------------------------|
| `www.sent-tech.ca`     | Services, Secteurs, Valeurs, Blog, A propos, Contact                  |
| `design-system.sent-tech.ca` | Fondations, Composants, Tokens, Themes, Contrats                  |
| `top-ai-ideas.sent-tech.ca` (Sentropic) | Accueil, Dossiers, Organisations, Cas d'usage, Matrice, Tableau de bord |
| `nc.sent-tech.ca`      | Defini par l'application (sections internes).                          |

## Zone droite

Ordre fixe de gauche à droite, à toute largeur (règles HB-1 à HB-8 de `docs/principles/header-bar.md`):

1. `Services` (optionnels) - ce que la page permet au lecteur, puis version, thème, mode de couleur, liens externes et « plus ».
2. `Sûreté` (optionnelle) - un bouton qui arrête un effet réel, avec icône et libellé, uniquement sur les sites concernés.
3. `Langue` - `globe` et code courant; français, anglais, « Langue du navigateur ».
4. `Identité` (conditionnelle) - un bouton rond; connexion, compte et déconnexion vivent uniquement dans son panneau.

Pas de slot vide quand `Identité` n'est pas applicable: la langue est alors la dernière.

## Burger mobile

- Position: dans la zone de navigation, avant les services.
- Icone: `Menu` Lucide, `aria-label="Menu"` localise.
- Ouverture: panneau déroulant sous le header. Contenu: la navigation seule.
- Pas de second burger ou de toggle gauche. Un futur rail applicatif lateral serait declenche par un bouton dans la page, pas par un element du header.

## Variations de fond

- `sticky-blanc` (defaut) - fond blanc opaque, applique sur toutes les pages sauf eventuellement le tout debut d'un hero plein bord.
- `hero-transparent` (optionnel) - fond transparent par-dessus le hero. Transition vers `sticky-blanc` au scroll, declenchee via un observer sur le bord bas du hero ou via `IntersectionObserver`. Pas une autre famille de header, seulement une couche de fond differente.
- L'utilisation de `hero-transparent` est limitee au site principal et eventuellement aux pages marketing futures. Les surfaces applicatives gardent `sticky-blanc`.

## Responsive

- `>= 1200px`: layout trois zones complet, 3 services au plus.
- `768px <= largeur < 1200px`: 2 services au plus, puis repli dans l'ordre de HB-7.
- `< 768px`: barre collante, navigation derrière son bouton; services, sûreté, langue et identité restent visibles, au besoin sur une seconde ligne.

## Questions encore ouvertes

A trancher avant implementation:

- Bouton de menu: tranché, zone de navigation (`docs/principles/header-bar.md`).
- Libelles de nav centrale par surface: valider l'inventaire actuel ou ajuster (par exemple harmoniser `A propos` / `About`, ordre, regroupements).

## Hors perimetre

- Cross-linking inter-produits via la nav centrale.
- Header "small" pour applications gourmandes.
- Personnalisation tenant white-label du header lui-meme.

Ces points pourront etre adresses dans des avenants ulterieurs.

## Sources et fichiers de reference

- Design system docs: `apps/docs/src/routes/+layout.svelte`, `apps/docs/src/app.css`.
- Sentropic: `../sentropic/ui/src/lib/components/Header.svelte`.
- NC: `../nc-fullstack/ui/src/routes/Header.svelte`, `../nc-fullstack/ui/src/routes/Menu.svelte`.
- Sent Tech Forge (site principal): `../sentech-forge/src/components/Navigation.svelte`, `../sentech-forge/src/components/LanguageSwitcher.svelte`.

## Prochaines etapes

1. Decliner ce contrat dans un composant `Header` du design system avec slots typiques (`brand`, `nav`, `utility`).
2. Aligner progressivement chaque surface sur le composant DS ou sur le contrat, en commencant par le design system docs.
3. Mesurer l'ecart sur Sentropic, NC et Forge dans une mise a jour de `docs/sentropic-alignment-inventory.md`.
