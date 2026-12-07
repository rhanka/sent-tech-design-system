# Principes Interaction — Sent Tech

- Les cibles cliquables doivent être atteignables et visibles, sans compromis de lisibilité.
- Motion uniquement quand elle sert la compréhension (progression, attente, transitions de contexte).
- `reduced-motion` actif par défaut dans les composants qui animent.
- Règle *icon-first* partout : toute action porte une icône. L'unique action primaire d'une surface associe une icône d'attaque (`Button` avec `icon`) et un libellé textuel visible ; les actions secondaires et répétées passent par `LabelledIconButton` (icône + infobulle + nom accessible, jamais une icône seule sans nom).
- Les labels d’état restent textuels et chaque nom d’action reste lisible sans dépendre d’une iconographie seule (icône d’attaque + libellé visible sur l’action primaire, infobulle et nom accessible sur `LabelledIconButton`, texte sur les états).
- Tout composant flottant (menu, popover, drawer non-modal, palette) doit se fermer au clic extérieur ET à la touche Échap : c'est une obligation du contrat de chaque overlay, pas une option.
