# Principes Interaction — Sent Tech

- Les cibles cliquables doivent être atteignables et visibles, sans compromis de lisibilité.
- Motion uniquement quand elle sert la compréhension (progression, attente, transitions de contexte).
- `reduced-motion` actif par défaut dans les composants qui animent.
- Règle *icon-first* partout : toute action porte une icône. L'unique action primaire d'une surface associe une icône d'attaque (`Button` avec `icon`) et un libellé textuel visible ; les actions secondaires et répétées passent par `LabelledIconButton` (icône + infobulle + nom accessible, jamais une icône seule sans nom).
- Dans une page ou une carte, associer une icône et un texte aux états importants. Dans une liste dense, utiliser un seul signe coloré en bout de ligne avec une infobulle et un nom accessible. Chaque action garde un nom accessible.
- Tout composant flottant (menu, popover, drawer non-modal, palette) doit se fermer au clic extérieur ET à la touche Échap : c'est une obligation du contrat de chaque overlay, pas une option.
