/**
 * Component tests for the orders table of the overview.
 *
 * @module tests/components/organisms/OrdersTable
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import OrdersTable from '../../../src/lib/components/organisms/OrdersTable.svelte';
import { order, orderException, orderReturn } from '../../helpers/testData.js';

/** Tests for US-CT-01: the overview shows the open orders. */
describe('OrdersTable', () => {
  it('AC1: shows one row per order with its order number', () => {
    const orders = [order({ order_id: '1', order_number: 'G4U-1' }), order({ order_id: '2', order_number: 'G4U-2' })];

    render(OrdersTable, { props: { orders } });

    // The header row plus one row per order
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('G4U-1')).toBeInTheDocument();
    expect(screen.getByText('G4U-2')).toBeInTheDocument();
  });

  it('AC2: shows the customer type', () => {
    render(OrdersTable, { props: { orders: [order({ customer_type: 'B2B' })] } });

    expect(screen.getByRole('columnheader', { name: 'Customer' })).toBeInTheDocument();
    expect(screen.getByText('B2B')).toBeInTheDocument();
  });

  it('AC3: shows every SKU of the order', () => {
    render(OrdersTable, { props: { orders: [order({ skus: ['TSH-WHT-M-001', 'MUG-WHT-330ML-001'] })] } });

    expect(screen.getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.getByText('TSH-WHT-M-001, MUG-WHT-330ML-001')).toBeInTheDocument();
  });

  it('AC4: shows the current status', () => {
    render(OrdersTable, { props: { orders: [order({ current_status: 'STOCK_RESERVED' })] } });

    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByText('Stock reserved')).toBeInTheDocument();
  });

  it('AC5: shows the promised delivery date', () => {
    render(OrdersTable, { props: { orders: [order({ promised_delivery_date: '2026-12-09T17:00:00.000Z' })] } });

    expect(screen.getByRole('columnheader', { name: 'Promised' })).toBeInTheDocument();
    expect(screen.getByText('9 Dec 2026')).toBeInTheDocument();
  });

  it('AC6: shows the date and time of the last update', () => {
    render(OrdersTable, { props: { orders: [order({ last_updated_at: '2026-11-29T09:00:00.000Z' })] } });

    expect(screen.getByRole('columnheader', { name: 'Last update' })).toBeInTheDocument();
    expect(screen.getByText('29 Nov, 10:00')).toBeInTheDocument();
  });

  it('AC7: shows the readable name of the responsible partner', () => {
    render(OrdersTable, { props: { orders: [order({ responsible_partner: 'HK_EXPORT' })] } });

    expect(screen.getByRole('columnheader', { name: 'Partner' })).toBeInTheDocument();
    expect(screen.getByText('Hong Kong Novelty Goods')).toBeInTheDocument();
  });

  it('AC7: shows a dash for an order without a responsible partner', () => {
    render(OrdersTable, { props: { orders: [order({ responsible_partner: null })] } });

    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('AC9: shows "No open orders" instead of an empty table', () => {
    render(OrdersTable, { props: { orders: [] } });

    expect(screen.getByText('No open orders')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('US-CT-21 AC1: links the order number to the detail page', () => {
    render(OrdersTable, { props: { orders: [order({ order_id: 'abc', order_number: 'G4U-1' })] } });

    expect(screen.getByRole('link', { name: 'G4U-1' })).toHaveAttribute('href', '/orders/abc');
  });

  it('US-CT-09 AC1: shows the exception of an order as a label, next to its status', () => {
    render(OrdersTable, { props: { orders: [order({ current_status: 'IN_TRANSIT', open_exceptions: [orderException()] })] } });

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.getByText('In transit')).toBeInTheDocument();
  });

  it('US-CT-17 AC2: shows the revised delivery date under the promised date, which stays visible', () => {
    const delay = orderException({ exception_type: 'MACHINE_BREAKDOWN', revised_delivery_date: '2026-12-05T12:00:00.000Z' });

    render(OrdersTable, { props: { orders: [order({ promised_delivery_date: '2026-12-02T17:00:00.000Z', open_exceptions: [delay] })] } });

    expect(screen.getByText('2 Dec 2026', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Revised: 5 Dec 2026')).toBeInTheDocument();
  });

  it('US-CT-17 AC2: shows the date of the newest open delay', () => {
    const openExceptions = [
      orderException({ exception_id: '1', exception_type: 'MACHINE_BREAKDOWN', revised_delivery_date: '2026-12-05T12:00:00.000Z' }),
      orderException({ exception_id: '2', exception_type: 'MACHINE_BREAKDOWN', revised_delivery_date: '2026-12-07T12:00:00.000Z' }),
      // A newer exception without a date does not hide the revised date
      orderException({ exception_id: '3' })
    ];

    render(OrdersTable, { props: { orders: [order({ open_exceptions: openExceptions })] } });

    expect(screen.getByText('Revised: 7 Dec 2026')).toBeInTheDocument();
    expect(screen.queryByText('Revised: 5 Dec 2026')).not.toBeInTheDocument();
  });

  it('US-CT-17 AC2: shows no revised date for an order without a delay', () => {
    render(OrdersTable, { props: { orders: [order({ open_exceptions: [orderException()] })] } });

    expect(screen.queryByText(/Revised/)).not.toBeInTheDocument();
  });

  it('US-CT-18 AC4: shows the reason of a DHL delay under its revised date', () => {
    const delay = orderException({ exception_type: 'CUSTOMS_DELAY', revised_delivery_date: '2026-12-14T12:00:00.000Z' });

    render(OrdersTable, { props: { orders: [order({ open_exceptions: [delay] })] } });

    // The reason reads the same as the exception badge, so it is found under the date
    expect(screen.getByText('Revised: 14 Dec 2026').nextElementSibling).toHaveTextContent('Stuck in customs');
  });

  it('US-CT-18 AC4: shows the reason of the newest delay, the one that set the revised date', () => {
    const openExceptions = [
      orderException({ exception_id: '1', exception_type: 'VEHICLE_SHORTAGE', revised_delivery_date: '2026-12-05T12:00:00.000Z' }),
      orderException({ exception_id: '2', exception_type: 'STAFF_UNAVAILABLE', revised_delivery_date: '2026-12-07T12:00:00.000Z' })
    ];

    render(OrdersTable, { props: { orders: [order({ open_exceptions: openExceptions })] } });

    expect(screen.getByText('Revised: 7 Dec 2026').nextElementSibling).toHaveTextContent('Carrier capacity shortage (staff)');
  });

  it('US-CT-18 AC4: shows no reason for an exception without a revised date', () => {
    render(OrdersTable, { props: { orders: [order({ open_exceptions: [orderException()] })] } });

    // Only the badge: a lost package has no revised date, so no reason line with its label alone
    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.queryByText('Lost package')).not.toBeInTheDocument();
  });

  it('US-CT-19 AC1: flags an order that waits for stock as "Not within 5 days"', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK' });

    render(OrdersTable, { props: { orders: [order({ current_status: 'ORDER_RECEIVED', open_exceptions: [outOfStock] })] } });

    expect(screen.getByText('Not within 5 days')).toBeInTheDocument();
  });

  it('US-CT-19 AC1: stops flagging the order once its stock is reserved, even while the issue is still open', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK' });

    render(OrdersTable, { props: { orders: [order({ current_status: 'STOCK_RESERVED', open_exceptions: [outOfStock] })] } });

    expect(screen.queryByText('Not within 5 days')).not.toBeInTheDocument();
  });

  it('US-CT-19 AC2: shows the reason "Out of stock: <SKU>" under the badge', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' });

    render(OrdersTable, { props: { orders: [order({ current_status: 'ORDER_RECEIVED', open_exceptions: [outOfStock] })] } });

    expect(screen.getByText('Out of stock: TSH-WHT-M-001')).toBeInTheDocument();
  });

  it('US-CT-19 AC2: names every SKU that is short, each once', () => {
    const shortages = [
      orderException({ exception_id: '1', exception_type: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' }),
      orderException({ exception_id: '2', exception_type: 'OUT_OF_STOCK', sku: 'MUG-WHT-330ML-001' }),
      // The Warehouse reported the first SKU again
      orderException({ exception_id: '3', exception_type: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' })
    ];

    render(OrdersTable, { props: { orders: [order({ current_status: 'ORDER_RECEIVED', open_exceptions: shortages })] } });

    expect(screen.getByText('Out of stock: TSH-WHT-M-001, MUG-WHT-330ML-001')).toBeInTheDocument();
  });

  it('US-CT-19 AC2: shows no reason once the stock is reserved', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK', sku: 'TSH-WHT-M-001' });

    render(OrdersTable, { props: { orders: [order({ current_status: 'STOCK_RESERVED', open_exceptions: [outOfStock] })] } });

    expect(screen.queryByText(/Out of stock: /)).not.toBeInTheDocument();
  });

  it('US-CT-19 AC4: does not flag an order whose products are in stock, also when it has another issue', () => {
    // Still waiting for their stock, so only the type of the issue can decide
    const waiting = { current_status: 'ORDER_RECEIVED' } as const;

    render(OrdersTable, {
      props: { orders: [order(waiting), order({ ...waiting, order_id: 'b4c2f7e1-2a5d-4e66-9b9f-1f9d7c3a0e32', open_exceptions: [orderException()] })] }
    });

    expect(screen.queryByText('Not within 5 days')).not.toBeInTheDocument();
  });

  it.each([
    ['REQUESTED', 'Return requested', 'assignment_return'],
    ['ASSESSED', 'Return assessed', 'fact_check'],
    ['RECEIVED', 'Return received', 'move_to_inbox']
  ] as const)('US-CT-12 AC1: shows return step %s as the label "%s" with an icon', (step, label, icon) => {
    render(OrdersTable, { props: { orders: [order({ latest_return: orderReturn({ step }) })] } });

    // The icon too, so the step never relies on the colour of the label alone
    expect(screen.getByText(label).parentElement).toHaveTextContent(icon);
  });

  it('US-CT-12 AC1: shows the return next to the issues of the order, not instead of them', () => {
    render(OrdersTable, { props: { orders: [order({ open_exceptions: [orderException()], latest_return: orderReturn() })] } });

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.getByText('Return assessed')).toBeInTheDocument();
  });

  it('US-CT-09 AC2: shows every issue of an order, not only the latest', () => {
    const exceptions = [
      orderException({ exception_id: '1', exception_type: 'OUT_OF_STOCK' }),
      orderException({ exception_id: '2', exception_type: 'CUSTOMS_DELAY' })
    ];

    render(OrdersTable, { props: { orders: [order({ open_exceptions: exceptions })] } });

    expect(screen.getByText('Out of stock · DHL')).toBeInTheDocument();
    expect(screen.getByText('Stuck in customs · DHL')).toBeInTheDocument();
  });

  it('US-CT-10 AC4: shows the responsible partner next to every issue label, each its own', () => {
    const exceptions = [
      orderException({ exception_id: '1', exception_type: 'OUT_OF_STOCK', responsible_partner: 'WAREHOUSE' }),
      orderException({ exception_id: '2', exception_type: 'LOST_PACKAGE', responsible_partner: 'DHL' })
    ];

    render(OrdersTable, { props: { orders: [order({ open_exceptions: exceptions })] } });

    expect(screen.getByText('Out of stock · Warehouse')).toBeInTheDocument();
    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
  });

  it('US-CT-10 AC5: shows "Unknown" next to an issue without a known partner', () => {
    render(OrdersTable, { props: { orders: [order({ open_exceptions: [orderException({ responsible_partner: null })] })] } });

    expect(screen.getByText('Lost package · Unknown')).toBeInTheDocument();
  });

  it('US-CT-09 AC4: shows no issue label for an order without issues', () => {
    const { container } = render(OrdersTable, { props: { orders: [order({ open_exceptions: [] })] } });

    // The error icon belongs to the issue label only
    expect(container).not.toHaveTextContent('error');
  });

  it('US-CT-09 AC3: shows only the label of an issue, the time it was reported is on the order detail page', () => {
    render(OrdersTable, { props: { orders: [order({ open_exceptions: [orderException({ created_at: '2026-11-29T09:00:00.000Z' })] })] } });

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.queryByText('29 Nov, 10:00')).not.toBeInTheDocument();
  });

  it('US-CT-12: shows only the step of a return, the reason and outcome are on the order detail page', () => {
    render(OrdersTable, { props: { orders: [order({ latest_return: orderReturn({ reason: 'DAMAGED', outcome: 'REPLACEMENT' }) })] } });

    expect(screen.getByText('Return assessed')).toBeInTheDocument();
    expect(screen.queryByText('Damaged')).not.toBeInTheDocument();
    expect(screen.queryByText('Replacement agreed')).not.toBeInTheDocument();
  });

  it('US-CT-12 AC4: shows no return label for an order without a return', () => {
    render(OrdersTable, { props: { orders: [order({ latest_return: null })] } });

    expect(screen.queryByText(/^Return /)).not.toBeInTheDocument();
  });

  it('US-CT-07 AC6: shows the supply chain of every order', () => {
    render(OrdersTable, { props: { orders: [order({ current_status: 'SENT_TO_PRINT' }), order({ order_id: 'other', current_status: 'IN_TRANSIT' })] } });

    expect(screen.getByRole('img', { name: 'Step 3 of 7: Sent to print' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Step 6 of 7: In transit' })).toBeInTheDocument();
  });

  it('US-CT-14 AC1: marks the customer type of a B2B priority order yellow with a star', () => {
    render(OrdersTable, { props: { orders: [order({ customer_type: 'B2B', is_priority: true })] } });

    const badge = screen.getByText('B2B').parentElement;
    expect(badge).toHaveClass('bg-yellow');
    // The star too, so the priority never relies on the colour of the label alone
    expect(badge).toHaveTextContent('star');
    // The star is hidden from screen readers, so they get the priority as text
    expect(screen.getByText('Priority order')).toBeInTheDocument();
  });

  it('US-CT-14 AC1: does not mark an order that is not a priority order', () => {
    render(OrdersTable, { props: { orders: [order({ customer_type: 'B2C', is_priority: false })] } });

    const badge = screen.getByText('B2C').parentElement;
    expect(badge).not.toHaveClass('bg-yellow');
    expect(badge).not.toHaveTextContent('star');
    expect(screen.queryByText('Priority order')).not.toBeInTheDocument();
  });

  it('US-CT-45 AC5: lets the order number and the SKUs wrap after a hyphen, so the overview fits 1366px in Firefox too', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK', sku: 'MUG-WHT-330ML-001' });
    render(OrdersTable, {
      props: { orders: [order({ order_number: 'G4U-2026-000123', skus: ['TSH-WHT-M-001'], current_status: 'ORDER_RECEIVED', open_exceptions: [outOfStock] })] }
    });

    // Without the empty comments Svelte puts between the parts of a block
    const html = (element: HTMLElement) => element.innerHTML.replaceAll('<!---->', '');
    expect(html(screen.getByRole('link', { name: 'G4U-2026-000123' }))).toContain('G4U-<wbr>2026-<wbr>000123');
    expect(html(screen.getByText('TSH-WHT-M-001'))).toContain('TSH-<wbr>WHT-<wbr>M-<wbr>001');
    expect(html(screen.getByText('Out of stock: MUG-WHT-330ML-001'))).toContain('MUG-<wbr>WHT-<wbr>330ML-<wbr>001');
  });
});

/** Tests for US-CT-25 AC1: a flagged order is marked in the overview. */
describe('OrdersTable with a flagged order', () => {
  it('AC1: marks only the flagged order', () => {
    render(OrdersTable, {
      props: { orders: [order({ order_id: '1', order_number: 'G4U-1', is_flagged: true }), order({ order_id: '2', order_number: 'G4U-2' })] }
    });

    expect(screen.getAllByText('Flagged')).toHaveLength(1);
    expect(screen.getByRole('row', { name: /G4U-1/ })).toHaveTextContent('Flagged');
  });
});
