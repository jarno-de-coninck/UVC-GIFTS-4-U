<script lang="ts">
  import Icon from './Icon.svelte';

  /**
   * A short label with an optional icon, so it never relies on colour alone.
   * tone "exception": the thick magenta border and icon of a problem, as in the prototype.
   */
  let { label, icon, tone = 'default' }: { label: string; icon?: string; tone?: 'default' | 'exception' } = $props();
</script>

<span
  class={[
    'inline-flex items-center gap-1 px-2 py-0.5 text-sm font-semibold whitespace-nowrap',
    tone === 'exception' ? 'border-3 border-magenta [&_.material-icons]:text-magenta' : 'border-2 border-ink'
  ]}
>
  {#if icon}<Icon name={icon} />{/if}
  <span>{label}</span>
</span>
