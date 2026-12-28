# Site bars, panels and modal dialogs

Use the [header bar contract](principles/header-bar.md) to choose the controls for a site. Supply localized names, real destinations and the state of the open pane. The host owns navigation, authentication, language persistence and confirmation of any stop request.

## Component availability

The table lists all changed public components. A “missing” entry means the library has no counterpart. The React column includes the standalone React package. The Preact package also emits a React build.

| Components | Svelte | Vue | React | Preact | Angular |
| --- | --- | --- | --- | --- | --- |
| AppChrome, AppHeader, IdentityMenu | Yes | Yes | Yes | Yes | Yes |
| AppShell, NavShell, NavRail, IconButton | Yes | Yes | Yes | Yes | Yes |
| Menu, MenuPopover, OverflowMenu, Popover | Yes | Yes | Yes | Yes | Yes |
| Drawer, Modal | Yes | Yes | Yes | Yes | Yes |
| PanelStack, PanelSection | Yes | Yes | Yes | Yes | Yes |
| Textarea, CodeSnippet | Yes | Yes | Yes | Yes | Yes |
| AgentRow, PaneSign, ScopePanel | Yes | Yes | missing | missing | missing |
| ChatQuestion, ChatPermissionRequest | Yes | missing | missing | missing | missing |
| mountModal (DOM entry) | Yes | missing | missing | missing | missing |

`PaneSign` is now a named export in the two libraries that implement it. `ChatRequestCard` and `ChatRequestActions` are private Svelte layout helpers shared by the two request components. `ModalHost` is the internal adapter for the DOM entry point. `PanelStackFixture` is a test fixture. The generated Lucide glyphs are icon assets. The chat custom elements continue to consume the shared request styles.

## Site bar

Boolean options default to false unless stated otherwise. Use snippets in Svelte, named slots in Vue and nodes in JSX. In Angular, pass template references for `identity`, `mobileIdentity` and `extraSelectors`. Project AppHeader content with `slot="logo"`, `slot="nav"` (or `"navigation"`), `slot="actions"` and `slot="drawer"`. Event callbacks inside action records use `onclick` in Svelte and `onClick` in Vue, JSX and Angular.

| Component and input | Behaviour |
| --- | --- |
| AppChrome `siteBar` | Opts into the site layout with centred navigation and a right-hand phone drawer. Providing `services` (even an empty array) or mobile identity also opts in. Set `navAlign` to `start` or `center` to override alignment. |
| AppChrome `services` | Ordered array of `ChromeAction` records. Put overflow entries in an action's `items`. The host chooses which services to expose at each width. |
| AppChrome `mobileIdentity` | Content at the end of the phone drawer, defaulting to `identity`. Use `#mobile-identity` in Vue and `[mobileIdentity]="account"` with `<ng-template #account>` in Angular. Use an accordion IdentityMenu here. |
| AppChrome `closeLabel`, `modeLabel` | Localized name of the drawer close button and label of the appearance choice. Continue to control the drawer with `mobileMenuOpen` and the mobile menu toggle callback. |
| AppChrome `nav[].titleOnly` | Show the document title in the wide bar and keep its link in the phone drawer. |
| AppHeader `siteBar`, `navLabel` | Apply site control, navigation and focus styling and name the navigation landmark. Set `navAlign` to `start` or `center`. The default landmark name is “Primary”. |
| AppHeader `compact` | Show the menu button and hide desktop navigation and actions, even without `siteBar`. Supply drawer content and toggle `menuOpen` in response to `onMenuToggle` (Angular `(menuToggle)`, Vue `@menu-toggle`). |
| IdentityMenu `siteBar` | Use with `compact` in the wide bar to show only initials in a framed square. The site menu uses neutral sign-out. Only supplied device and settings destinations are listed. The original layout remains available when no site inputs are set. |
| IdentityMenu `actions` | Ordered records with a `label`, optional `icon` and click callback. Render after account links and before sign-out. Use the callback to open the stop review. |
| IdentityMenu `accountLabel`, `defaultOpen` | Supply a localized account name or initially expand the uncontrolled menu. Controlled `open` takes precedence. Providing actions or a label, or setting `defaultOpen` true, selects site styling. |
| IdentityMenu `compact`, `size` | All five libraries support the compact trigger and touch sizing. `size="default"` keeps the standard frame. `size="touch"` enlarges the control itself for use outside the site bar. |
| Menu `items[].selected` | A selected option also exposes `aria-current="true"`. Selection is independent of which submenu is open. |

### ChromeAction

Give each action a localized `label` and an `icon` (a component in Svelte, a node in JSX, text in Vue, or text or a template reference in Angular). Vue also supports scoped slots `#service-icon` and `#service-indicator` receiving `service`. A positive `count` is included in the button name. Use `indicator` for a visual status and `description` for its accessible explanation. Set `mobileBar` to keep the action beside the phone menu and omit it from the drawer. Use `opensDialog` for a dialog trigger. Supply a click callback for a command or `items` for a group of commands.

## Pane layout and keyboard access

| Component and input | Behaviour |
| --- | --- |
| AppShell `panelCollapse="none"` | Keep the panel layout and resize handles at compact widths. The host manages folding. Existing stack and accordion options remain available. |
| AppShell `panelResizeStep` | Number of pixels per keyboard resize step. Defaults to 16. |
| AppShell `navigationResizeLabel`, `primaryRailLabel` | Name the navigation splitter and primary rail landmark. The supplied rail label now also applies to the wide layout. |
| NavShell `flush` | Remove the surrounding spacing so the pane can meet its container edges. The body and footer occupy separate rows. Angular NavShell and NavRail both take a template reference for `footer`. |
| IconButton `href` | Render a native link with the same icon, accessible name and hit area. Angular forwards `target`, `rel`, `download` and `id` to the link. Omit `href` for a button. If a caller also passes `disabled=true`, the result is a disabled button without an `href`. |
| NavRail `iconOnly` | Keep each action's accessible name while hiding the visible label. Supply icons for the items. Uses small ghost IconButtons with separate touch areas. Icon shortcuts pass the activation event as a second argument to `onItemSelect` (Vue `itemSelect`). A keyboard click has `detail === 0`. Labelled items keep their single argument. In Angular, use `[onItemSelect]` for both arguments. The existing `(itemSelect)` output emits only the ID. |
| NavRail `items[].indicator`, `items[].description` | Draw a status next to the icon and associate its text with the item using `aria-describedby`. Call `focusItem(id)` on the component reference to restore focus after folding. |
| Drawer `siteBar`, `fullBleed` | Use `siteBar` for the site close icon. With `fullBleed`, omit the built-in heading and close button and remove body padding. Keep the dialog title for assistive technology and supply a visible close action. |
| PanelStack `banded` | Give collapsible headers a leading disclosure triangle and a full-width click target and focus ring. Trailing actions stay independent. The fixed primary heading stays plain. |
| PanelStack `shape="independent"` | Allow any combination of sections to be open, including none. Toggling one section leaves the rest unchanged. |
| PanelStack `openSections` | Array of expanded IDs for independent mode, initially empty. Use `bind:openSections` in Svelte, `v-model:openSections` in Vue or `openSections` with `onOpenSectionsChange` in JSX. Use `defaultOpenSections` to initialize uncontrolled Vue, Angular or JSX state. Vue also emits `openSectionsChange`. Angular supports `[(openSections)]`, `[defaultOpenSections]` and `(openSectionsChange)`. |
| PanelSection `compact`, `basis` | Reduce header spacing and optionally give the expanded section a CSS flex basis such as `14rem`. Call `focus()` on the section reference to focus its disclosure button. |
| Textarea `bare` | A transparent, borderless input for a composite editor. The parent must draw a visible focus ring, for example with `:focus-within`. |
| CodeSnippet `compact` | Use a denser code block within a request card. |

### Agent and scope lists

- `AgentRow.compact` selects the dense row. Supply a `tool` snippet or Vue slot and an `activity` sign. Activity accepts the existing status values and `done`, `background`, `loop` or `paused`. A pending decision takes priority.
- `PaneSign.state` accepts those four additional values. Supply matching localized entries in `labels`. Use `compact` for the dense glyph and its accessible status. The original status presentation remains the default.
- `ScopePanel` accepts `context` on decision and tracking records and `sign` on tracking records. `decisionLabels` supplies names for the signs. Passing `words` selects the dense presentation. Its optional keys are `decisions`, `tracking`, `activityTabs`, `kindLabel`, `answer`, `noDecisions` and `noTracking`. The host still controls the active tab and supplies filtered records.

### Conversation requests

`ChatQuestion.compact` and `ChatPermissionRequest.compact` select the dense card. At a card width of at least 32 rem, compact actions are centred. Completed responses can fold into a one-line receipt. Open the receipt for details. For permissions the chosen action and the host's applied or denied outcome determine the receipt.

For a question pass `answers` with the applied outcome. A selection is `{ fieldId, type: "selection", optionIds }` and free text is `{ fieldId, type: "text", text }`. IDs refer to the original offer. Set `fields[].options[].recommended` to add a hint and `labels.recommended` to translate it. A hint never selects an option. Pending, uncertain and unavailable responses do not produce a success receipt.

## Modal from plain JavaScript

The browser entry includes the compiled dialog and its component styles. It uses the host's design tokens. A host can pass plain text or move a DOM node with its existing event listeners into the body or footer.

```js
import { mountModal } from "@sentropic/design-system-svelte/modal"

const confirm = document.createElement("button")
confirm.textContent = "Confirm"
const dialog = mountModal(document.querySelector("#dialogs"), {
  title: "Stop session",
  open: false,
  body: "The session will disconnect. You can reconnect later.",
  footer: confirm,
  closeLabel: "Cancel",
  onclose: () => console.log("Cancelled")
})

document.querySelector("#review").onclick = () => dialog.open()
confirm.onclick = () => {
  confirm.disabled = true
  dialog.update({ preventDismiss: true })
  stopSession().then(() => dialog.close()).finally(() => {
    confirm.disabled = false
    dialog.update({ preventDismiss: false })
  })
}
// When the host is removed, await dialog.unmount()
```

`mountModal(target, options)` requires a `title` and opens immediately unless `open` is false. `description` adds supporting text, `class` adds dialog classes and `closeLabel` names the explicit close button. `body` and `footer` accept a string or a Node. Strings are text. `open(patch?)` and `update(patch)` preserve unspecified options. `close()` hides the dialog for reuse. Only a user dismissal calls `onclose`. Await `unmount()` to dispose of the host.

The standalone entry bundles its Svelte runtime and styles. The package retains its required Svelte peer so component consumers still get dependency warnings. Package managers may therefore install Svelte even for DOM-only use.

Supplying a node moves it from its original parent and preserves listeners. Closing, replacing content or unmounting does not put it back. Keep a reference if you need to reattach it. Never pass the target or an ancestor of the target as content. After disposal starts, calls to `open`, `update` and `close` are ignored and repeat calls to `unmount` return the same promise.

### Modal options

| Option | Svelte default | Angular, Vue, React and Preact default | DOM default | Effect |
| --- | --- | --- | --- | --- |
| `closeOnOutsideClick` | true | false | true | Request close on a click directly on the backdrop. |
| `dismissible` | true | true | true | Set to false to disable Escape and backdrop dismissal while keeping the explicit close button. |
| `preventDismiss` | false | false | false | Disable Escape and backdrop dismissal and remove the close button. Takes precedence over both options above. Provide an accessible way to complete the step. The host can still close the dialog. |
| `lockScroll` | false | true | true | Lock body scrolling while any open layer requests it. |
| `zIndex` | theme | theme | theme | Override the backdrop stacking level. |

## Effects on existing consumers

- A mounted open Modal makes sibling subtrees inert, including new siblings. Mark a small host surface such as a toast portal with `data-st-modal-allow` to keep it usable. Position interactive portals above the backdrop. Live regions with `role="status"`, `role="alert"`, `role="log"` or an active `aria-live` value stay available. A lower `aria-modal="true"` dialog stays inert, including its marked surfaces and live regions.
- The host page's exemption scan only sees light DOM. For a portal or announcer inside an open or closed shadow root, put `data-st-modal-allow` on its dedicated shadow host in the light DOM. This exempts the entire host, so keep unrelated controls outside it.
- Only the top dialog handles Escape and Tab. Tab navigation includes open shadow roots and editable content and skips fully transparent controls. The trap cannot enumerate controls inside a closed shadow root. Give its host a focusable entry point and manage internal navigation in the component. Isolation and scroll locking start on the client at hydration. Mount stacked dialogs in separate hosts. The layer temporarily enables an initially inert mount point, then restores host inert values, including changes made while open.
- In a Modal or Drawer, Escape closes an open menu or popover and returns focus to its trigger. The next Escape dismisses the panel. A Modal with `dismissible=false` or `preventDismiss=true` leaves unhandled Escape events available to host shortcuts. For controlled Popover state, use `bind:open` in Svelte, `v-model:open` in Vue, `[(open)]` in Angular or `onOpenChange` in React and Preact.
- Update controlled state in response to the close event. Closing restores the opener unless focus moved elsewhere, including in the close handler.
- Angular uses the `(close)` output for Modal and Drawer. **Breaking change for Angular Modal** — backdrop clicks previously requested dismissal and body scrolling stayed unlocked. The new defaults ignore backdrop clicks and lock scrolling. To keep the previous behavior, add `[closeOnOutsideClick]="true" [lockScroll]="false"` to `<st-modal>`.
- An open drawer moves focus into the panel and restores it when closed. Angular Drawer leaves Escape available to the host when nobody listens to `(close)`. The standard close glyph is `x` across all five frameworks. A selected menu item now announces its current state. AppShell honours a customized rail label on desktop.
- Existing layouts keep their alignment and density until a site or compact option is supplied. Existing services and account handlers remain host-owned.

For automated checks, declare `colorMode` as a bar control and `stop` as a review action in identity. Supply the review selector and a submission counter to the browser check. The former `safety` expectation is supported for explicitly checking legacy bars. The default inline audit and `align --a11y` keep their 44 px target. For an explicit 24 px check, pass `{ rules: [touchTarget24Rule] }` to `audit`. This separate rule does not replace HB-2. The header probe checks 36 px frames and samples four points around each touch control to estimate its 44 px hit area. Overlays or gaps between samples can affect this estimate.
