<script lang="ts">
  import { untrack } from 'svelte';
  import { saveNotes } from '#lib/api.js';
  import { button } from '#lib/styles.js';

  /**
   * The employee's own note on an order, on its detail page (US-CT-21 AC8).
   * Only for the Control Tower: the partners don't see it.
   */
  let {
    orderId,
    notes
  }: {
    orderId: string;
    /** The saved note; null when there is none */
    notes: string | null;
  } = $props();

  /** The same limit as the API, so the field never accepts a note the API refuses */
  const MAX_NOTES_LENGTH = 2000;

  /** Unique per card, so the field is named by its own heading */
  const headingId = $props.id();

  /** The text in the field. Starts at the saved note, then follows the employee: a live reload must not overwrite their typing */
  let draft = $state(untrack(() => notes ?? ''));
  /** "Note saved" after a save, until the employee types again */
  let status = $state('');
  /** Why the last save failed */
  let error = $state('');
  /** True while the note is on its way: a double click doesn't send it twice, and the field is read-only so the answer can't overwrite new typing */
  let saving = $state(false);

  /** Saves the note and shows the text the API saved. */
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    error = '';
    try {
      draft = (await saveNotes(orderId, draft)).notes ?? '';
      status = 'Note saved';
    } catch {
      error = 'The note could not be saved. Try again.';
    } finally {
      saving = false;
    }
  }
</script>

<!-- A card in the style of the other cards in the sidebar -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 id={headingId} class="mb-2 font-display text-[19px] leading-tight">Notes</h2>
  <form onsubmit={submit}>
    <textarea
      class="mb-3 min-h-32 w-full resize-y border-2 border-ink p-2"
      rows="5"
      maxlength={MAX_NOTES_LENGTH}
      aria-labelledby={headingId}
      readonly={saving}
      bind:value={draft}
      oninput={() => (status = '')}
    ></textarea>
    {#if error}
      <p role="alert" class="mb-3 font-semibold text-magenta">{error}</p>
    {/if}
    <button type="submit" class="{button} bg-yellow" disabled={saving}>Save note</button>
    {#if status}
      <p role="status" class="mt-2 font-semibold">{status}</p>
    {/if}
  </form>
</section>
