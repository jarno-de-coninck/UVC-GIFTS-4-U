/**
 * Component tests for the MessageCard organism. `sendMessage` is mocked, so they don't need the API gateway.
 *
 * @module tests/components/organisms/MessageCard
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import MessageCard from '../../../src/lib/components/organisms/MessageCard.svelte';
import { sendMessage } from '../../../src/lib/api.js';
import { order } from '../../helpers/testData.js';
import type { TrackedOrder } from '../../../src/lib/types.js';

vi.mock('../../../src/lib/api.js', () => ({ sendMessage: vi.fn() }));

/** Renders the card for an order that is at PRINTZ, with other fields where the test needs them. */
const renderCard = (overrides: Partial<TrackedOrder> = {}) => render(MessageCard, { props: { order: order({ order_id: '1', ...overrides }) } });

const partnerField = () => screen.getByRole('combobox', { name: 'Partner' });
const messageField = () => screen.getByRole('textbox', { name: 'Message' });

/** Types a message and clicks "Send". */
async function send(message: string) {
  await fireEvent.input(messageField(), { target: { value: message } });
  await fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

/** Tests for US-CT-32: a message to a partner from the order detail page. */
describe('MessageCard', () => {
  beforeEach(() => {
    vi.mocked(sendMessage).mockReset().mockResolvedValue();
  });

  it('AC1: sends the message to the chosen partner, says so and empties the field', async () => {
    renderCard();
    await fireEvent.change(partnerField(), { target: { value: 'DHL' } });

    await send('Can you deliver before Friday?');

    expect(sendMessage).toHaveBeenCalledExactlyOnceWith('1', 'DHL', 'Can you deliver before Friday?');
    expect(await screen.findByRole('status')).toHaveTextContent('Message sent to DHL');
    expect(messageField()).toHaveValue('');
  });

  it('AC1: lets the employee choose between the four partners', () => {
    renderCard();

    const names = within(partnerField()).getAllByRole('option').map((option) => option.textContent);
    expect(names).toEqual(['Choose a partner', 'Warehouse', 'PRINTZ', 'DHL', 'Hong Kong Novelty Goods']);
  });

  it('starts at the partner that has to act on the order', () => {
    renderCard({ responsible_partner: 'DHL' });

    expect(partnerField()).toHaveDisplayValue('DHL');
  });

  it('asks to choose a partner when the order is at none of them', async () => {
    renderCard({ responsible_partner: null });
    expect(partnerField()).toHaveDisplayValue('Choose a partner');

    await send('Hello');

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a partner');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it.each(['', ' \n '])('AC4: does not send an empty message and says why (case %#)', async (message) => {
    renderCard();

    await send(message);

    expect(screen.getByRole('alert')).toHaveTextContent('Message cannot be empty');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('hides the messages of the last send once the employee types again', async () => {
    renderCard();
    await send('');
    await fireEvent.input(messageField(), { target: { value: 'Hello' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await send('Hello');
    await screen.findByRole('status');
    await fireEvent.input(messageField(), { target: { value: 'Another' } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps the message and says so when it could not be sent', async () => {
    vi.mocked(sendMessage).mockRejectedValueOnce(new Error('Could not send the message (500)'));
    renderCard();

    await send('Can you deliver before Friday?');

    expect(await screen.findByRole('alert')).toHaveTextContent('The message could not be sent. Try again.');
    expect(messageField()).toHaveValue('Can you deliver before Friday?');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('can not be sent twice or changed while it is on its way', async () => {
    let finishSending = () => {};
    vi.mocked(sendMessage).mockReturnValueOnce(new Promise((resolve) => (finishSending = resolve)));
    renderCard();

    await send('Hello');
    const button = screen.getByRole('button', { name: 'Sending…' });
    await fireEvent.click(button);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(messageField()).toHaveAttribute('readonly');
    expect(partnerField()).toBeDisabled();
    // Not disabled, or a keyboard user would lose their place
    expect(button).toBeEnabled();

    finishSending();
    await screen.findByRole('status');
    expect(button).toHaveTextContent('Send');
  });

  it('keeps the chosen partner and the typing when the order moves to another partner', async () => {
    const { rerender } = renderCard();
    await fireEvent.input(messageField(), { target: { value: 'Half a message' } });

    await rerender({ order: order({ order_id: '1', responsible_partner: 'DHL' }) });

    expect(partnerField()).toHaveDisplayValue('PRINTZ');
    expect(messageField()).toHaveValue('Half a message');
  });

  it('accepts at most 2000 characters, as the API does', () => {
    renderCard();

    expect(messageField()).toHaveAttribute('maxlength', '2000');
  });
});
