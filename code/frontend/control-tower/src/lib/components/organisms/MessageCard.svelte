<script lang="ts">
  import { untrack } from 'svelte';
  import { sendMessage } from '#lib/api.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import { button, field, label } from '#lib/styles.js';
  import type { TrackedOrder } from '#lib/types.js';

  /** The "Message a partner" card of the order detail page (US-CT-32): the message is emailed to the partner. */
  let { order }: { order: TrackedOrder } = $props();

  /** The partners a message can go to: the companies in the supply chain, not our own webshop or Control Tower */
  const RECIPIENTS = ['WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT'] as const;

  /** The same limit as the API, so the field never accepts a message the API refuses */
  const MAX_MESSAGE_LENGTH = 2000;

  /** Unique per card, so the card is named by its own heading */
  const headingId = $props.id();

  /** Starts at the partner that has to act on the order, undefined when that is none of them. Then follows the employee, not later changes of the order */
  let recipient = $state(untrack(() => RECIPIENTS.find((partner) => partner === order.responsible_partner)));
  let message = $state('');
  /** "Message sent to DHL" after a send, until the employee types again */
  let status = $state('');
  /** Why the message was not sent */
  let error = $state('');
  /** True while the message is on its way: a double click doesn't send it twice, and the fields can't change */
  let sending = $state(false);

  /** Sends the message and empties the field. When that fails the text stays, so the employee can try again. */
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    // Instead of disabling the button: the browser would drop the focus, and a keyboard user would lose their place
    if (sending) return;
    status = '';
    error = '';
    if (!message.trim()) {
      error = 'Message cannot be empty';
      return;
    }
    if (!recipient) {
      error = 'Choose a partner';
      return;
    }
    sending = true;
    try {
      await sendMessage(order.order_id, recipient, message);
      status = `Message sent to ${PARTNER_NAMES[recipient]}`;
      message = '';
    } catch {
      error = 'The message could not be sent. Try again.';
    } finally {
      sending = false;
    }
  }

  /** Clears the messages of the last send once the employee changes something. */
  function clearFeedback() {
    status = '';
    error = '';
  }
</script>

<!-- A card in the style of the other cards in the sidebar -->
<section aria-labelledby={headingId} class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 id={headingId} class="mb-2 font-display text-[19px] leading-tight">Message a partner</h2>
  <form onsubmit={submit} oninput={clearFeedback}>
    <label class={label}>
      Partner
      <select class={field} disabled={sending} bind:value={recipient}>
        <option value={undefined} disabled>Choose a partner</option>
        {#each RECIPIENTS as partner (partner)}
          <option value={partner}>{PARTNER_NAMES[partner]}</option>
        {/each}
      </select>
    </label>
    <label class={label}>
      Message
      <textarea class="{field} resize-y" rows="4" maxlength={MAX_MESSAGE_LENGTH} readonly={sending} bind:value={message}></textarea>
    </label>
    {#if error}
      <p role="alert" class="mb-3 font-semibold text-magenta">{error}</p>
    {/if}
    <button type="submit" class="{button} bg-yellow">{sending ? 'Sending…' : 'Send'}</button>
    {#if status}
      <p role="status" class="mt-2 font-semibold">{status}</p>
    {/if}
  </form>
</section>
