/**
 * Component tests for the "Actions" card of the order detail page.
 *
 * `requestAction` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/ActionsCard
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, onTestFinished } from 'vitest';
import ActionsCard from '../../../src/lib/components/organisms/ActionsCard.svelte';
import { requestAction } from '../../../src/lib/api.js';
import { ConflictError } from '../../../src/lib/errors.js';
import { order } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ requestAction: vi.fn() }));

/** Opens the reprint form, picks the T-shirt, and fills in a quantity and a reason. */
async function fillInReprint() {
  await fireEvent.click(screen.getByRole('button', { name: 'Request reprint' }));
  await fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'item-tshirt' } });
  await fireEvent.input(screen.getByLabelText('Quantity'), { target: { value: '2' } });
  await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Logo printed upside down' } });
}

const tshirtOrder = order({
  order_id: 'order-1',
  items: [
    { order_item_id: 'item-mug', sku: 'MUG-WHT-330ML-001', quantity: 1 },
    { order_item_id: 'item-tshirt', sku: 'TSH-WHT-M-001', quantity: 2 }
  ]
});

/** Tests for US-CT-30: reprints (AC1) and re-deliveries (AC2) from the order detail page. */
describe('ActionsCard', () => {
  it('AC1: sends a reprint request with the order ID and the chosen item', async () => {
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(ActionsCard, { props: { order: tshirtOrder } });

    await fillInReprint();
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(requestAction).toHaveBeenCalledWith({
      action_type: 'REPRINT',
      order_id: 'order-1',
      order_item_id: 'item-tshirt',
      quantity: 2,
      reason: 'Logo printed upside down'
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Request sent');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('AC5: disables "Request reprint" for 5 seconds after the request was sent', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(ActionsCard, { props: { order: tshirtOrder } });
    await fillInReprint();

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    // Lets the sent request finish without moving the clock
    await vi.advanceTimersByTimeAsync(0);

    expect(screen.getByRole('status')).toHaveTextContent('Request sent');
    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeDisabled();
    await vi.advanceTimersByTimeAsync(4999);
    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeDisabled();
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeEnabled();
  });

  it('AC5: disables only the button that sent the request: a re-delivery after a reprint is another request', async () => {
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(ActionsCard, { props: { order: { ...tshirtOrder, current_status: 'IN_TRANSIT' } } });
    await fillInReprint();

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await screen.findByRole('status');
    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Request re-delivery' })).toBeEnabled();
  });

  it('AC5: disables "Request re-delivery" after its request was sent', async () => {
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(ActionsCard, { props: { order: { ...tshirtOrder, current_status: 'IN_TRANSIT' } } });
    await fireEvent.click(screen.getByRole('button', { name: 'Request re-delivery' }));
    await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Customer was not home' } });

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await screen.findByRole('status');
    expect(screen.getByRole('button', { name: 'Request re-delivery' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeEnabled();
  });

  it('AC1: keeps the form open with an error when the request fails', async () => {
    vi.mocked(requestAction).mockRejectedValueOnce(new Error('Could not send the request (500)'));
    render(ActionsCard, { props: { order: tshirtOrder } });

    await fillInReprint();
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The request could not be sent. Try again.');
    expect(screen.getByLabelText('Reason')).toHaveValue('Logo printed upside down');
  });

  it('AC1: sends one request when Send request is clicked twice', async () => {
    vi.mocked(requestAction).mockClear().mockReturnValueOnce(new Promise(() => {}));
    render(ActionsCard, { props: { order: tshirtOrder } });
    await fillInReprint();

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
    expect(requestAction).toHaveBeenCalledTimes(1);
  });

  it('asks for a reason instead of sending one of only spaces', async () => {
    vi.mocked(requestAction).mockClear();
    render(ActionsCard, { props: { order: tshirtOrder } });
    await fillInReprint();
    await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: '   ' } });

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a reason.');
    expect(requestAction).not.toHaveBeenCalled();
  });

  it('moves the focus into the form when it opens and closes it on Escape', async () => {
    render(ActionsCard, { props: { order: tshirtOrder } });

    await fireEvent.click(screen.getByRole('button', { name: 'Request reprint' }));
    expect(screen.getByLabelText('Item')).toHaveFocus();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('limits the quantity to how many the customer ordered of the chosen item', async () => {
    render(ActionsCard, { props: { order: tshirtOrder } });

    await fillInReprint();

    expect(screen.getByRole('option', { name: 'TSH-WHT-M-001 × 2' })).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity')).toHaveAttribute('max', '2');
  });

  it('sends nothing when the employee cancels', async () => {
    vi.mocked(requestAction).mockClear();
    render(ActionsCard, { props: { order: tshirtOrder } });

    await fireEvent.click(screen.getByRole('button', { name: 'Request reprint' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requestAction).not.toHaveBeenCalled();
  });

  it('disables the reprint for an order without items', () => {
    render(ActionsCard, { props: { order: order({ items: [] }) } });

    expect(screen.getByRole('button', { name: 'Request reprint' })).toBeDisabled();
  });

  it('AC2: sends a re-delivery request with the order ID and the reason', async () => {
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(ActionsCard, { props: { order: order({ order_id: 'order-1', current_status: 'IN_TRANSIT' }) } });

    await fireEvent.click(screen.getByRole('button', { name: 'Request re-delivery' }));
    await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Customer was not home' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(requestAction).toHaveBeenCalledWith({
      action_type: 'REDELIVERY',
      order_id: 'order-1',
      reason: 'Customer was not home'
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Request sent');
  });

  it('AC2: shows why the API refused the re-delivery, e.g. when the parcel was delivered meanwhile', async () => {
    vi.mocked(requestAction).mockRejectedValueOnce(new ConflictError('Order G4U-2026-000123 is not on its way to the customer.'));
    render(ActionsCard, { props: { order: order({ current_status: 'IN_TRANSIT' }) } });

    await fireEvent.click(screen.getByRole('button', { name: 'Request re-delivery' }));
    await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Customer was not home' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Order G4U-2026-000123 is not on its way to the customer.');
  });

  it('AC2: disables the re-delivery while the order is not on its way to the customer', () => {
    render(ActionsCard, { props: { order: order({ current_status: 'DELIVERED' }) } });

    const button = screen.getByRole('button', { name: 'Request re-delivery' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Only possible while the parcel is on its way to the customer.');
  });
});
