<script lang="ts">
  import { resolve } from '$app/paths';
  import { colourLabel, getVariants, parseSku, sizeLabel } from '#lib/sku.js';

  interface Props {
    /** The SKU that is shown now. */
    sku: string;
    /** The catalogue, or at least every SKU of this product. */
    products: { sku: string }[];
  }

  let { sku, products }: Props = $props();

  const current = $derived(parseSku(sku));
  const variants = $derived(
    getVariants(products, sku).map((variant) => ({ sku: variant.sku, ...parseSku(variant.sku)! }))
  );

  /** One option per colour or size. It keeps the other choice when that combination exists. */
  function optionsFor(part: 'colour' | 'size', other: 'colour' | 'size', label: (code: string) => string) {
    const codes = [...new Set(variants.map((variant) => variant[part]))];

    return codes.map((code) => {
      const matches = variants.filter((variant) => variant[part] === code);
      const target = matches.find((variant) => variant[other] === current?.[other]) ?? matches[0];
      return { code, label: label(code), sku: target.sku, selected: code === current?.[part] };
    });
  }

  const choices = $derived([
    { title: 'Colour', options: optionsFor('colour', 'size', colourLabel) },
    { title: 'Size', options: optionsFor('size', 'colour', sizeLabel) }
  ]);
</script>

{#if variants.length > 0}
  <div class="flex flex-col gap-3">
    {#each choices as { title, options } (title)}
      <div role="group" aria-label={title}>
        <p class="mb-1.5 font-semibold">{title}</p>
        <div class="flex flex-wrap gap-2">
          {#each options as option (option.code)}
            <a
              href={resolve('/products/[sku]', { sku: option.sku })}
              class="border-2 border-ink px-3.5 py-1.5 font-semibold {option.selected ? 'bg-yellow shadow-[3px_3px_0_var(--color-ink)]' : 'bg-white'}"
              aria-current={option.selected ? 'true' : undefined}
              data-sveltekit-noscroll
              data-sveltekit-replacestate
            >
              {option.label}
            </a>
          {/each}
        </div>
      </div>
    {/each}
  </div>
{/if}
