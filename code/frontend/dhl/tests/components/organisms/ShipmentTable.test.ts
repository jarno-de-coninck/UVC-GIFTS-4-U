/**
 * Component tests for the shipments table.
 *
 * @module tests/components/organisms/ShipmentTable
 */
import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ShipmentTable from '../../../src/lib/components/organisms/ShipmentTable.svelte';
import { otherShipment, shipment } from '../../helpers/testData.js';

/** Tests for the columns and rows of the table. */
describe('ShipmentTable', () => {
  it('US-DHL-05 AC1: shows the tracking number, leg, order, status, van estimate and expected delivery date', () => {
    render(ShipmentTable, { shipments: [shipment({ van_type: 'LARGE_VAN', van_count: 3 })] });

    const cells = within(screen.getAllByRole('row')[1]!).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'DHL-K7QW2M9XRT',
      'PRINTZ → customer',
      'Order a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
      'Registered',
      '3 × large van',
      '14 Dec 2026'
    ]);
  });

  it('shows one row per shipment', () => {
    render(ShipmentTable, { shipments: [shipment(), otherShipment()] });

    // The first row has the column names
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });
});
