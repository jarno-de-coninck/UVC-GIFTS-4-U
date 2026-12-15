<script lang="ts">
  import Icon from '../atoms/Icon.svelte';
  import { STATUS } from '#lib/status.js';
  import type { TrackedOrder } from '#lib/types.js';

  /**
   * The seven happy flow steps of an order as a row of small icons (US-CT-07 AC6).
   * Passed steps are filled, the current step has a thick border and the steps still to come are dashed and grey,
   * so the steps differ in shape too, not only in colour (US-CT-20).
   * The current step of an order with an open issue gets the magenta border and error icon of an issue (US-CT-07 AC7).
   * It needs only the order, which the overview and the detail page both get as a TrackedOrder.
   */
  let { order }: { order: TrackedOrder } = $props();

  // STATUS is in happy flow order
  const steps = Object.values(STATUS);
  const current = $derived(Object.keys(STATUS).indexOf(order.current_status));
  const hasIssue = $derived(order.open_exceptions.length > 0);
</script>

<!-- role="img": a screen reader hears one summary instead of seven icons -->
<div
  role="img"
  aria-label="Step {current + 1} of {steps.length}: {STATUS[order.current_status].label}{hasIssue ? ', has an issue' : ''}"
  class="flex items-center"
>
  {#each steps as step, index (step.label)}
    {#if index > 0}
      <span class={['h-0.5 w-1', index <= current ? 'bg-ink' : 'bg-ink opacity-50']}></span>
    {/if}
    <!-- title: a mouse user sees the name of the step on hover -->
    {@const issueHere = index === current && hasIssue}
    <span
      title={issueHere ? `${step.label}, has an issue` : step.label}
      class={[
        'inline-flex size-6 items-center justify-center [&_.material-icons]:text-base',
        index < current && 'bg-ink text-white',
        index === current && (hasIssue ? 'border-3 border-magenta bg-white text-magenta' : 'border-3 border-ink bg-white'),
        // Faded ink, the same grey as a stock item that is not restocked
        index > current && 'border border-dashed border-ink opacity-50'
      ]}
    >
      <!-- The error icon, so the issue doesn't rely on the magenta alone -->
      <Icon name={issueHere ? 'error' : step.icon} />
    </span>
  {/each}
</div>
