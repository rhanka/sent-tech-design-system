<script>
  import ChatCodeWorkspace from "../../../../src/lib/ChatCodeWorkspace.svelte";

  const groups = [
    {
      id: "laptop",
      label: "laptop",
      sessions: [
        { id: "s1", title: "Fix the login redirect on the account page", status: "working", agent: "claude" },
        { id: "s2", title: "Upgrade the build", status: "idle", agent: "codex" }
      ]
    }
  ];
  const longLine = "npm run build -- --filter=@sentropic/design-system-svelte ".repeat(12);
  const longWord = "x".repeat(240);
</script>

<ChatCodeWorkspace
  layout="embedded"
  mainId="main-panel"
  {groups}
  activeId="s1"
  pendingCount={1}
  sessionActionLabel="Take over"
>
  <p class="fixture-word">{longWord}</p>
  <pre class="fixture-code">{longLine}</pre>
  {#snippet terminal()}
    <div class="fixture-terminal"><pre>{longLine}</pre></div>
  {/snippet}
</ChatCodeWorkspace>
