# Principes Interaction — Sent Tech

- Les cibles cliquables doivent être atteignables et visibles, sans compromis de lisibilité.
- Motion uniquement quand elle sert la compréhension (progression, attente, transitions de contexte).
- `reduced-motion` actif par défaut dans les composants qui animent.
- Règle *icon-first* : les actions secondaires et répétées sont *icon-first* via `LabelledIconButton` (icône + infobulle + nom accessible, jamais une icône seule sans nom). Le libellé textuel visible est réservé à l'unique action primaire d'une surface et aux labels d'état.
- Les labels d’état et les noms d’action doivent rester textuels et lisibles sans dépendre d’une iconographie seule (texte visible sur l’action primaire et les états, infobulle et nom accessible sur les actions *icon-first*).
- Tout composant flottant (menu, popover, drawer non-modal, palette) doit se fermer au clic extérieur ET à la touche Échap : c'est une obligation du contrat de chaque overlay, pas une option.
