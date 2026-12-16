<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import { EXCEPTION_LABELS } from '#lib/exceptions.js';
  import type { OrderException } from '#lib/types.js';

  /** Shows an exception of an order as a readable label with a warning icon. */
  let { exception }: { exception: OrderException } = $props();
</script>

<!-- wrap: the longest label, "Carrier capacity shortage (vehicles)", made the overview wider than 1366px (US-CT-45 AC5) -->
<Badge label={EXCEPTION_LABELS[exception.exception_type]} icon="error" tone="exception" wrap />
