<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import type { TrackedOrder } from '#lib/types.js';

  /** The customer type of an order; a priority order gets it yellow with a star (US-CT-14, US-CT-16). */
  let { order }: { order: Pick<TrackedOrder, 'customer_type' | 'is_priority'> } = $props();
</script>

<Badge
  label={order.customer_type}
  icon={order.is_priority ? 'star' : undefined}
  tone={order.is_priority ? 'warning' : 'default'}
/>
<!-- The star is hidden from screen readers, so they hear the priority here (US-CT-20) -->
{#if order.is_priority}<span class="sr-only">Priority order</span>{/if}
