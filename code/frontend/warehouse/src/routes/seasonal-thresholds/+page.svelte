<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import SeasonalThresholdForm from '#lib/components/organisms/SeasonalThresholdForm.svelte';
  import SeasonalThresholdTable from '#lib/components/organisms/SeasonalThresholdTable.svelte';
  import {
    createSeasonalThreshold,
    deleteSeasonalThreshold,
    fetchInventory,
    fetchSeasonalThresholds
  } from '#lib/api/warehouseApi.js';
  import type {
    InventoryItem,
    SeasonalThreshold,
    SeasonalThresholdInput
  } from '#lib/types/inventory.js';

  let items = $state<InventoryItem[]>([]);
  let thresholds = $state<SeasonalThreshold[]>([]);
  let loading = $state(true);
  let submitting = $state(false);
  let deletingId = $state<string | null>(null);
  let error = $state<string | null>(null);

  async function loadAll() {
    try {
      const [loadedItems, loadedThresholds] = await Promise.all([
        fetchInventory(),
        fetchSeasonalThresholds()
      ]);
      items = loadedItems;
      thresholds = loadedThresholds;
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load seasonal thresholds.';
    } finally {
      loading = false;
    }
  }

  async function handleCreate(input: SeasonalThresholdInput) {
    submitting = true;
    try {
      const created = await createSeasonalThreshold(input);
      thresholds = [...thresholds, created];
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not save seasonal threshold.';
    } finally {
      submitting = false;
    }
  }

  async function handleDelete(thresholdId: string) {
    deletingId = thresholdId;
    try {
      await deleteSeasonalThreshold(thresholdId);
      thresholds = thresholds.filter((t) => t.threshold_id !== thresholdId);
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not remove seasonal threshold.';
    } finally {
      deletingId = null;
    }
  }

  onMount(() => {
    void loadAll();
  });
</script>

<PageHeader
  title="Seasonal thresholds"
  subtitle="Temporary reorder points and batch sizes for peak periods."
/>

{#if error}
  <p class="mb-4 border-2 border-ink bg-out-bg px-3.5 py-2.5 font-semibold" role="alert">
    {error}
  </p>
{/if}

{#if loading}
  <p class="text-muted">Loading seasonal thresholds...</p>
{:else}
  <SeasonalThresholdForm {items} {submitting} onSubmit={handleCreate} />
  <SeasonalThresholdTable {thresholds} {deletingId} onDelete={handleDelete} />
{/if}
