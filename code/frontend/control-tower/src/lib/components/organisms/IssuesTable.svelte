<script lang="ts">
  import { resolve } from '$app/paths';
  import BreakAtHyphens from '../atoms/BreakAtHyphens.svelte';
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import { EXCEPTION_LABELS, FOLLOW_UP_LABELS, type FollowUpStatus } from '#lib/exceptions.js';
  import { formatDateTime } from '#lib/format.js';
  import { ASSIGNABLE_PARTNERS, cleanAssignee } from '#lib/partners.js';
  import type { ExceptionChange, ListedException } from '#lib/types.js';

  /** The issues of all orders with who solves them and how far they are (US-CT-31 AC5), in the order the API returns them: newest first. */
  let {
    issues,
    emptyMessage = 'No active issues',
    save
  }: {
    issues: ListedException[];
    emptyMessage?: string;
    /** Saves the new assignee or follow-up status of an issue; false when that failed */
    save: (issue: ListedException, change: ExceptionChange) => Promise<boolean>;
  } = $props();

  /** The same limit as the API, so the field never accepts a name the API refuses */
  const MAX_ASSIGNEE_LENGTH = 100;

  /** Links every assignee field to the one list of partners to choose from */
  const partnersId = $props.id();

  /** Names the fields of an issue for a screen reader, e.g. "Lost package of order G4U-2026-000123" */
  const nameOf = (issue: ListedException) => `${EXCEPTION_LABELS[issue.exception_type]} of order ${issue.order_number}`;

  /** The issue whose assignee the employee is typing, with the name it had before; undefined when nothing is left to save */
  let editing: { id: string; name: string } | undefined = $state();

  /**
   * The saved assignee of an issue. For the field the employee is typing in, the name it had before:
   * a live update with the choice of another employee must not overwrite their typing.
   */
  const assigneeOf = ({ exception_id, assigned_to }: ListedException) =>
    editing?.id === exception_id ? editing.name : (assigned_to ?? '');

  /** Saves the assignee once the employee leaves the field or presses Enter (AC1). Shows the saved name again when that fails. */
  async function assign(issue: ListedException, field: HTMLInputElement) {
    // Right away, so the field shows "PRINTZ" after typing "printz"
    field.value = cleanAssignee(field.value);
    if (!(await save(issue, { assigned_to: field.value || null }))) field.value = issue.assigned_to ?? '';
    // After Enter the employee is still in the field: from now on it follows the live updates again
    if (editing?.id === issue.exception_id) editing = undefined;
  }

  /** Saves the chosen follow-up status (AC3, AC4). Shows the saved status again when that fails. */
  async function followUp(issue: ListedException, field: HTMLSelectElement) {
    if (!(await save(issue, { follow_up_status: field.value as FollowUpStatus }))) field.value = issue.follow_up_status;
  }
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
            <td class="border-b border-gray-300 px-2 py-3">
              <!-- A person or a partner: the list suggests the partners, any other name can be typed -->
              <input
                class="w-52 border-2 border-ink bg-white px-2 py-1"
                list={partnersId}
                maxlength={MAX_ASSIGNEE_LENGTH}
                placeholder="Not assigned"
                aria-label="Assigned to: {nameOf(issue)}"
                value={assigneeOf(issue)}
                oninput={() => (editing = { id: issue.exception_id, name: assigneeOf(issue) })}
                onblur={() => (editing = undefined)}
                onchange={(event) => assign(issue, event.currentTarget)}
              />
            </td>
            <td class="border-b border-gray-300 px-2 py-3">
              <select
                class="border-2 border-ink bg-white px-2 py-1"
                aria-label="Follow-up: {nameOf(issue)}"
                value={issue.follow_up_status}
                onchange={(event) => followUp(issue, event.currentTarget)}
              >
                {#each Object.entries(FOLLOW_UP_LABELS) as [status, label] (status)}
                  <option value={status}>{label}</option>
                {/each}
              </select>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <datalist id={partnersId}>
    {#each ASSIGNABLE_PARTNERS as partner (partner)}
      <option value={partner}></option>
    {/each}
  </datalist>
{:else}
  <p class="border-2 border-ink bg-white p-2">{emptyMessage}</p>
{/if}
