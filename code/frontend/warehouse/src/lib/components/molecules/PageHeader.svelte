<script lang="ts">
  interface Props {
    title: string;
    subtitle?: string;
  }

  let { title, subtitle }: Props = $props();
</script>

<div class="page-header">
  <h1>{title}</h1>
  {#if subtitle}
    <p class="subtitle">{subtitle}</p>
  {/if}
</div>

<style>
  .page-header {
    margin-bottom: 20px;
  }

  .subtitle {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 15px;
  }
</style>
