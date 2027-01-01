<script lang="ts">
  import Panel from './Panel.svelte';
  import ReviewCapture from './ReviewCapture.svelte';
  import { createDraftStore } from './drafts.js';

  let { questions = false, references = false, activeThreadId = null }: {
    questions?: boolean; references?: boolean; activeThreadId?: string | null;
  } = $props();
  const author = { actorId: 'reader-1', kind: 'human', displayLabel: 'Alice', color: '#64748b' } as const;
  const drafts = createDraftStore();
  const none = async () => {};
</script>

{#snippet questionList()}<p>Question content</p>{/snippet}
{#snippet referenceList()}<p>Reference content</p>{/snippet}
<ReviewCapture locale="en" origin="https://pages.example" source={null} comments={[]} {author} canWrite={false}
  pageOnly={false} onReady={() => {}} pageId="page-1" post={none} panelOpen {drafts} keptDraftVersion={0}
  retries={new Map()} createRetryKey={key => key} hasHiddenCharacters={() => false} writing={0} activeId={activeThreadId}
  closePanel={() => {}} rememberPin={() => {}} startLegacyCapture={() => {}} follow={null} setFollowStopped={none}
  questions={questions ? questionList : undefined} references={references ? referenceList : undefined}>
  {#snippet children()}
    <Panel threads={[]} currentUser={author} open {activeThreadId} labels={{ panelTitle: 'Comments' }}/>
  {/snippet}
</ReviewCapture>
