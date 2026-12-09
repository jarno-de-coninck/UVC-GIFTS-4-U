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

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Order received',
      'Stock reserved',
      'Printing started',
    ]);
  });

  it('AC2: shows the code of an event type without a readable label, so no event is hidden', () => {
    render(Timeline, { props: { events: [orderEvent({ event_type: 'order.gift_wrapped' })] } });

    expect(screen.getByRole('listitem')).toHaveTextContent('order.gift_wrapped');
  });

  it('shows "No events received yet" for an order without events', () => {
    render(Timeline, { props: { events: [] } });

    expect(screen.getByText('No events received yet')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
