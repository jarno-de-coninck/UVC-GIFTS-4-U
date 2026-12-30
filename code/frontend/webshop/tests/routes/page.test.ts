import { render, screen, fireEvent, within } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { catalogue, jsonResponse, mug, otherVariants } from '../fixtures.js';

const listOf = (products: unknown[]) =>
  jsonResponse({ data: products, page: 1, page_size: 25, total: products.length });

describe('products page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the six products from the webshop API and shows them as cards (WS-FR001)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(listOf(catalogue));

    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'All gifts' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/webshop/products', {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
  });

  it('shows one card for a product with several colours and sizes', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(listOf([...otherVariants, ...catalogue]));

    render(Page);

    expect(await screen.findAllByRole('heading', { name: 'Custom T-shirt' })).toHaveLength(1);
    expect(screen.getAllByRole('article')).toHaveLength(6);
  });

  it('shows a product as in stock when only another of its colours is in stock (US-WS-02 AC3)', async () => {
    const products = catalogue.map((product) => (product.sku === mug.sku ? { ...mug, stock_level: 0, in_stock: false } : product));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(listOf([{ ...mug, sku: 'MUG-BLK-330ML-001' }, ...products]));

    render(Page);

    const cards = await screen.findAllByRole('article');
    const mugCard = cards.find((card) => card.dataset.sku === mug.sku)!;
    expect(within(mugCard).getByText('In stock')).toBeInTheDocument();
  });

  it('shows only the products of the category that is chosen, and all of them again for All (WS-FR001)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(listOf(catalogue));
    render(Page);
    await screen.findByRole('heading', { name: 'Photo mug' });

    await fireEvent.click(screen.getByRole('button', { name: 'Home & living' }));

    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Cushion' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Photo mug' })).not.toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'All' }));

    expect(screen.getAllByRole('article')).toHaveLength(6);
  });

  it('shows a loading message until the products are there', () => {
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));

    render(Page);

    expect(screen.getByText('Loading gifts...')).toBeInTheDocument();
  });

  it('shows an error alert when the API request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 502));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('502');
  });
});
