<script lang="ts">
  import { eventLabel } from '#lib/events.js';
  import type { OrderEvent } from '#lib/types.js';

  /** One event in the timeline of an order, with its readable event type. */
  let { event }: { event: OrderEvent } = $props();
</script>

<li class="border-l-4 border-ink py-1 pl-3">{eventLabel(event.event_type)}</li>
