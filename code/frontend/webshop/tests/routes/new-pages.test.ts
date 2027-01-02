import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Cart from '../../src/routes/cart/+page.svelte';
import Checkout from '../../src/routes/checkout/+page.svelte';
import Orders from '../../src/routes/orders/+page.svelte';
import Account from '../../src/routes/account/+page.svelte';
import Login from '../../src/routes/login/+page.svelte';
import Register from '../../src/routes/register/+page.svelte';
import { load } from '../../src/routes/products/+page.js';

describe('pages that only have a title for now (US-WS-20 AC2)', () => {
  it.each([
    ['/cart', Cart, 'Your cart'],
    ['/checkout', Checkout, 'Checkout'],
    ['/orders', Orders, 'Where is my order?'],
    ['/account', Account, 'My account'],
    ['/login', Login, 'Log in'],
    ['/register', Register, 'Create an account']
  ])('%s shows its title', (_route, Page, title) => {
    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });
});

describe('/products', () => {
  it('opens the overview of all gifts on the homepage', () => {
    let thrown: unknown;
    try {
      load();
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toMatchObject({ status: 307, location: '/' });
  });
});
