<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchShipments, subscribeToShipments } from '#lib/api/dhlApi.js';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import ShipmentTable from '#lib/components/organisms/ShipmentTable.svelte';
  import type { Shipment } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no shipments
  let shipments: Shipment[] | null = $state(null);
  let failed = $state(false);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchShipments();
      // Several changes in a burst start loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad !== latestLoad) return;
      shipments = loaded;
      failed = false;
    } catch {
      // A failed reload keeps the last list; the error only shows when there is nothing to show
      if (thisLoad === latestLoad && shipments === null) failed = true;
    }
  }

  onMount(() => {
    load();
    // The API sends a message after every saved change, so the table reloads without a page reload
    return subscribeToShipments(load);
  });
</script>

<PageHeader title="Shipments" subtitle="Shipments of GIFTS-4-U, with their status and expected delivery date." />

{#if failed}
  <p role="alert" class="rounded border border-red bg-white p-3 font-semibold text-red">
    The shipments could not be loaded. Check that the DHL API is running and try again.
  </p>
{:else if shipments?.length === 0}
  <p class="text-muted">No shipments yet. They appear here as soon as a service requests transport.</p>
{:else if shipments}
  <ShipmentTable {shipments} />
{/if}
