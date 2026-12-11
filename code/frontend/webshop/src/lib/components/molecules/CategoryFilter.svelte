<script lang="ts">
  import { CATEGORIES, type Category } from '#lib/productCategories.js';

  interface Props {
    selected: Category | 'all';
    onselect: (category: Category | 'all') => void;
  }

  let { selected, onselect }: Props = $props();

  const options: { id: Category | 'all'; label: string }[] = [{ id: 'all', label: 'All' }, ...CATEGORIES];
</script>

<div class="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
  {#each options as option (option.id)}
    <button
      type="button"
      class="border-2 border-ink px-3.5 py-1.5 font-semibold {selected === option.id ? 'bg-yellow shadow-[3px_3px_0_var(--color-ink)]' : 'bg-white'}"
      aria-pressed={selected === option.id}
      onclick={() => onselect(option.id)}
    >
      {option.label}
    </button>
  {/each}
</div>
