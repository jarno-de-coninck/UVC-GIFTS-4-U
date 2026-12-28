<script lang="ts">
  import ReturnBadge from '../molecules/ReturnBadge.svelte';
  import { RETURN_OUTCOMES, RETURN_REASONS } from '#lib/returns.js';
  import type { OrderReturn } from '#lib/types.js';

  /**
   * The newest return of an order on its detail page: its step, why the customer returns it (US-CT-12 AC2)
   * and the agreed outcome (AC3). The overview only shows the step, so its rows stay short.
   */
  let { orderReturn }: { orderReturn: OrderReturn } = $props();
</script>

<!-- A card in the style of the timeline next to it -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Return</h2>
  <ReturnBadge {orderReturn} />
  <dl class="mt-3 text-sm">
    <dt class="opacity-70">Reason</dt>
    <dd>{RETURN_REASONS[orderReturn.reason]}</dd>
    <dt class="mt-2 opacity-70">Outcome</dt>
    <!-- Bold once agreed: that is what the employee acts on -->
    <dd class={orderReturn.outcome && 'font-semibold'}>
      {orderReturn.outcome ? RETURN_OUTCOMES[orderReturn.outcome] : 'Not agreed yet'}
    </dd>
  </dl>
</section>
