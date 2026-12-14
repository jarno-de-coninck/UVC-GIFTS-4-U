<script lang="ts">
  import { STATUS, type OrderStatus } from '#lib/status.js';

  /** The selected status, or '' for all statuses. The page binds to it. */
  let { value = $bindable('') }: { value?: OrderStatus | '' } = $props();

  // Delivered orders are not open, so they are never in the overview
  const options = (Object.keys(STATUS) as OrderStatus[]).filter((status) => status !== 'DELIVERED');
</script>

<label class="mb-4 inline-block font-semibold">
  Status
  <select class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal" bind:value>
    <option value="">All statuses</option>
    {#each options as status (status)}
      <option value={status}>{STATUS[status].label}</option>
    {/each}
  </select>
</label>
