import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { jsonResponse, mug } from '../fixtures.js';

// The route reads the SKU from the URL, which doesn't exist in a unit test
const params = vi.hoisted(() => ({ sku: 'MUG-001' }));
vi.mock('$app/state', () => ({ page: { params } }));

import Page from '../../src/routes/products/[sku]/+page.svelte';

describe('product page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    params.sku = 'MUG-001';
  });

  it('loads one product from the webshop API and shows its name, price and description', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(mug));

    render(Page);

    expect(await screen.findByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('A ceramic mug with your own photo or text.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/webshop/products/MUG-001', {
      headers: { Accept: 'application/json' }
    });
  });

  it('links back to all gifts', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(mug));

    render(Page);

    expect(await screen.findByRole('link', { name: /All gifts/ })).toHaveAttribute('href', '/');
  });

  it('says when the catalogue has no product with this SKU', async () => {
    params.sku = 'NOPE-999';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 404));

    render(Page);

    expect(await screen.findByRole('heading', { name: 'Gift not found' })).toBeInTheDocument();
    expect(screen.getByText(/NOPE-999/)).toBeInTheDocument();
  });

  it('shows an error alert when the API request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 500));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('500');
  });
});
