<script lang="ts">
  interface Props {
    title: string;
    subtitle?: string;
  }

  let { title, subtitle }: Props = $props();
</script>

<div class="mb-5">
  <h1>{title}</h1>
  {#if subtitle}
    <p class="mt-1 text-[15px] text-muted">{subtitle}</p>
  {/if}
</div>
