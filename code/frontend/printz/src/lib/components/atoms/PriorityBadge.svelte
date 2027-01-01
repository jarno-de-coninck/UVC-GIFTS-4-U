<script lang="ts">
  /**
   * Shows whether a print job is a B2B priority order (US-PZ-08 AC2). B2B stands out in yellow,
   * B2C stays plain; both are written out, so the priority never relies on colour alone.
   */
  let { isPriority }: { isPriority: boolean } = $props();
</script>

{#if isPriority}
  <span class="inline-flex items-center border-2 border-ink bg-yellow px-2 py-0.5 text-sm font-semibold whitespace-nowrap">B2B</span>
{:else}
  <span class="text-sm text-muted">B2C</span>
{/if}
