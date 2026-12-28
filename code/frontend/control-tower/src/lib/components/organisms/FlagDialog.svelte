<script lang="ts">
  import { untrack } from 'svelte';
  import ActionDialog from '#lib/components/organisms/ActionDialog.svelte';
  import { flagOrder } from '#lib/api.js';
  import { PARTNER_NAMES, type Partner } from '#lib/partners.js';
  import { field, label } from '#lib/styles.js';
  import type { TrackedOrder } from '#lib/types.js';

  /** The "Flag order" form of the order detail page (US-CT-25): the responsible partner and the issue. */
  let {
    order,
    onsaved,
    onclose
  }: {
    /** The order to flag */
    order: TrackedOrder;
    /** Called with the flagged order after the API saved it */
    onsaved: (order: TrackedOrder) => void;
    /** Called when the order is flagged or the employee cancels */
    onclose: () => void;
  } = $props();

  /** The same limit as the API, so the field never accepts an issue the API refuses */
  const MAX_ISSUE_LENGTH = 2000;

  /** Starts at the partner of the order, '' when it has none. Then follows the employee, not later changes of the order */
  let partner: Partner | '' = $state(untrack(() => order.responsible_partner ?? ''));

  /** Flags the order. `required` on the field makes sure a partner is chosen. */
  async function send(issue: string) {
    if (partner) onsaved(await flagOrder(order.order_id, issue, partner));
  }
</script>

<ActionDialog
  title="Flag order?"
  description="Order {order.order_number}. An email about the issue is sent right away."
  textLabel="Issue"
  emptyError="Describe the issue."
  submitLabel="Flag order"
  maxlength={MAX_ISSUE_LENGTH}
  {send}
  onsent={onclose}
  {onclose}
>
  <label class={label}>
    Responsible partner
    <select class={field} required bind:value={partner}>
      <option value="" disabled>Choose a partner</option>
      {#each Object.entries(PARTNER_NAMES) as [value, name] (value)}
        <option {value}>{name}</option>
      {/each}
    </select>
  </label>
</ActionDialog>
