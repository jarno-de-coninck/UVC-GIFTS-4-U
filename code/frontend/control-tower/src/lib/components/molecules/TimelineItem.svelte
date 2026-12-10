<script lang="ts">
  import Icon from '../atoms/Icon.svelte';
  import { eventLabel } from '#lib/events.js';
  import { formatDateTime } from '#lib/format.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import type { OrderEvent } from '#lib/types.js';

  /** One event in the timeline of an order, with its readable event type, time and partner. `first` marks where the timeline starts. */
  let { event, first = false }: { event: OrderEvent; first?: boolean } = $props();
</script>

<!-- The line down to the next event: a blue line from under the circle, none after the last event.
     items-start: every circle sits at the top of its row, so the line from the row above runs straight into it -->
<li
  class="relative flex items-start gap-3 pb-4 before:absolute before:top-8 before:bottom-0 before:left-[14px] before:w-1 before:bg-blue last:pb-0 last:before:hidden"
>
  <!-- Blue with an ink border and icon, like the blue badges of the styleguide.
       Magenta stays free for exceptions, yellow for priority and warnings -->
  <span class="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-blue text-ink [&_.material-icons]:text-[18px]">
    <Icon name="check" />
  </span>
  <!-- The time and the partner under the label, small and grey like the SKU under a product in the stock card -->
  <div>
    <div>{eventLabel(event.event_type)}</div>
    <time class="block text-sm opacity-70" datetime={event.occurred_at}>{formatDateTime(event.occurred_at)}</time>
    <div class="text-sm opacity-70">{PARTNER_NAMES[event.producer]}</div>
  </div>
  <!-- Top right of the row, where later markers of an event (exception, return) line up too -->
  {#if first}<span class="mt-1 ml-auto text-xs font-semibold tracking-wide uppercase">Start</span>{/if}
</li>
