/**
 * Component tests for the SupplyChain molecule.
 *
 * @module tests/components/molecules/SupplyChain
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import SupplyChain from '../../../src/lib/components/molecules/SupplyChain.svelte';
import { order, orderException } from '../../helpers/testData.js';

/** The steps of the supply chain, each with the title a mouse user sees on hover. */
const steps = (container: HTMLElement) => [...container.querySelectorAll('[title]')];

/** How every step is drawn: filled when passed, magenta with an issue, a thick border when current, dashed when still to come. */
const stepStates = (container: HTMLElement) =>
  steps(container).map((step) => {
    if (step.classList.contains('bg-ink')) return 'passed';
    if (step.classList.contains('border-magenta')) return 'issue';
    if (step.classList.contains('border-3')) return 'current';
    return 'coming';
  });

/** Tests for US-CT-07 AC6 and AC7: the seven happy flow steps of an order at a glance, with the step that has an issue. */
describe('SupplyChain', () => {
  it('AC6: shows the seven happy flow steps in order, by their readable names', () => {
    const { container } = render(SupplyChain, { props: { order: order() } });

    expect(steps(container).map((step) => step.getAttribute('title'))).toEqual([
      'Order received',
      'Stock reserved',
      'Sent to print',
      'Printing',
      'Ready to ship',
      'In transit',
      'Delivered'
    ]);
  });

  it('AC6: shows the passed steps, the current step and the steps still to come of an order halfway', () => {
    const { container } = render(SupplyChain, { props: { order: order({ current_status: 'PRINTING' }) } });

    expect(stepStates(container)).toEqual(['passed', 'passed', 'passed', 'current', 'coming', 'coming', 'coming']);
  });

  it('AC6: shows only steps still to come after the first step', () => {
    const { container } = render(SupplyChain, { props: { order: order({ current_status: 'ORDER_RECEIVED' }) } });

    expect(stepStates(container)).toEqual(['current', 'coming', 'coming', 'coming', 'coming', 'coming', 'coming']);
  });

  it('AC6: shows every step passed before the last step', () => {
    const { container } = render(SupplyChain, { props: { order: order({ current_status: 'DELIVERED' }) } });

    expect(stepStates(container)).toEqual(['passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'current']);
  });

  it('tells a screen reader the current step in one sentence instead of seven icons', () => {
    render(SupplyChain, { props: { order: order({ current_status: 'READY_TO_SHIP' }) } });

    expect(screen.getByRole('img', { name: 'Step 5 of 7: Ready to ship' })).toBeInTheDocument();
  });

  it('AC7: marks only the current step of an order with an open issue', () => {
    const { container } = render(SupplyChain, {
      props: { order: order({ current_status: 'PRINTING', open_exceptions: [orderException()] }) }
    });

    expect(stepStates(container)).toEqual(['passed', 'passed', 'passed', 'issue', 'coming', 'coming', 'coming']);
  });

  it('AC7: shows the error icon and name of the issue on the step, so it does not rely on colour alone', () => {
    const { container } = render(SupplyChain, {
      props: { order: order({ current_status: 'PRINTING', open_exceptions: [orderException()] }) }
    });

    const issueSteps = container.querySelectorAll('[title$="has an issue"]');
    expect(issueSteps).toHaveLength(1);
    expect(issueSteps[0]).toHaveAttribute('title', 'Printing, has an issue');
    expect(issueSteps[0]).toHaveTextContent('error');
  });

  it('AC7: tells a screen reader that the current step has an issue', () => {
    render(SupplyChain, { props: { order: order({ current_status: 'IN_TRANSIT', open_exceptions: [orderException()] }) } });

    expect(screen.getByRole('img', { name: 'Step 6 of 7: In transit, has an issue' })).toBeInTheDocument();
  });

  it('AC7: marks no step of an order without an open issue', () => {
    const { container } = render(SupplyChain, { props: { order: order({ current_status: 'PRINTING', open_exceptions: [] }) } });

    expect(stepStates(container)).not.toContain('issue');
    expect(container.querySelector('[title$="has an issue"]')).not.toBeInTheDocument();
  });
});
