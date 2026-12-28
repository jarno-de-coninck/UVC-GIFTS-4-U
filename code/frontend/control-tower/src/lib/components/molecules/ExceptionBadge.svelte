<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import { EXCEPTION_LABELS } from '#lib/exceptions.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import type { Notification } from '#lib/types.js';

  /**
   * Shows an exception of an order as a readable label with a warning icon, and the partner that has to solve it
   * (US-CT-10), e.g. "Lost package · DHL". "Unknown" when the sender is not a supply chain partner.
   * Only needs the type and the partner, so a notification can be passed too (US-CT-27).
   * A lead time alert has no type: it shows "Lead time exceeded" with a clock (US-CT-29).
   */
  let { exception }: { exception: Pick<Notification, 'exception_type' | 'responsible_partner'> } = $props();

  const label = $derived(exception.exception_type ? EXCEPTION_LABELS[exception.exception_type] : 'Lead time exceeded');
  const partner = $derived(exception.responsible_partner ? PARTNER_NAMES[exception.responsible_partner] : 'Unknown');
</script>

<!-- wrap: the longest label, "Carrier capacity shortage (vehicles)", made the overview wider than 1366px (US-CT-45 AC5) -->
<Badge label="{label} · {partner}" icon={exception.exception_type ? 'error' : 'schedule'} tone="exception" wrap />
