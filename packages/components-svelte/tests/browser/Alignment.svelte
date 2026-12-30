<script lang="ts">
  import { tick } from "svelte";
  import Alert from "../../src/lib/Alert.svelte";
  import Badge from "../../src/lib/Badge.svelte";
  import Button from "../../src/lib/Button.svelte";
  import ChatThread from "../../src/lib/ChatThread.svelte";
  import ConfirmDialog from "../../src/lib/ConfirmDialog.svelte";
  import EmptyState from "../../src/lib/EmptyState.svelte";
  import Modal from "../../src/lib/Modal.svelte";
  import { focusChatThread } from "../../src/lib/chat-thread-focus.js";

  const tones = ["neutral", "success", "warning", "error", "info", "brand"] as const;

  let active = $state("");
  let chat: HTMLElement;
  let messages = $state([{ id: "1", content: "The session is ready." }]);

  async function updateSession() {
    messages = [...messages, { id: String(messages.length + 1), content: "The session was updated." }];
    await tick();
    focusChatThread(chat.querySelector<HTMLElement>('[role="log"]')!);
  }
</script>

<nav aria-label="Alignment examples">
  <Button onclick={() => active = "message"}>Open message</Button>
  <Button onclick={() => active = "confirmation"}>Open confirmation</Button>
  <Button onclick={() => active = "form"}>Open form</Button>
</nav>

<EmptyState title="No pages yet" message="Your published pages will appear here.">
  {#snippet action()}<Button>Create a page</Button>{/snippet}
</EmptyState>

<Alert tone="error" title="Page refused" message="This page requires a password.">
  {#snippet actions()}
    <Button>Review page settings</Button>
    <Button variant="secondary">Go back</Button>
  {/snippet}
</Alert>

<div bind:this={chat}>
  <Button data-case="session-update" onclick={updateSession}>Update session</Button>
  <ChatThread label="Conversation" tabindex={0} {messages} />
  <Button data-case="reply">Reply</Button>
</div>

<div aria-label="Badge tones" role="group">
  {#each tones as tone}
    <Badge {tone}>{tone}</Badge>
  {/each}
</div>

<Modal open={active === "message"} alignment="center" title="Page is private"
  description="Only you can open this page." onclose={() => active = ""}>
  {#snippet footer()}<Button>Make it public</Button>{/snippet}
</Modal>

<ConfirmDialog open={active === "confirmation"} title="Archive the page?" icon="file-check" locale="en-CA"
  onConfirm={() => active = ""} onCancel={() => active = ""}>
  The page will move to your archive.
</ConfirmDialog>

<Modal open={active === "form"} alignment="start" title="Your domain" description="For this page only." onclose={() => active = ""}>
  <form id="domain">
    <label for="domain-name">Domain name</label>
    <input id="domain-name" value="example.ca" />
  </form>
  {#snippet footer()}<Button type="submit" form="domain">Continue</Button>{/snippet}
</Modal>
