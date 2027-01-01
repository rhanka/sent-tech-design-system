<script lang="ts">
  import Button from '../Button.svelte';
  import { useLocale } from './locale.js';

  let { onaccept, ondismiss, busy = false, danger = false, acceptLabel, acceptDescribedBy, acceptBusy }: {
    onaccept: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
    ondismiss: () => void;
    busy?: boolean;
    danger?: boolean;
    acceptLabel?: string;
    acceptDescribedBy?: string;
    acceptBusy?: boolean;
  } = $props();
  const { translate } = useLocale();
</script>

<Button size="sm" variant={danger ? 'danger' : 'primary'} aria-disabled={busy}
  aria-label={acceptLabel} aria-describedby={acceptDescribedBy} aria-busy={acceptBusy}
  onclick={(event) => { if (!busy) onaccept(event); }}>
  {$translate('Valider', 'Confirm')}
</Button>
<Button size="sm" variant="secondary" data-modal-initial-focus="" aria-disabled={busy}
  onclick={() => { if (!busy) ondismiss(); }}>
  {$translate('Annuler', 'Cancel')}
</Button>
