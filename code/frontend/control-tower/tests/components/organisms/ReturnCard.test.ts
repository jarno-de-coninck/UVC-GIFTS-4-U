/**
 * Component tests for the ReturnCard organism.
 *
 * @module tests/components/organisms/ReturnCard
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ReturnCard from '../../../src/lib/components/organisms/ReturnCard.svelte';
import { orderReturn } from '../../helpers/testData.js';

/** Tests for US-CT-12 AC2 and AC3: the details of the newest return on the order detail page. */
describe('ReturnCard', () => {
  it('shows the step of the return', () => {
    render(ReturnCard, { props: { orderReturn: orderReturn({ step: 'RECEIVED' }) } });

    expect(screen.getByText('Return received')).toBeInTheDocument();
  });

  it('AC2: shows the readable reason of the return', () => {
    render(ReturnCard, { props: { orderReturn: orderReturn({ reason: 'DAMAGED' }) } });

    expect(screen.getByText('Damaged')).toBeInTheDocument();
    expect(screen.queryByText('DAMAGED')).not.toBeInTheDocument();
  });

  it('AC3: shows the agreed outcome of the return', () => {
    render(ReturnCard, { props: { orderReturn: orderReturn({ outcome: 'REPLACEMENT' }) } });

    expect(screen.getByText('Replacement agreed')).toBeInTheDocument();
  });

  it('AC3: says the outcome is not agreed yet, instead of leaving it out', () => {
    render(ReturnCard, { props: { orderReturn: orderReturn({ step: 'REQUESTED', outcome: null }) } });

    expect(screen.getByText('Not agreed yet')).toBeInTheDocument();
    // No outcome label, such as "Reprint agreed" or "Return rejected"
    expect(screen.queryByText(/(agreed|rejected)$/)).not.toBeInTheDocument();
  });
});
