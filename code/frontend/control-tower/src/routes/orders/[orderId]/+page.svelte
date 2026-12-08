<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/molecules/StatusBadge.svelte';
  import { fetchOrder } from '#lib/api.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { data }: { data: { orderId: string } } = $props();

  let order: TrackedOrder | undefined = $state();

  onMount(async () => {
    order = await fetchOrder(data.orderId);
  });
</script>

<p><a class="underline" href={resolve('/')}>← All orders</a></p>
{#if order}
  <h1>{order.order_number}</h1>
  <StatusBadge status={order.current_status} />
{/if}
