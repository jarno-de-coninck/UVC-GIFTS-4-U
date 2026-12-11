<script lang="ts">
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
</script>

<PageHeader
  title="Print queue"
  subtitle="Print jobs from the GIFTS-4-U warehouse, B2B orders first, planned within the daily print capacity."
/>

<!-- The print jobs come in a later issue, once printz-service has GET /print-jobs -->
<p class="text-muted">No print jobs yet. They appear here as soon as the warehouse sends a print order.</p>
