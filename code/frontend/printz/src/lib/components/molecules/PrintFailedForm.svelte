<script lang="ts">
  import { RefusedError } from '#lib/errors.js';
  import { REASONS } from '#lib/reasons.js';
  import type { PrintJob } from '#lib/types.js';

  /**
   * The Print failed form of one printing job (US-PZ-10 AC1). The reason is picked from the quality
   * reasons (US-PZ-11 AC1): a failed print is always a quality problem.
   */
  let {
    job,
    send,
    onclose
  }: {
    job: PrintJob;
    /** Saves the failed print; throws when the API refuses it or cannot be reached */
    send: (reason: string) => Promise<void>;
    /** Called after the failed print was saved, or when the user cancels */
    onclose: () => void;
  } = $props();

  /** Unique per form, so the form is named by its own heading */
  const titleId = $props.id();

  let reason = $state('');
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
    error = '';
    sending = true;
    try {
      await send(reason);
      onclose();
    } catch (err) {
      error = err instanceof RefusedError ? err.message : 'The failed print could not be saved. Check that the PRINTZ API is running and try again.';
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
  <h2 id={titleId} class="font-display text-[19px] leading-tight">Print failed for {job.order_number}</h2>
  <p class="mb-3 text-muted">The job stops and the Control Tower gets a quality problem for this order.</p>
  <label class="mb-3 block font-semibold">
    Reason
    <select class="mt-1 block w-full border-2 border-ink bg-white p-2 font-normal" required bind:value={reason}>
      <option value="" disabled>Choose a reason</option>
      {#each REASONS.QUALITY as option (option)}
        <option value={option}>{option}</option>
      {/each}
    </select>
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
      {sending ? 'Saving...' : 'Mark as failed'}
    </button>
    <button type="button" class="border-2 border-ink bg-white px-3 py-1 font-semibold" onclick={onclose}>Cancel</button>
  </div>
</form>
