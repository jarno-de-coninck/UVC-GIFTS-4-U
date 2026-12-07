<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import { STATUS, type OrderStatus } from '#lib/status.js';

  /** Shows an order status as a readable label with its icon. */
  let { status }: { status: OrderStatus } = $props();
</script>

<Badge label={STATUS[status].label} icon={STATUS[status].icon} />
