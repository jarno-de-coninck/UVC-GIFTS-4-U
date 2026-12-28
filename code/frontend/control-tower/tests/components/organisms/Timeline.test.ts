/**
 * Component tests for the timeline of the order detail page.
 *
 * @module tests/components/organisms/Timeline
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Timeline from '../../../src/lib/components/organisms/Timeline.svelte';
import { orderEvent } from '../../helpers/testData.js';

/** Tests for US-CT-21: the timeline shows every event of an order. */
describe('Timeline', () => {
  it('AC2: shows every event in the order it gets them, oldest first', () => {
    const events = [
      orderEvent({ event_id: '1', event_type: 'order.received' }),
      orderEvent({ event_id: '2', event_type: 'stock.reserved' }),
      orderEvent({ event_id: '3', event_type: 'print.started' }),
    ];

    render(Timeline, { props: { events } });

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Order received');
    expect(items[1]).toHaveTextContent('Stock reserved');
    expect(items[2]).toHaveTextContent('Printing started');
  });

  it('AC2: marks the first event as the start, and says the timeline is oldest first', () => {
    render(Timeline, { props: { events: [orderEvent({ event_id: '1' }), orderEvent({ event_id: '2', event_type: 'stock.reserved' })] } });

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Start');
    expect(items[1]).not.toHaveTextContent('Start');
    expect(screen.getByText('Oldest first')).toBeInTheDocument();
  });

  it('AC2: shows the code of an event type without a readable label, so no event is hidden', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'order.gift_wrapped' })] } });

    expect(screen.getByRole('listitem')).toHaveTextContent('order.gift_wrapped');
  });

  it('AC3: shows the date and time of every event, in Amsterdam time like the overview', () => {
    // 09:00 UTC is 10:00 in Amsterdam in winter
    render(Timeline, { props: { events: [orderEvent({ event_type: 'print.started', occurred_at: '2026-11-27T09:00:00.000Z' })] } });

    const time = screen.getByText('27 Nov, 10:00');
    expect(time).toBeInTheDocument();
    // The exact time stays readable for screen readers and the browser
    expect(time).toHaveAttribute('datetime', '2026-11-27T09:00:00.000Z');
  });

  it('AC4: shows the readable name of the partner that reported every event', () => {
    const events = [
      orderEvent({ event_id: '1', event_type: 'order.received', producer: 'WEBSHOP' }),
      orderEvent({ event_id: '2', event_type: 'stock.reserved', producer: 'WAREHOUSE' }),
    ];

    render(Timeline, { props: { events } });

    const items = screen.getAllByRole('listitem');
    // The readable name, not the code of the Partner enum
    expect(items[0]).toHaveTextContent('Webshop');
    expect(items[1]).toHaveTextContent('Warehouse');
  });

  it('AC5: marks an issue event with an "Issue" label and an error icon', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'shipment.failed', producer: 'DHL' })] } });

    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Shipment failed');
    // The label with a magenta border, so the mark never relies on the magenta circle alone
    expect(screen.getByText('Issue').parentElement).toHaveClass('border-magenta');
    expect(item.querySelector('.bg-magenta')).toHaveTextContent('error');
  });

  it('AC5: marks a return event with a "Return" label and a return icon', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'return.requested' })] } });

    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Return requested');
    expect(screen.getByText('Return')).toBeInTheDocument();
    expect(item.querySelector('.bg-blue')).toHaveTextContent('assignment_return');
  });

  it('AC5: shows no mark on a normal event', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'print.started' })] } });

    expect(screen.queryByText('Issue')).not.toBeInTheDocument();
    expect(screen.queryByText('Return')).not.toBeInTheDocument();
    expect(screen.getByRole('listitem').querySelector('.bg-blue')).toHaveTextContent('check');
  });

  it('shows "No events received yet" for an order without events', () => {
    render(Timeline, { props: { events: [] } });

    expect(screen.getByText('No events received yet')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

/** Tests for US-CT-30 AC4: an action the employee started shows in the timeline. */
describe('Timeline with actions', () => {
  it('AC4: shows a reprint and a re-delivery with their time, sent by the Control Tower', () => {
    const events = [
      orderEvent({ event_id: '1', event_type: 'reprint.requested', producer: 'CONTROL_TOWER', occurred_at: '2026-12-01T09:00:00.000Z' }),
      orderEvent({ event_id: '2', event_type: 'shipment.redelivery.requested', producer: 'CONTROL_TOWER', occurred_at: '2026-12-02T09:00:00.000Z' }),
    ];

    render(Timeline, { props: { events } });

    const [reprint, redelivery] = screen.getAllByRole('listitem');
    expect(reprint).toHaveTextContent('Reprint requested');
    expect(reprint).toHaveTextContent('1 Dec, 10:00');
    expect(reprint).toHaveTextContent('Control Tower');
    expect(redelivery).toHaveTextContent('Re-delivery requested');
    expect(redelivery).toHaveTextContent('2 Dec, 10:00');
    expect(redelivery).toHaveTextContent('Control Tower');
    // An action solves an issue, so it is no issue itself
    expect(screen.queryByText('Issue')).not.toBeInTheDocument();
  });
});

/** Tests for US-CT-16 AC4: a priority change shows in the timeline. */
describe('Timeline with a priority change', () => {
  /** A priority change made in the Control Tower, on 1 Dec. */
  const priorityChange = (isPriority: boolean) =>
    orderEvent({ event_type: 'order.priority_changed', producer: 'CONTROL_TOWER', occurred_at: '2026-12-01T09:00:00.000Z', payload: { is_priority: isPriority } });

  it('AC4: shows a priority change with its time, made in the Control Tower, as a normal event', () => {
    render(Timeline, { props: { events: [priorityChange(true)] } });

    const [change] = screen.getAllByRole('listitem');
    expect(change).toHaveTextContent('Marked as priority');
    expect(change).toHaveTextContent('1 Dec, 10:00');
    expect(change).toHaveTextContent('Control Tower');
    // Not the code of the event, and no issue or return mark
    expect(change).not.toHaveTextContent('order.priority_changed');
    expect(screen.queryByText('Issue')).not.toBeInTheDocument();
    expect(screen.queryByText('Return')).not.toBeInTheDocument();
  });

  it('AC4: shows that the priority was removed', () => {
    render(Timeline, { props: { events: [priorityChange(false)] } });

    expect(screen.getByRole('listitem')).toHaveTextContent('Priority removed');
  });
});

/** Tests for US-CT-32 AC3: a message to a partner shows in the timeline. */
describe('Timeline with a message to a partner', () => {
  it('AC3: shows the partner, the text and the time of the message, as a normal event', () => {
    const message = orderEvent({
      event_type: 'partner.message.sent',
      producer: 'CONTROL_TOWER',
      occurred_at: '2026-12-01T09:00:00.000Z',
      payload: { recipient: 'HK_EXPORT', body: 'When do the mugs arrive?' }
    });

    render(Timeline, { props: { events: [message] } });

    const item = screen.getByRole('listitem');
    // The readable name of the partner, not its code
    expect(item).toHaveTextContent('Message sent to Hong Kong Novelty Goods');
    expect(item).toHaveTextContent('1 Dec, 10:00');
    expect(item).toHaveTextContent('Control Tower');
    expect(screen.getByText('When do the mugs arrive?')).toBeInTheDocument();
    expect(screen.queryByText('Issue')).not.toBeInTheDocument();
  });
});

/** Tests for US-CT-25: a flag shows in the timeline with the issue the employee described. */
describe('Timeline with a flag', () => {
  const FLAG = { issue: 'Wrong logo on the mugs', responsible_partner: 'PRINTZ' };

  it('shows the issue under "Order flagged"', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'order.flagged', producer: 'CONTROL_TOWER', payload: FLAG })] } });

    expect(screen.getByRole('listitem')).toHaveTextContent('Order flagged');
    expect(screen.getByText('Wrong logo on the mugs')).toBeInTheDocument();
  });

  it('shows no issue when the flag is removed', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'order.unflagged', producer: 'CONTROL_TOWER', payload: FLAG })] } });

    expect(screen.getByRole('listitem')).toHaveTextContent('Flag removed');
    expect(screen.queryByText('Wrong logo on the mugs')).not.toBeInTheDocument();
  });
});
