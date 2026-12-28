<script lang="ts">
  import type { InventoryItem, SeasonalThresholdInput } from '#lib/types/inventory.js';

  interface Props {
    items: InventoryItem[];
    submitting?: boolean;
    onSubmit: (input: SeasonalThresholdInput) => void | Promise<void>;
  }

  let { items, submitting = false, onSubmit }: Props = $props();

  let sku = $state('');
  let label = $state('');
  let minStockLevel = $state(80);
  let batchSize = $state(150);
  let startDate = $state('');
  let endDate = $state('');
  let validationError = $state<string | null>(null);

  $effect(() => {
    if (!sku && items.length > 0) {
      sku = items[0].sku;
    }
  });

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    validationError = null;

    if (!sku) {
      validationError = 'Select a SKU.';
      return;
    }
    if (!label.trim()) {
      validationError = 'Enter a label for the seasonal period.';
      return;
    }
    if (!startDate || !endDate || endDate <= startDate) {
      validationError = 'End date must be after start date.';
      return;
    }

    await onSubmit({
      sku,
      label: label.trim(),
      min_stock_level: Number(minStockLevel),
      batch_size: Number(batchSize),
      start_date: startDate,
      end_date: endDate
    });

    label = '';
    startDate = '';
    endDate = '';
  }
</script>

<form
  class="mb-6 border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]"
  onsubmit={handleSubmit}
>
  <h2 class="mb-3 font-display text-lg font-bold">Add seasonal threshold</h2>

  {#if validationError}
    <p class="mb-3 border-2 border-ink bg-out-bg px-3 py-2 text-sm font-semibold" role="alert">
      {validationError}
    </p>
  {/if}

  <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
    <label class="flex flex-col gap-1 text-sm font-semibold">
      SKU
      <select
        class="border-2 border-ink bg-page px-2.5 py-1.5 font-mono text-sm"
        bind:value={sku}
        required
      >
        {#each items as item (item.sku)}
          <option value={item.sku}>{item.sku} — {item.product_name}</option>
        {/each}
      </select>
    </label>

    <label class="flex flex-col gap-1 text-sm font-semibold">
      Label
      <input
        type="text"
        class="border-2 border-ink bg-page px-2.5 py-1.5 text-sm"
        placeholder="e.g. Christmas peak"
        bind:value={label}
        required
      />
    </label>

    <label class="flex flex-col gap-1 text-sm font-semibold">
      Min stock level
      <input
        type="number"
        min="0"
        step="1"
        class="border-2 border-ink bg-page px-2.5 py-1.5 text-sm tabular-nums"
        bind:value={minStockLevel}
        required
      />
    </label>

    <label class="flex flex-col gap-1 text-sm font-semibold">
      Batch size
      <input
        type="number"
        min="1"
        step="1"
        class="border-2 border-ink bg-page px-2.5 py-1.5 text-sm tabular-nums"
        bind:value={batchSize}
        required
      />
    </label>

    <label class="flex flex-col gap-1 text-sm font-semibold">
      Start date
      <input
        type="date"
        class="border-2 border-ink bg-page px-2.5 py-1.5 text-sm"
        bind:value={startDate}
        required
      />
    </label>

    <label class="flex flex-col gap-1 text-sm font-semibold">
      End date
      <input
        type="date"
        class="border-2 border-ink bg-page px-2.5 py-1.5 text-sm"
        bind:value={endDate}
        required
      />
    </label>
  </div>

  <div class="mt-4">
    <button
      type="submit"
      class="cursor-pointer border-2 border-ink bg-blue px-4 py-1.5 text-sm font-semibold shadow-[3px_3px_0_var(--color-ink)] disabled:opacity-50"
      disabled={submitting || items.length === 0}
    >
      {submitting ? 'Saving...' : 'Save threshold'}
    </button>
  </div>
</form>
