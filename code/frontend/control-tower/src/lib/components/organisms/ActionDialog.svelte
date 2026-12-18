<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ConflictError } from '#lib/errors.js';
  import { button, field, label } from '#lib/styles.js';

  let {
    title,
    description,
    textLabel = 'Reason',
    emptyError = 'Enter a reason.',
    submitLabel = 'Send request',
    maxlength,
    send,
    onsent,
    onclose,
    children
  }: {
    /** The question at the top, for example "Request reprint?" */
    title: string;
    /** Which order or product the request is about, and where it goes */
    description: string;
    /** The label of the text field */
    textLabel?: string;
    /** Shown when the text field holds only spaces */
    emptyError?: string;
    /** The text of the main button */
    submitLabel?: string;
    /** The longest text the API accepts; left out when it has no limit */
    maxlength?: number;
    /** Sends the request with the text the employee entered; throws when the API refuses it */
    send: (text: string) => Promise<void>;
    /** Called after the request was sent */
    onsent: () => void;
    /** Called when the employee cancels */
    onclose: () => void;
    /** The fields of this action, shown above the text field; left out when the text is all it needs */
    children?: Snippet;
  } = $props();

  /** Unique per dialog, so the dialog is named by its own title */
  const titleId = $props.id();

  let text = $state('');
  /** Why the last send failed, shown above the buttons */
  let error = $state('');
  /** True while the request is on its way, so a double click doesn't send it twice */
  let sending = $state(false);

  /** Sends the request; the dialog stays open when it fails, with why it failed. */
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    // `required` accepts a text of only spaces, which the API refuses
    if (!text.trim()) {
      error = emptyError;
      return;
    }
    sending = true;
    try {
      await send(text);
      onsent();
    } catch (err) {
      // A conflict won't go away by trying again, so the employee reads why
      error = err instanceof ConflictError ? err.message : 'The request could not be sent. Try again.';
    } finally {
      sending = false;
    }
  }

  /** Closes the dialog on Escape, as a dialog does. */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }

  /** Moves the focus to the first field when the dialog opens, so a keyboard user starts there. */
  function focusFirstField(form: HTMLFormElement) {
    form.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- The modal of the prototype: a dark overlay with the card in the middle -->
<div class="fixed inset-0 z-20 grid place-items-center bg-ink/60 p-4">
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    class="w-full max-w-[440px] border-2 border-ink bg-white p-4 shadow-[8px_8px_0_var(--color-ink)]"
  >
    <form onsubmit={submit} use:focusFirstField>
      <h2 id={titleId} class="mb-2 font-display text-[19px] leading-tight">{title}</h2>
      <p class="mb-3">{description}</p>
      {@render children?.()}
      <label class={label}>
        {textLabel}
        <textarea class={field} rows="3" required {maxlength} bind:value={text}></textarea>
      </label>
      {#if error}
        <p role="alert" class="mb-3 font-semibold text-magenta">{error}</p>
      {/if}
      <button type="submit" class="{button} bg-yellow" disabled={sending}>{submitLabel}</button>
      <button type="button" class="{button} mt-3 bg-page" onclick={onclose}>Cancel</button>
    </form>
  </div>
</div>
