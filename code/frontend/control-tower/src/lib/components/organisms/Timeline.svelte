<script lang="ts">
  import TimelineItem from '../molecules/TimelineItem.svelte';
  import type { OrderEvent } from '#lib/types.js';

  /** The events of the order, oldest first, as the API returns them. */
  let { events }: { events: OrderEvent[] } = $props();
</script>

<!-- A card in the style of the overview's stock card: the prototype has no design for the timeline -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Timeline</h2>
  {#if events.length}
    <ol class="flex flex-col gap-1">
      {#each events as event (event.event_id)}
        <TimelineItem {event} />
      {/each}
    </ol>
  {:else}
    <p class="text-sm opacity-70">No events received yet</p>
  {/if}
</section>
