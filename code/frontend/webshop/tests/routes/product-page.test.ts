import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { catalogue, jsonResponse, mug, otherVariants } from '../fixtures.js';

// The route reads the SKU from the URL, which doesn't exist in a unit test
vi.mock('$app/state', () => import('../pageState.svelte.js'));

import { page } from '../pageState.svelte.js';
import Page from '../../src/routes/products/[sku]/+page.svelte';

/** Answers GET /products with the catalogue, and GET /products/{sku} with `product`. */
const mockApi = (product: () => Response, list = () => jsonResponse({ data: [...otherVariants, ...catalogue] })) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) => (String(url).endsWith('/products') ? list() : product()));

describe('product page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    page.params.sku = 'MUG-WHT-330ML-001';
  });

  it('loads one product from the webshop API and shows its name, price and description', async () => {
    const fetchMock = mockApi(() => jsonResponse(mug));

    render(Page);

    expect(await screen.findByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('A ceramic mug with your own photo or text.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/webshop/products/MUG-WHT-330ML-001', {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
  });

  it('shows the stock of the chosen colour, not of the previous one', async () => {
    mockApi(() => {
      const inStock = page.params.sku === mug.sku;
      return jsonResponse({ ...mug, sku: page.params.sku, in_stock: inStock, expected_delivery_days: inStock ? 6 : 14 });
    });
    render(Page);
    expect(await screen.findByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('Delivered in 6 days')).toBeInTheDocument();

    page.params.sku = 'MUG-BLK-330ML-001';

    expect(await screen.findByText('Out of stock')).toBeInTheDocument();
    expect(screen.getByText(/Expected in about 14 days/)).toBeInTheDocument();
    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
  });

  it('shows "Out of stock" after a reload when the stock dropped to 0 (US-WS-03 AC2)', async () => {
    let stockLevel = 180;
    mockApi(() => jsonResponse({ ...mug, stock_level: stockLevel, in_stock: stockLevel > 0 }));
    const first = render(Page);
    expect(await screen.findByText('In stock')).toBeInTheDocument();

    // The warehouse publishes a stock of 0 and the webshop saves it; then the customer reloads
    stockLevel = 0;
    first.unmount();
    render(Page);

    expect(await screen.findByText('Out of stock')).toBeInTheDocument();
    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
  });

  it('never takes the product from the browser cache', async () => {
    const fetchMock = mockApi(() => jsonResponse(mug));

    render(Page);

    await screen.findByRole('heading', { level: 1, name: 'Photo mug' });
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ cache: 'no-store' });
    }
  });

  it('links back to all gifts', async () => {
    mockApi(() => jsonResponse(mug));

    render(Page);

    expect(await screen.findByRole('link', { name: /All gifts/ })).toHaveAttribute('href', '/');
  });

  it('links to the other colours of the product', async () => {
    mockApi(() => jsonResponse(mug));

    render(Page);

    expect(await screen.findByRole('link', { name: 'Black' })).toHaveAttribute('href', '/products/MUG-BLK-330ML-001');
  });

  it('shows the other product when another colour is chosen', async () => {
    const fetchMock = mockApi(() => jsonResponse({ ...mug, sku: page.params.sku }));
    render(Page);
    expect(await screen.findByRole('link', { name: 'White' })).toHaveAttribute('aria-current', 'true');

    page.params.sku = 'MUG-BLK-330ML-001';

    await vi.waitFor(() => expect(screen.getByRole('link', { name: 'Black' })).toHaveAttribute('aria-current', 'true'));
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/webshop/products/MUG-BLK-330ML-001',
      expect.anything()
    );
  });

  it('still shows the product when the other colours and sizes can not be loaded', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi(
      () => jsonResponse(mug),
      () => jsonResponse({}, 502)
    );

    render(Page);

    expect(await screen.findByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when the catalogue has no product with this SKU', async () => {
    page.params.sku = 'NOPE-999';
    mockApi(() => jsonResponse({}, 404));

    render(Page);

    expect(await screen.findByRole('heading', { name: 'Gift not found' })).toBeInTheDocument();
    expect(screen.getByText(/NOPE-999/)).toBeInTheDocument();
  });

  it('shows an error alert when the API request fails', async () => {
    mockApi(() => jsonResponse({}, 500));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('500');
  });
});
