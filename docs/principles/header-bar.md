# Site header bar

This contract applies to Pages, Remote, games, sign-in and the design system site.

Use `AppChrome` with `IdentityMenu` in [site bar mode](../site-bar-api.md). The visual reference is the bar on design-system.sent-tech.ca in the Sent Tech theme in light and dark mode. This contract also applies to the reference site.

**brand → navigation → services → colour mode → language → identity**

```text
1440 px  [#] Sentropic Design System    Foundations  Components    [Search] [Stack] [Theme] [Sun] [EN ▾] [AB]
1024 px  [#] Sentropic Pages                   Title              [3] [More] [Sun] [EN ▾] [AB]
 768 px  [#] Sentropic Remote                                     [Sun] [EN ▾] [AB]
 412 px  [#] Sentropic Remote                                     [Menu]
```

| Zone | Content | Exclude |
| --- | --- | --- |
| Brand | Square mark and service name linking home | Page controls |
| Navigation | Product links or the current document title | Page panel toggles |
| Services | Page actions, search, version, theme, external links and More | Language, account and sign-out |
| Colour mode | One button for light, dark or the device setting | A choice hidden in More on wide screens |
| Language | Globe, current code and arrow opening French, English and Browser language | Country flags |
| Identity | Framed square matching its neighbours, with initials in an inner square or a user icon when signed out | A circle, or personal details and sign-out outside the menu |

**HB-1 Order.** From 768 px use one row in the order above. Language follows colour mode. Identity, when present, is last. Keep the same document, visual and focus order with menus open or closed. Never render a control twice in the active layout.

**HB-2 Size and names.** Draw each icon in a 36 × 36 px frame with radius `--st-radius-md`, a 1 px `--st-semantic-border-subtle` border and 8 px between frames. On touch screens the hit area is 44 × 44 px without enlarging the drawing. This rule applies only to bar controls. Give each action a localized tooltip and an accessible name describing the whole action. Focus or a long press reveals the tooltip without activating the action. Only the brand, navigation, language code and counts use visible text in the bar.

**HB-3 Stopping.** Put any stop action inside identity, including in the phone pane. Never put it directly on the bar. Use the power icon, normal text colour and a localized label naming the effect, such as “Stop Remote”. One activation opens a review explaining what stops, what continues and how to resume. Only confirmation sends the request. Use the same name for the action, review and result.

**HB-4 Services.** Allow up to three services from 1200 px and two at 768–1199 px, including More. At the middle width put overflow after the first service into More. Show More only with entries, each with an icon and label. Below 768 px move services into the pane by default. A product can reserve up to two phone shortcuts next to Menu using `mobileBar`. Omit those actions from the pane.

**HB-5 Identity.** Keep the same button size in both states. Signed out, the user menu offers sign-in with a passkey first and only supported methods. The sign-in page already shows this panel. Keep existing redirects and return destinations. Signed in, show initials on the button. The menu contains name, email, readable organization when known, real links, the optional stop action and sign-out last in normal text colour. Show pending and failure states. A failed sign-out preserves the session and offers retry. Omit identity on sites without accounts.

**HB-6 Language.** Use the explicit choice, then the first browser language with base tag `fr` or `en`, then French. Browser language clears the choice. Never save a detected language. Share the catalogue across the page, components, names, tooltips, errors, sign-in and passkey pages. Switch without reloading, losing drafts, disconnecting or moving focus. Keep language separate from credentials, tickets and addresses.

**HB-7 Narrow screens.** Below 768 px keep one sticky row with the brand at left, optional shortcuts and Menu at far right. Move the language code and avatar into the right pane. The pane contains navigation, services with icons and labels, colour mode, language and identity including stop and sign-out. Leave part of the page visible. Scroll the pane independently and respect device safe areas. Close with the cross, Escape or an outside tap and restore focus. A page control opens the separate page pane from the left. Opening either pane closes the other. Keep content reachable at 200% text size and with the keyboard open.

**HB-8 Menus and states.** Escape and outside taps close a menu and restore focus to its trigger. Expose pressed, open, busy and count states. Show pending work on the originating control.

**HB-9 Site responsibilities.** Declare all actions, use the shared catalogue and keep sign-in and sign-out inside identity. Use the shared components without private copies of their styles, selectors that restyle them or CSS reordering. This includes the design system site.

**HB-10 Scope.** This rule covers site content. Browser windows and device passkey sheets are outside its scope. Extend the design system rule and tests for new needs.

## Conformance

Declare localized names in expected order for each state independently of the rendered page. Check document order, missing, undeclared or duplicate controls, visible labels and the placement of personal details. In a browser check visual order, forward and reverse tabbing, frame and touch sizes, clipping, overlap, menus and the side pane. Verify that opening a stop review sends no request. Compare light and dark renderings to the reference.

Test at 390, 412, 767, 768, 769, 1199, 1200 and 1440 px in French and English, at 100% and 200% text size. Cover signed out, signing in, signed in, signing out, failure and open menus. A skipped check cannot establish conformance.

| Site | Services | Stop in identity | Identity |
| --- | --- | --- | --- |
| Documentation | Search, framework, theme | None | Signed in or out |
| Pages | Counted comments, share, more. Only comments stay on the phone bar | None | Signed in or out |
| Remote | Up to two designated phone shortcuts | Stop Remote | Signed in |
| Game | Sound, help or none | None | Often signed out |
| Sign-in | None | None | Panel open on page |
