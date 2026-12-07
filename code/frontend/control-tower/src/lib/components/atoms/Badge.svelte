<script lang="ts">
  import Icon from './Icon.svelte';

  /** A short label with an optional icon, so it never relies on colour alone. */
  let { label, icon }: { label: string; icon?: string } = $props();
</script>

<span class="inline-flex items-center gap-1 border-2 border-ink px-2 py-0.5 text-sm font-semibold whitespace-nowrap">
  {#if icon}<Icon name={icon} />{/if}
  <span>{label}</span>
</span>
