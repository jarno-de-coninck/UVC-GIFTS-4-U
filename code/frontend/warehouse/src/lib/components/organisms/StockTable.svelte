<script lang="ts">
  import StockRow from '../molecules/StockRow.svelte';
  import type { InventoryItem } from '#lib/types/inventory.js';

  interface Props {
    items: InventoryItem[];
  }

  let { items }: Props = $props();
</script>

<div class="table-wrap">
  <table>
    <thead>
      <tr>
        <th>SKU</th>
        <th>Product</th>
        <th class="num">In stock</th>
        <th class="num">Reserved</th>
        <th class="num">Available</th>
        <th class="num">Reorder point</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      {#if items.length === 0}
        <tr class="empty-row">
          <td colspan="7">No stock items loaded yet.</td>
        </tr>
      {:else}
        {#each items as item (item.sku)}
          <StockRow {item} />
        {/each}
      {/if}
    </tbody>
  </table>
</div>

<style>
  .table-wrap {
    background: var(--surface);
    border: 2px solid var(--ink);
    box-shadow: var(--shadow);
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
    font-size: 15px;
  }

  thead tr {
    background: var(--ink);
    color: #fff;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  th {
    padding: 11px 14px;
    font-weight: 600;
  }

  .num {
    text-align: right;
  }

  .empty-row td {
    padding: 24px 14px;
    text-align: center;
    color: var(--muted);
  }
</style>
