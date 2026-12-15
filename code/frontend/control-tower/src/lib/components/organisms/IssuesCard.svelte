<script lang="ts">
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import { formatDate, formatDateTime } from '#lib/format.js';
  import type { OrderException } from '#lib/types.js';

  /**
   * The open issues of an order on its detail page, each with when the partner reported it (US-CT-09 AC3).
   * The overview only shows their labels, so its rows stay short.
   */
  let { exceptions }: { exceptions: OrderException[] } = $props();
</script>

<!-- A card in the style of the timeline next to it -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Issues</h2>
  <!-- Oldest first, as the API returns them -->
  <ul class="flex flex-col gap-3">
    {#each exceptions as exception (exception.exception_id)}
      <li>
        <ExceptionBadge {exception} />
        <!-- When the short SKU comes back, so the employee knows when the order can go on (US-CT-19 AC3) -->
        {#if exception.sku && exception.expected_restock_date}
          <div class="mt-1 text-sm">
            Restock of {exception.sku} expected
            <time datetime={exception.expected_restock_date}>{formatDate(exception.expected_restock_date)}</time>
          </div>
        {/if}
        <div class="mt-1 text-sm opacity-70">
          Reported <time datetime={exception.created_at}>{formatDateTime(exception.created_at)}</time>
        </div>
      </li>
    {/each}
  </ul>
</section>
