<script lang="ts">
  import { onDestroy } from 'svelte';
  import { resolve } from '$app/paths';
  import BreakAtHyphens from '#lib/components/atoms/BreakAtHyphens.svelte';
  import { fetchPartnerProblems } from '#lib/api.js';
  import { EXCEPTION_LABELS } from '#lib/exceptions.js';
  import { formatDate } from '#lib/format.js';
  import { PARTNER_NAMES, type Partner } from '#lib/partners.js';
  import { toDayMonthYear } from '#lib/period.js';
  import { button } from '#lib/styles.js';
  import type { Period } from '#lib/types.js';

  /** The delays and errors behind the numbers of one company (US-CT-36 AC4). */
  let {
    partner,
    period,
    onclose
  }: {
    /** The company whose delays and errors are shown */
    partner: Partner;
    /** The period the numbers are about */
    period: Period;
    /** Called when the employee closes the dialog */
    onclose: () => void;
  } = $props();

  /** Unique per dialog, so the dialog is named by its own title */
  const titleId = $props.id();

  /** Closes the dialog on Escape, as a dialog does. */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }

  /** Moves the focus to the close button when the dialog opens, so a keyboard user is inside the dialog. */
  const focus = (element: HTMLElement) => element.focus();

  // Gives the focus back to the company that opened the dialog, so a keyboard user continues where they were
  const opener = document.activeElement;
  onDestroy(() => {
    if (opener instanceof HTMLElement) opener.focus();
  });
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- The same dialog as the affected orders of a SKU on the overview -->
<div class="fixed inset-0 z-20 grid place-items-center bg-ink/60 p-4">
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    class="max-h-full w-full max-w-5xl overflow-auto border-2 border-ink bg-white p-4 shadow-[8px_8px_0_var(--color-ink)]"
  >
    <h2 id={titleId} class="font-display text-[19px] leading-tight">Delays and errors of {PARTNER_NAMES[partner]}</h2>
    <p class="mb-3 text-sm opacity-70">{toDayMonthYear(period.from)} to {toDayMonthYear(period.to)}, newest first</p>
    <!-- Loaded when the dialog opens, so the list is never older than the click -->
    {#await fetchPartnerProblems(partner, period)}
      <p class="mb-3">Loading delays and errors…</p>
    {:then problems}
      {#if problems.length}
        <!-- In a narrow window only the table scrolls sideways -->
        <div class="mb-3 overflow-x-auto">
          <table class="w-full border-collapse border-2 border-ink">
            <thead>
              <tr>
                <th class="border-b-2 border-ink p-2 text-left">Reported</th>
                <th class="border-b-2 border-ink p-2 text-left">Kind</th>
                <th class="border-b-2 border-ink p-2 text-left">Issue</th>
                <th class="border-b-2 border-ink p-2 text-left">About</th>
              </tr>
            </thead>
            <tbody>
              {#each problems as problem (problem.event_id)}
                <tr class="align-top">
                  <!-- With the year: a period can be two years long -->
                  <td class="border-b border-gray-300 p-2 whitespace-nowrap">
                    <time datetime={problem.occurred_at}>{formatDate(problem.occurred_at)}</time>
                  </td>
                  <td class="border-b border-gray-300 p-2">{problem.kind === 'DELAY' ? 'Delay' : 'Error'}</td>
                  <td class="border-b border-gray-300 p-2">
                    <div>{EXCEPTION_LABELS[problem.exception_type]}</div>
                    <!-- wrap-anywhere: free text of the partner, so a long word must not widen the table -->
                    <div class="text-sm wrap-anywhere opacity-70">{problem.reason}</div>
                  </td>
                  <!-- The order, and the SKU that is short. A restock has no order, only its SKU -->
                  <td class="border-b border-gray-300 p-2">
                    {#if problem.order_id && problem.order_number}
                      <a class="underline" href={resolve('/orders/[orderId]', { orderId: problem.order_id })}>
                        <BreakAtHyphens text={problem.order_number} />
                      </a>
                    {/if}
                    {#if problem.sku}<div class="text-sm opacity-70"><BreakAtHyphens text={problem.sku} /></div>{/if}
                    <!-- Not "Unknown order": it can also be a restock the Control Tower doesn't know -->
                    {#if !problem.order_id && !problem.sku}Unknown{/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="mb-3">No delays or errors in this period</p>
      {/if}
    {:catch}
      <p role="alert" class="mb-3 font-semibold text-magenta">The delays and errors could not be loaded. Try again.</p>
    {/await}
    <!-- sticky: stays in sight under a long list. -bottom-3: in the padding of the dialog, so no row shows under it -->
    <button type="button" class="{button} sticky -bottom-3 bg-page" onclick={onclose} use:focus>Close</button>
  </div>
</div>
