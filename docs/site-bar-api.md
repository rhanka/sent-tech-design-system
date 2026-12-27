# Site bars, panels and modal dialogs

Use the [header bar contract](principles/header-bar.md) to choose the controls for a site. Supply localized names, real destinations and the state of the open pane. The host owns navigation, authentication, language persistence and confirmation of any stop request.

## Component availability

The table lists all changed public components. A dash means that the library has no counterpart. The React column includes the standalone React package. The Preact package also emits a React build.

| Components | Svelte | Vue | React | Preact |
| --- | --- | --- | --- | --- |
| AppChrome, AppHeader, IdentityMenu, Menu | Yes | Yes | Yes | Yes |
| AppShell, NavShell, NavRail, Drawer | Yes | Yes | Yes | Yes |
| PanelStack, PanelSection | Yes | Yes | Yes | Yes |
| Modal, Textarea, CodeSnippet | Yes | Yes | Yes | Yes |
| AgentRow, PaneSign, ScopePanel | Yes | Yes | — | — |
| ChatQuestion, ChatPermissionRequest | Yes | — | — | — |

`PaneSign` is now a named export in the two libraries that implement it. `ChatRequestCard` and `ChatRequestActions` are private Svelte layout helpers shared by the two request components. `ModalHost` is the internal adapter for the DOM entry point. `PanelStackFixture` is a test fixture. The generated Lucide glyphs are icon assets. The chat custom elements continue to consume the shared request styles.

## Site bar

Boolean options default to false unless stated otherwise. Use snippets in Svelte, named slots in Vue and nodes in JSX. Event callbacks inside action records use `onclick` in Svelte and `onClick` in Vue and JSX.

| Component and input | Behaviour |
| --- | --- |
| AppChrome `siteBar` | Opts into the site layout with centred navigation and a right-hand phone drawer. Providing `services` (even an empty array) or mobile identity also opts in. Set `navAlign` to `start` or `center` to override alignment. |
| AppChrome `services` | Ordered array of `ChromeAction` records. Put overflow entries in an action's `items`. The host chooses which services to expose at each width. |
| AppChrome `mobileIdentity` | Content at the end of the phone drawer, defaulting to `identity`. Use `#mobile-identity` in Vue. Use an accordion IdentityMenu here. |
| AppChrome `closeLabel`, `modeLabel` | Localized name of the drawer close button and label of the appearance choice. Continue to control the drawer with `mobileMenuOpen` and the mobile menu toggle callback. |
| AppChrome `nav[].titleOnly` | Show the document title in the wide bar and keep its link in the phone drawer. |
| AppHeader `siteBar`, `navLabel` | Apply site control, navigation and focus styling and name the navigation landmark. Set `navAlign` to `start` or `center`. The default landmark name is “Primary”. |
| IdentityMenu `siteBar` | Use with `compact` in the wide bar to show only initials in a framed square. The site menu uses neutral sign-out. Only supplied device and settings destinations are listed. The original layout remains available when no site inputs are set. |
| IdentityMenu `actions` | Ordered records with a `label`, optional `icon` and click callback. Render after account links and before sign-out. Use the callback to open the stop review. |
| IdentityMenu `accountLabel`, `defaultOpen` | Supply a localized account name or initially expand the uncontrolled menu. Controlled `open` takes precedence. Providing actions or a label, or setting `defaultOpen` true, selects site styling. |
| IdentityMenu `compact`, `size` | The compact trigger and touch sizing are also available in Vue and JSX. `size="default"` keeps the standard frame. `size="touch"` enlarges the control itself for use outside the site bar. |
| Menu `items[].selected` | A selected option also exposes `aria-current="true"`. Selection is independent of which submenu is open. |

### ChromeAction

Give each action a localized `label` and an `icon` (a component in Svelte, a node in JSX or text in Vue). Vue also supports scoped slots `#service-icon` and `#service-indicator` receiving `service`. A positive `count` is included in the button name. Use `indicator` for a visual status and `description` for its accessible explanation. Set `mobileBar` to keep the action beside the phone menu and omit it from the drawer. Use `opensDialog` for a dialog trigger. Supply a click callback for a command or `items` for a group of commands.

## Pane layout and keyboard access

| Component and input | Behaviour |
| --- | --- |
| AppShell `panelCollapse="none"` | Keep the panel layout and resize handles at compact widths. The host manages folding. Existing stack and accordion options remain available. |
| AppShell `panelResizeStep` | Number of pixels per keyboard resize step. Defaults to 16. |
| AppShell `navigationResizeLabel`, `primaryRailLabel` | Name the navigation splitter and primary rail landmark. The supplied rail label now also applies to the wide layout. |
| NavShell `flush` | Remove the surrounding spacing so the pane can meet its container edges. |
| NavRail `iconOnly` | Keep each action's accessible name while hiding the visible label. Supply icons for the items. |
| NavRail `items[].indicator`, `items[].description` | Draw a status next to the icon and associate its text with the item using `aria-describedby`. Call `focusItem(id)` on the component reference to restore focus after folding. |
| Drawer `siteBar`, `fullBleed` | Use `siteBar` for the site close icon. With `fullBleed`, omit the built-in heading and close button and remove body padding. Keep the dialog title for assistive technology and supply a visible close action. |
| PanelStack `shape="independent"` | Allow any combination of sections to be open, including none. Toggling one section leaves the rest unchanged. |
| PanelStack `openSections` | Array of expanded IDs for independent mode, initially empty. Use `bind:openSections` in Svelte, `v-model:openSections` in Vue or `openSections` with `onOpenSectionsChange` in JSX. Use `defaultOpenSections` to initialize uncontrolled Vue or JSX state. Vue also emits `openSectionsChange`. |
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
  dialog.update({ body: "Stopping…" })
  stopSession().then(() => dialog.close())
}
// When the host is removed, await dialog.unmount()
```

`mountModal(target, options)` requires a `title` and opens immediately unless `open` is false. `description` adds supporting text, `class` adds dialog classes and `closeLabel` names the explicit close button. `body` and `footer` accept a string or a Node. Strings are text. `open(patch?)` and `update(patch)` preserve unspecified options. `close()` hides the dialog for reuse. Only a user dismissal calls `onclose`. Await `unmount()` to dispose of the host.

All four component libraries support `dismissible` (default true) and `zIndex` (override the backdrop stacking level). False disables dismissal by Escape and the backdrop. The close button remains available. Mount nested reviews in a separate host above the current dialog. An initially inert mount point is active only for the lifetime of its dialog.

## Effects on existing consumers

- An open Modal makes sibling subtrees inert. New siblings are covered too. Only the top dialog handles Escape and Tab. The original inert values, opener focus and any existing scroll lock are restored on close or unmount. Header actions are unavailable while the review is open. Update controlled state in response to the close event.
- Vue, React and Preact accept backdrop dismissal like Svelte. Set `dismissible` to false for a mandatory review. Give the explicit close button the appropriate accessible label.
- An open drawer moves focus into the panel and restores it when closed. Only the site drawer changes its close glyph. A selected menu item now announces its current state. AppShell honours a customized rail label on desktop.
- Existing layouts keep their alignment and density until a site or compact option is supplied. Existing services and account handlers remain host-owned.

For automated checks, declare `colorMode` as a bar control and `stop` as a review action in identity. Supply the review selector and a submission counter to the browser check. The former `safety` expectation is supported for explicitly checking legacy bars. The inline size audit keeps its historical rule ID and checks 24 px targets. The header probe checks 36 px frames and 44 px touch areas. The alignment command no longer writes a 44 px minimum onto every button.
