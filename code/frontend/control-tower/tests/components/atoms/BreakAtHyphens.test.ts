/**
 * Component tests for the BreakAtHyphens atom.
 *
 * @module tests/components/atoms/BreakAtHyphens
 */
import { render } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import BreakAtHyphens from '../../../src/lib/components/atoms/BreakAtHyphens.svelte';

/** The HTML of an element without the empty comments Svelte puts between the parts of a block. */
const html = (element: Element) => element.innerHTML.replaceAll('<!---->', '');

/** Tests for US-CT-45 AC5: codes may wrap after a hyphen in every browser. */
describe('BreakAtHyphens', () => {
  it('AC5: allows a line break after every hyphen', () => {
    const { container } = render(BreakAtHyphens, { props: { text: 'G4U-2026-000123' } });

    expect(html(container)).toBe('G4U-<wbr>2026-<wbr>000123');
  });

  it('keeps the text the same, so copying the code still works', () => {
    const { container } = render(BreakAtHyphens, { props: { text: 'MUG-WHT-330ML-001, TSH-WHT-M-001' } });

    expect(container.textContent).toBe('MUG-WHT-330ML-001, TSH-WHT-M-001');
  });

  it('adds nothing to a text without hyphens', () => {
    const { container } = render(BreakAtHyphens, { props: { text: 'BEAR001' } });

    expect(container.querySelector('wbr')).toBeNull();
    expect(container.textContent).toBe('BEAR001');
  });
});
