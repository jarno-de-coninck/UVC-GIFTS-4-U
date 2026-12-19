<script lang="ts">
  import { PARTNER_NAMES } from '#lib/partners.js';
  import type { PartnerPerformance } from '#lib/types.js';

  /** The delays and errors per company in the chosen period, on the Insights page (US-CT-36). */
  let { performance }: { performance: PartnerPerformance[] } = $props();

  /** Unique per table, so the card and the table are named by the heading */
  const headingId = $props.id();
</script>

<!-- A card in the style of the charts. min-w-0 and overflow-x-auto: in a narrow window only the table scrolls sideways, not the whole page -->
<section aria-labelledby={headingId} class="min-w-0 overflow-x-auto border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 id={headingId} class="font-display text-[19px] leading-tight">Delays and errors per company</h2>
  <!-- Says what an error is: the word alone could also mean a fault of the Control Tower -->
  <p class="mb-3 text-sm opacity-70">An error is any issue that is not a delay, such as a lost package or no stock</p>
  <table class="w-full border-collapse" aria-labelledby={headingId}>
    <thead>
      <tr>
        <th class="border-b-2 border-ink py-2 pr-2 text-left">Company</th>
        <th class="border-b-2 border-ink p-2 text-right">Delays</th>
        <th class="border-b-2 border-ink py-2 pl-2 text-right">Errors</th>
      </tr>
    </thead>
    <tbody>
      {#each performance as { partner, delays, errors } (partner)}
        <tr>
          <th scope="row" class="border-b border-gray-300 py-2 pr-2 text-left font-normal">{PARTNER_NAMES[partner]}</th>
          <td class="border-b border-gray-300 p-2 text-right">{delays}</td>
          <td class="border-b border-gray-300 py-2 pl-2 text-right">{errors}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>
