<script lang="ts">
  import Icon from './Icon.svelte';

  /**
   * A short label with an optional icon, so it never relies on colour alone.
   * tone "exception": the thick magenta border and icon of a problem, as in the prototype.
   * tone "warning": the yellow background of a risk that is not a problem yet, as `.wa` in the prototype.
   * tone "good": a blue icon, for something that is going well.
   * wrap: for a long free text label, such as the reason a partner gives, that may not fit on one line.
   */
  let {
    label,
    icon,
    tone = 'default',
    wrap = false
  }: { label: string; icon?: string; tone?: 'default' | 'exception' | 'warning' | 'good'; wrap?: boolean } = $props();
</script>

<span
  class={[
    'inline-flex items-center gap-1 px-2 py-0.5 text-sm font-semibold',
    wrap ? 'whitespace-normal' : 'whitespace-nowrap',
    tone === 'exception' ? 'border-3 border-magenta [&_.material-icons]:text-magenta' : 'border-2 border-ink',
    tone === 'warning' && 'bg-yellow',
    tone === 'good' && '[&_.material-icons]:text-blue'
  ]}
>
  {#if icon}<Icon name={icon} />{/if}
  <span>{label}</span>
</span>
