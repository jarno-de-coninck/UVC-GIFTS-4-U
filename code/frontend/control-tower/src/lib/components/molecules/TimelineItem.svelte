<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import Icon from '../atoms/Icon.svelte';
  import { eventKind, eventLabel } from '#lib/events.js';
  import { formatDateTime } from '#lib/format.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import type { OrderEvent } from '#lib/types.js';

  /**
   * One event in the timeline of an order, with its readable event type, time and partner.
   * Exception and return events are marked with a badge (US-CT-21 AC5). `first` marks where the timeline starts.
   */
  let { event, first = false }: { event: OrderEvent; first?: boolean } = $props();

  const kind = $derived(eventKind(event.event_type));
</script>

<!-- The line down to the next event: a blue line from under the circle, none after the last event.
     items-start: every circle sits at the top of its row, so the line from the row above runs straight into it -->
<li
  class="relative flex items-start gap-3 pb-4 before:absolute before:top-8 before:bottom-0 before:left-[14px] before:w-1 before:bg-blue last:pb-0 last:before:hidden"
>
  <!-- Blue with an ink border and icon, like the blue badges of the styleguide.
       Magenta is kept for exceptions, yellow for priority and warnings -->
  <span
    class={[
      'grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink text-ink [&_.material-icons]:text-[18px]',
      kind === 'exception' ? 'bg-magenta' : 'bg-blue'
    ]}
  >
    <Icon name={kind === 'exception' ? 'error' : kind === 'return' ? 'assignment_return' : 'check'} />
  </span>
  <!-- The time and the partner under the label, small and grey like the SKU under a product in the stock card -->
  <div>
    <div>{eventLabel(event.event_type)}</div>
    <time class="block text-sm opacity-70" datetime={event.occurred_at}>{formatDateTime(event.occurred_at)}</time>
    <div class="text-sm opacity-70">{PARTNER_NAMES[event.producer]}</div>
  </div>
  <!-- Top right of the row. A label and icon, so the mark never relies on the colour of the circle alone -->
  <div class="ml-auto">
    {#if first}<span class="mt-1 inline-block text-xs font-semibold tracking-wide uppercase">Start</span>{/if}
    {#if kind === 'exception'}<Badge label="Exception" icon="error" tone="exception" />{/if}
    {#if kind === 'return'}<Badge label="Return" icon="assignment_return" />{/if}
  </div>
</li>
