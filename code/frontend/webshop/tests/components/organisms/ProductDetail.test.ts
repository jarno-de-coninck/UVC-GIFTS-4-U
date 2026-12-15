import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ProductDetail from '../../../src/lib/components/organisms/ProductDetail.svelte';
import { mug } from '../../fixtures.js';

describe('ProductDetail', () => {
  it('shows name, price and description', () => {
    render(ProductDetail, { product: mug });

    expect(screen.getByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('A ceramic mug with your own photo or text.')).toBeInTheDocument();
  });
});
