<script lang="ts">
  import { resolve } from '$app/paths';
  import BreakAtHyphens from '../atoms/BreakAtHyphens.svelte';
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import { FOLLOW_UP_LABELS } from '#lib/exceptions.js';
  import { formatDateTime } from '#lib/format.js';
  import type { ListedException } from '#lib/types.js';

  /** The issues of all orders with who solves them and how far they are (US-CT-31 AC5), in the order the API returns them: newest first. */
  let { issues, emptyMessage = 'No issues' }: { issues: ListedException[]; emptyMessage?: string } = $props();
</script>

{#if issues.length > 0}
  <!-- In a narrow window only the table scrolls sideways, not the whole page with the menu -->
  <div class="overflow-x-auto">
    <table class="w-full border-collapse border-2 border-ink bg-white">
      <thead>
        <tr>
          <th class="border-b-2 border-ink p-2 text-left">Order</th>
          <th class="border-b-2 border-ink p-2 text-left">Issue</th>
          <th class="border-b-2 border-ink p-2 text-left">Reported</th>
          <th class="border-b-2 border-ink p-2 text-left">Assigned to</th>
          <th class="border-b-2 border-ink p-2 text-left">Follow-up</th>
        </tr>
      </thead>
      <tbody>
        {#each issues as issue (issue.exception_id)}
          <tr>
            <td class="border-b border-gray-300 px-2 py-3">
              <a class="underline" href={resolve('/orders/[orderId]', { orderId: issue.order_id })}><BreakAtHyphens text={issue.order_number} /></a>
            </td>
            <td class="border-b border-gray-300 px-2 py-3">
              <ExceptionBadge exception={issue} />
              <!-- wrap-anywhere: free text of the partner, so a long word must not widen the table -->
              <div class="mt-1 text-sm wrap-anywhere">{issue.reason}</div>
            </td>
            <td class="border-b border-gray-300 px-2 py-3 whitespace-nowrap">
              <time datetime={issue.created_at}>{formatDateTime(issue.created_at)}</time>
            </td>
            <td class="border-b border-gray-300 px-2 py-3 wrap-anywhere">{issue.assigned_to ?? '–'}</td>
            <td class="border-b border-gray-300 px-2 py-3 whitespace-nowrap">{FOLLOW_UP_LABELS[issue.follow_up_status]}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  <p class="border-2 border-ink bg-white p-2">{emptyMessage}</p>
{/if}
