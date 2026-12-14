<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import { RETURN_OUTCOMES, RETURN_REASONS, RETURN_STEPS } from '#lib/returns.js';
  import type { OrderReturn } from '#lib/types.js';

  /**
   * Shows the step of the newest return of an order as a label with an icon per step (US-CT-12),
   * with its reason (AC2) and, once agreed, its outcome (AC3) under it.
   * Yellow, as the return label in the prototype: a return needs attention, but it isn't a problem in the order flow.
   */
  let { orderReturn }: { orderReturn: OrderReturn } = $props();
</script>

<div>
  <Badge label={RETURN_STEPS[orderReturn.step].label} icon={RETURN_STEPS[orderReturn.step].icon} tone="warning" />
  <!-- Under the label, like the revised date under the promised date -->
  <div class="text-sm">{RETURN_REASONS[orderReturn.reason]}</div>
  {#if orderReturn.outcome}
    <div class="text-sm font-semibold">{RETURN_OUTCOMES[orderReturn.outcome]}</div>
  {/if}
</div>
