/**
 * Tailwind classes for the prototype's form controls, shared by every form so they all look the same.
 * Add the background colour where it is used: `bg-yellow` for the main button, `bg-page` for a secondary one.
 *
 * @module styles
 */

/** A full-width button with a hard shadow that moves in on hover, as `.bt.f` in the prototype. */
export const button =
  'w-full border-2 border-ink px-[18px] py-2.5 font-semibold shadow-[4px_4px_0_var(--color-ink)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[2px_2px_0_var(--color-ink)]';

/** An input, select or textarea, as in the prototype. */
export const field = 'mt-1 block w-full border-2 border-ink bg-page p-2.5 font-normal';

/** The label around a field: the label text sits above the field. */
export const label = 'mb-3 block text-sm font-semibold';
