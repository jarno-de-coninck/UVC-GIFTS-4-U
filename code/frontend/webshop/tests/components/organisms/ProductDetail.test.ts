import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import ProductDetail from '../../../src/lib/components/organisms/ProductDetail.svelte';
import { Cart } from '../../../src/lib/cart.svelte.js';
import { mug } from '../../fixtures.js';

describe('ProductDetail', () => {
  it('shows name, price and description', () => {
    render(ProductDetail, { product: mug });

    expect(screen.getByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('A ceramic mug with your own photo or text.')).toBeInTheDocument();
  });

  it('shows "In stock" and a delivery time of 6 days for a product with stock (US-WS-02 AC1)', () => {
    render(ProductDetail, { product: mug });

    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('Delivered in 6 days')).toBeInTheDocument();
  });

  it('shows "Out of stock" and a delivery time longer than 6 days for a product without stock (US-WS-02 AC2)', () => {
    render(ProductDetail, { product: { ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 } });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.getByText("Can't be delivered within 6 days. Expected in about 14 days.")).toBeInTheDocument();
    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivered in/)).not.toBeInTheDocument();
  });

  describe('adding to the cart', () => {
    let cart: Cart;

    beforeEach(() => {
      localStorage.clear();
      cart = new Cart();
    });

    const addButton = () => screen.getByRole('button', { name: 'Add to cart' });

    it('adds the chosen text to the cart item (US-WS-05 AC1)', async () => {
      render(ProductDetail, { product: mug, cart });

      await fireEvent.click(screen.getByRole('radio', { name: 'Text' }));
      await fireEvent.input(screen.getByRole('textbox', { name: 'Your text' }), { target: { value: '  Happy birthday Emma!  ' } });
      await fireEvent.click(addButton());

      expect(cart.items).toEqual([
        { sku: 'MUG-WHT-330ML-001', quantity: 1, personalisation: { type: 'TEXT', text: 'Happy birthday Emma!' } }
      ]);
      expect(screen.getByRole('status')).toHaveTextContent('Added 1 × Photo mug to your cart.');
    });

    it('adds a blank product without personalisation when None is chosen', async () => {
      render(ProductDetail, { product: mug, cart });

      await fireEvent.click(addButton());

      expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 1 }]);
    });

    it('adds the chosen quantity', async () => {
      render(ProductDetail, { product: mug, cart });

      await fireEvent.click(screen.getByRole('button', { name: 'One more' }));
      await fireEvent.click(screen.getByRole('button', { name: 'One more' }));
      await fireEvent.click(screen.getByRole('button', { name: 'One less' }));
      expect(screen.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue(2);
      await fireEvent.click(addButton());

      expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 2 }]);
      expect(screen.getByRole('status')).toHaveTextContent('Added 2 × Photo mug to your cart.');
    });

    it('can not add Text without text', async () => {
      render(ProductDetail, { product: mug, cart });

      await fireEvent.click(screen.getByRole('radio', { name: 'Text' }));
      await fireEvent.input(screen.getByRole('textbox', { name: 'Your text' }), { target: { value: '   ' } });

      expect(addButton()).toBeDisabled();
      expect(screen.getByText(/Type the text you want on your photo mug/)).toBeInTheDocument();
      await fireEvent.click(addButton());
      expect(cart.items).toEqual([]);
    });

    describe('with a photo or logo', () => {
      const file = new File(['image'], 'photo.png', { type: 'image/png' });
      const chooseFile = (label: string) => fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });

      it.each([
        ['Photo', 'Your photo', 'PHOTO'],
        ['Logo', 'Your logo', 'LOGO']
      ])('links the uploaded %s to the cart item (US-WS-05 AC2)', async (option, label, type) => {
        const upload = vi.fn().mockResolvedValue('/api/webshop/uploads/a.png');
        render(ProductDetail, { product: mug, cart, upload });

        await fireEvent.click(screen.getByRole('radio', { name: option }));
        expect(addButton()).toBeDisabled();
        await chooseFile(label);
        await vi.waitFor(() => expect(addButton()).toBeEnabled());
        await fireEvent.click(addButton());

        expect(upload).toHaveBeenCalledWith(file);
        expect(cart.items).toEqual([
          { sku: 'MUG-WHT-330ML-001', quantity: 1, personalisation: { type, asset_url: '/api/webshop/uploads/a.png' } }
        ]);
      });

      it('can not be added when the upload is refused (US-WS-05 AC3)', async () => {
        const upload = vi.fn().mockRejectedValue(new Error('This file is not an image we can print. Upload a PNG or JPG.'));
        render(ProductDetail, { product: mug, cart, upload });

        await fireEvent.click(screen.getByRole('radio', { name: 'Photo' }));
        await chooseFile('Your photo');

        expect(await screen.findByRole('alert')).toHaveTextContent('not an image we can print');
        expect(addButton()).toBeDisabled();
        await fireEvent.click(addButton());
        expect(cart.items).toEqual([]);
      });

      it('does not use the photo as a logo, or for a blank product', async () => {
        render(ProductDetail, { product: mug, cart, upload: vi.fn().mockResolvedValue('/api/webshop/uploads/a.png') });

        await fireEvent.click(screen.getByRole('radio', { name: 'Photo' }));
        await chooseFile('Your photo');
        await vi.waitFor(() => expect(addButton()).toBeEnabled());

        await fireEvent.click(screen.getByRole('radio', { name: 'Logo' }));
        expect(addButton()).toBeDisabled();
        await fireEvent.click(screen.getByRole('radio', { name: 'None' }));
        await fireEvent.click(addButton());
        expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 1 }]);
      });
    });

    it('can not add a quantity of 0', async () => {
      render(ProductDetail, { product: mug, cart });

      await fireEvent.input(screen.getByRole('spinbutton', { name: 'Quantity' }), { target: { value: '0' } });

      expect(addButton()).toBeDisabled();
      expect(screen.getByText('Choose a quantity of at least 1.')).toBeInTheDocument();
    });

    it('can add a product that is out of stock (US-WS-09)', async () => {
      render(ProductDetail, { product: { ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 }, cart });

      await fireEvent.click(addButton());

      expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 1 }]);
    });
  });
});
