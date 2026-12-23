# Header bar policy

Binding for Pages, Remote, games and sign-in.

Each site has one bar, drawn by the design system. A page shown inside another site uses the bar of that site. One order, the same in the document, on screen and with the Tab key:

`brand → navigation → services → safety → language → identity`

```
1440 px  (S) Sentropic Remote                                   [siren Stop all]  [globe EN]  (FA)
 768 px  (S) Sentropic Remote                [siren Stop all]  [globe EN]  (FA)
 412 px  (S) Remote    [siren Stop all] [EN] (FA)
1440 px  (S) Sentropic Pages  navigation    [message-square 3] [share] [...]  [globe EN]  (FA)
 412 px  (S) Pages  [menu]  [message-square 3] [...] [EN] (FA)
```

| Zone | Holds | Never |
|---|---|---|
| Brand | logo, « Sentropic », product name; one link to the site's entry | the title of an item, a second logo |
| Navigation | real destinations of the site; one `menu` button on a narrow screen | empty or placeholder links |
| Services | what this page lets the reader do; also version, theme, colour mode, external links, « more » | language, account, sign-out |
| Safety | one button that stops a real effect, only on the sites that have one | a place in a menu, a dead state, an effect without review |
| Language | `globe` and the current code; French, English, « Browser language » | the account panel |
| Identity | one round button | e-mail, organisation or sign-out outside its panel |

**HB-1 Order.** Nothing stands right of identity. Only identity stands right of language. This holds at every width, with menus open or closed. When the bar takes two rows, they are read from top to bottom. No reordering by style. No control appears twice.

**HB-2 Icons first.** Every action of the bar is an icon with a touch area of 44 × 44 px, a tooltip in the reader's language, and an accessible name that says the whole action (« Stop all remote control »). Keyboard focus and a long press show the tooltip and trigger nothing. Visible text in the bar: brand, navigation, language code, a count, the safety label.

**HB-3 Safety.** Icon and label of 1 to 3 words, at every width. One tap shows the review, from any page, menu, drawer or error, before the rest of the page has loaded. The tap never submits. Pressed again, the button returns to the review or to its progress. It is never disabled, and nothing covers it: menus open under the bar, and the review opens in the page.

**HB-4 Number.** From 1200 px: 3 services at most, « more » included. Below: 2, « more » included. « More » exists only when it holds something. Each of its lines has an icon and a text.

**HB-5 Identity.** One component owns sign-in, account and sign-out, with their waiting and failed states. Signed out: `user-round`; it opens the sign-in panel, passkey first, with only the methods that exist. On the sign-in site the same panel is already open in the page. A site that requires sign-in keeps sending the reader there, and back. Signed in: initials; the panel holds name, e-mail, a readable organisation when known, real links only, and sign-out last. A failed sign-out keeps the session and offers to try again. A site without accounts has no identity button, and language is last.

**HB-6 Language.** The reader's explicit choice, else the first language of the browser's list whose base tag is exactly `fr` or `en`, else French. « Browser language » clears the choice. A detected language is never saved. The same rule and one catalogue serve the page, the components, the names, the tooltips, the errors, the sign-in site and the passkey pages. A change reloads nothing and keeps the text being written, the connection and the control. The language never travels with a credential, a ticket or an address.

**HB-7 Narrow screens.** What gives way, in this order: services after the first, into « more »; navigation, into its button; brand words, leaving the logo and its name; the last service, into « more »; then a second row, brand and navigation above, the full rest below. Nothing is cut. Safety with its label, language and identity stay together and visible while scrolling, with text at 200 % and with the keyboard open. The bar respects the safe areas of the device.

**HB-8 Menus and states.** A menu closes with Escape and with a tap outside, and gives the focus back to its button. A tap on the safety button closes any menu and shows the review with that same tap. A service shows pressed, open, busy and count. A wait shows in the button that caused it.

**HB-9 What a site may not do.** Show a control it has not declared. Style `st-appChrome`, `st-appHeader` or `st-identityMenu`. Change the order. Write a word outside the catalogue. Offer sign-in or sign-out elsewhere.

**HB-10 Limits.** This rule covers the pages of our sites. It covers neither the windows of the browser nor the passkey sheet of the device. A need that does not fit changes this rule and its test in the design system, never one site.

**Conformance.** For each state, a site declares what its bar must contain: the names, in order, in French and in English. This list is written by hand, never read from the page. Two checks compare the page with it.

- *Structure*, without a browser: every control of the bar, declared or not; order in the document; missing, unknown or repeated control; account data or sign-out outside identity; text that is not allowed.
- *Browser*: order of the visible boxes, row by row; order of Tab and Shift+Tab; 44 px; nothing cut, covered or overlapping; menus; a first tap on safety shows the review with no request sent.

Widths 390, 412, 767, 768, 769, 1199, 1200 and 1440 px, in French and English, text at 100 and 200 %. States: signed out, signing in, signed in, signing out, failed, menu open. A check that cannot run fails.

| Site | Services | Safety | Identity |
|---|---|---|---|
| Pages | comments with count, share, more | none | signed in or out |
| Remote | none | Stop all | signed in |
| Game | sound, help, or none | none | often signed out |
| Sign-in | none | none | panel open in the page |
