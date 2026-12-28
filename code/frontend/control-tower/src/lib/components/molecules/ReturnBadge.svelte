<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import { RETURN_STEPS } from '#lib/returns.js';
  import type { OrderReturn } from '#lib/types.js';

  /**
   * Shows the step of the newest return of an order as a label with an icon per step (US-CT-12).
   * Yellow, as the return label in the prototype: a return needs attention, but it isn't a problem in the order flow.
   */
  let { orderReturn }: { orderReturn: OrderReturn } = $props();
</script>

<Badge label={RETURN_STEPS[orderReturn.step].label} icon={RETURN_STEPS[orderReturn.step].icon} tone="warning" />
