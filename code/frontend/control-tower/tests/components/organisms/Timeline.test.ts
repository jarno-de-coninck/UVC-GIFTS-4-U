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

  it('AC5: marks an exception event with an "Exception" label and an error icon', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'shipment.failed', producer: 'DHL' })] } });

    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Shipment failed');
    // The label in the exception tone, so the mark never relies on the magenta circle alone
    expect(screen.getByText('Exception').parentElement).toHaveClass('border-magenta');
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

    expect(screen.queryByText('Exception')).not.toBeInTheDocument();
    expect(screen.queryByText('Return')).not.toBeInTheDocument();
    expect(screen.getByRole('listitem').querySelector('.bg-blue')).toHaveTextContent('check');
  });

  it('shows "No events received yet" for an order without events', () => {
    render(Timeline, { props: { events: [] } });

    expect(screen.getByText('No events received yet')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
