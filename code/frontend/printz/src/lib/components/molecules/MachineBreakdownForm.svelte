<script lang="ts">
  import { REASONS } from '#lib/reasons.js';

  /**
   * The Machine breakdown form (US-PZ-09 AC1). The reason is picked from the time reasons (US-PZ-11 AC1): a broken
   * machine makes every order later, it doesn't make a print worse.
   */
  let {
    send,
    onclose
  }: {
    /** Saves the breakdown; throws when the API cannot be reached */
    send: (reason: string, delayHours: number) => Promise<void>;
    /** Called after the breakdown was saved, or when the user cancels */
    onclose: () => void;
  } = $props();

  /** Unique per form, so the form is named by its own heading */
  const titleId = $props.id();

  let reason = $state('');
  // A number input gives a number, or null when it is empty
  let hours: number | null = $state(null);
  /** Why the last save was refused, shown above the buttons */
  let error = $state('');
  /** True while the request is on its way, so a double click doesn't save it twice */
  let sending = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!reason) {
      error = 'Choose a reason.';
      return;
    }
    // The API only takes whole hours, at least 1
    if (hours === null || !Number.isInteger(hours) || hours < 1) {
      error = 'Enter a repair time of at least 1 whole hour.';
      return;
    }
    error = '';
    sending = true;
    try {
      await send(reason, hours);
      onclose();
    } catch {
      error = 'The machine breakdown could not be saved. Check that the PRINTZ API is running and try again.';
    } finally {
      sending = false;
    }
  }

  /** Moves the focus to the reason when the form opens, so a keyboard user starts there. */
  function focusFirstField(form: HTMLFormElement) {
    form.querySelector<HTMLElement>('select')?.focus();
  }
</script>

<!-- novalidate: submit() shows its own, clearer message instead of the browser's -->
<form
  novalidate
  aria-labelledby={titleId}
  class="mb-4 max-w-[440px] border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]"
  onsubmit={submit}
  use:focusFirstField
>
  <h2 id={titleId} class="font-display text-[19px] leading-tight">Machine breakdown</h2>
  <p class="mb-3 text-muted">
    Every queued and printing job is delayed by the repair time, and the Control Tower gets a time problem for each order.
  </p>
  <label class="mb-3 block font-semibold">
    Reason
    <select class="mt-1 block w-full border-2 border-ink bg-white p-2 font-normal" required bind:value={reason}>
      <option value="" disabled>Choose a reason</option>
      {#each REASONS.TIME as option (option)}
        <option value={option}>{option}</option>
      {/each}
    </select>
  </label>
  <label class="mb-3 block font-semibold">
    Expected repair time (hours)
    <input
      type="number"
      min="1"
      step="1"
      required
      class="mt-1 block w-full border-2 border-ink p-2 font-normal"
      bind:value={hours}
    />
  </label>
  {#if error}
    <p role="alert" class="mb-3 font-semibold">{error}</p>
  {/if}
  <div class="flex gap-2">
    <button
      type="submit"
      class="border-2 border-ink bg-yellow px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
      disabled={sending}
    >
      {sending ? 'Saving...' : 'Report breakdown'}
    </button>
    <button type="button" class="border-2 border-ink bg-white px-3 py-1 font-semibold" onclick={onclose}>Cancel</button>
  </div>
</form>
