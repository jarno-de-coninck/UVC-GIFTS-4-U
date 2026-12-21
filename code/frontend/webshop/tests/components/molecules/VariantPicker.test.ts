import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import VariantPicker from '../../../src/lib/components/molecules/VariantPicker.svelte';
import { catalogue, otherVariants } from '../../fixtures.js';

const products = [...catalogue, ...otherVariants];
const linksIn = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('link');

describe('VariantPicker', () => {
  it('shows every colour and size of the product and marks the current ones', () => {
    render(VariantPicker, { sku: 'TSH-WHT-M-001', products });

    expect(linksIn('Colour').map((link) => link.textContent?.trim())).toEqual(['White', 'Black']);
    expect(linksIn('Size').map((link) => link.textContent?.trim())).toEqual(['S', 'M', 'L', 'XL']);
    expect(screen.getByRole('link', { name: 'White' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'M' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Black' })).not.toHaveAttribute('aria-current');
  });

  it('keeps the size when another colour is chosen, and the colour when another size is chosen', () => {
    render(VariantPicker, { sku: 'TSH-WHT-M-001', products });

    expect(screen.getByRole('link', { name: 'Black' })).toHaveAttribute('href', '/products/TSH-BLK-M-001');
    expect(screen.getByRole('link', { name: 'XL' })).toHaveAttribute('href', '/products/TSH-WHT-XL-001');
  });

  it('shows nothing until the catalogue is loaded', () => {
    render(VariantPicker, { sku: 'TSH-WHT-M-001', products: [] });

    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});
