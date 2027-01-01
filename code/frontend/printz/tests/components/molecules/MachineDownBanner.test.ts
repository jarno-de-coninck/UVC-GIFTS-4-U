/**
 * Component tests for the MachineDownBanner molecule (US-PZ-09 AC3).
 *
 * @module tests/components/molecules/MachineDownBanner
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import MachineDownBanner from '../../../src/lib/components/molecules/MachineDownBanner.svelte';

const machine = {
  status: 'BROKEN_DOWN',
  reason: 'The print head broke down',
  broke_down_at: '2026-12-15T09:00:00.000Z',
  expected_repair_at: '2026-12-16T09:00:00.000Z'
} as const;

/** Tests for the MachineDownBanner molecule. */
describe('MachineDownBanner', () => {
  it('is named by its heading', () => {
    render(MachineDownBanner, { props: { machine, repairing: false, onrepair: vi.fn() } });

    expect(screen.getByRole('region', { name: 'The printer is broken down' })).toBeInTheDocument();
  });

  it('shows the reason, the expected repair in Dutch time and that printing waits for the repair', () => {
    render(MachineDownBanner, { props: { machine, repairing: false, onrepair: vi.fn() } });

    expect(screen.getByRole('region')).toHaveTextContent(
      'The print head broke down. Repair expected on 16 Dec 2026 at 10:00:00. Jobs cannot start or finish printing until the repair is confirmed.'
    );
  });

  it('calls onrepair when the repair is confirmed', async () => {
    const onrepair = vi.fn();
    render(MachineDownBanner, { props: { machine, repairing: false, onrepair } });

    await fireEvent.click(screen.getByRole('button', { name: 'Confirm repair' }));

    expect(onrepair).toHaveBeenCalledTimes(1);
  });

  it('disables the button while the repair is on its way', () => {
    render(MachineDownBanner, { props: { machine, repairing: true, onrepair: vi.fn() } });

    expect(screen.getByRole('button', { name: 'Confirming...' })).toBeDisabled();
  });
});
