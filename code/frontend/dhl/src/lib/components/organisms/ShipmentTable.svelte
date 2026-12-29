<script lang="ts">
  import { formatDate } from '#lib/format.js';
  import { LEG, REFERENCE, STATUS, vanLabel } from '#lib/status.js';
  import type { Shipment } from '#lib/types.js';

  /** The shipments as a table, one row per shipment (US-DHL-05 AC1). */
  let { shipments }: { shipments: Shipment[] } = $props();
</script>

<!-- Scrolls sideways on small screens instead of squeezing the columns -->
<div class="relative overflow-x-auto">
  <table class="w-full border-collapse border border-gray-300 bg-white">
    <thead>
      <tr>
        <th class="border-b-2 border-red p-2 text-left">Tracking number</th>
        <th class="border-b-2 border-red p-2 text-left">Leg</th>
        <th class="border-b-2 border-red p-2 text-left">Belongs to</th>
        <th class="border-b-2 border-red p-2 text-left">Status</th>
        <th class="border-b-2 border-red p-2 text-left">Vans</th>
        <th class="border-b-2 border-red p-2 text-left">Expected delivery</th>
      </tr>
    </thead>
    <tbody>
      {#each shipments as shipment (shipment.shipment_id)}
        <tr>
          <td class="border-b border-gray-300 p-2 font-mono text-sm whitespace-nowrap">{shipment.tracking_number}</td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{LEG[shipment.leg]}</td>
          <td class="border-b border-gray-300 p-2 text-sm">
            {REFERENCE[shipment.reference_type]}
            <span class="block font-mono">{shipment.reference_id}</span>
          </td>
          <td class="border-b border-gray-300 p-2 font-semibold whitespace-nowrap">{STATUS[shipment.status]}</td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{shipment.van_count} × {vanLabel(shipment.van_type)}</td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDate(shipment.expected_delivery_date)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
