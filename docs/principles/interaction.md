# Principes Interaction — Sent Tech

- Les cibles cliquables doivent être atteignables et visibles, sans compromis de lisibilité.
- Motion uniquement quand elle sert la compréhension (progression, attente, transitions de contexte).
- `reduced-motion` actif par défaut dans les composants qui animent.
- Règle *icon-first* partout : toute action porte une icône. L'unique action primaire d'une surface associe une icône d'attaque (`Button` avec `icon`) et un libellé textuel visible ; les actions secondaires et répétées passent par `LabelledIconButton` (icône + infobulle + nom accessible, jamais une icône seule sans nom).
- Dans une page ou une carte, associer une icône et un texte aux états importants. Dans une liste dense, utiliser un seul signe coloré en bout de ligne avec une infobulle et un nom accessible. Chaque action garde un nom accessible.
- Tout composant flottant (menu, popover, drawer non-modal, palette) doit se fermer au clic extérieur ET à la touche Échap : c'est une obligation du contrat de chaque overlay, pas une option.

## Message alignment

Center the title, text, and action group in questions, messages, empty states, and refusals. Keep forms with a field and lists of settings aligned to the start. Use a uniform border for message surfaces and preserve the existing type sizes.

For a Modal that presents a message, set `alignment="center"`. Set `alignment="start"` to align the text and actions in forms and settings. Omitting `alignment` preserves the existing Modal layout. Supply the action buttons in the footer. ConfirmDialog applies the message layout itself.

Below 600 px, one action fills the available width. Place two actions in source order with the positive action first and the negative action second. The buttons share a single row with the positive action on the physical left, including in right-to-left languages. Library buttons carry the action class. For a custom control, put `st-phone-action` on the rendered button or link. Use `st-phone-actions` on a dedicated wrapper for a pair inside mixed slot content.

Phone actions start at 48 px tall and can grow when labels wrap. Keep each word whole and keep the button’s font size and reading direction. Actions share the available width equally when their labels fit. A word wider than its share gives that button its minimum content width, and the row can scroll horizontally if needed. Check localized labels at 320 px.

## Focus after chat updates

Use `focusChatThread(logElement)` when a program-driven update needs to focus the ChatThread log. It leaves the current scroll position in place and suppresses the log's outline until the first key press or until focus moves. Navigation into the log and controls inside it use their normal keyboard indicators.

## Badge contrast

Check every Badge foreground and background pair against WCAG AA (4.5:1) in light and dark themes. Override the two component tokens for a tone together and keep the tone's hue family.
