<script lang="ts">
  import { resolve } from '$app/paths';
  import Badge from '../atoms/Badge.svelte';
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import { formatDateTime } from '#lib/format.js';
  import type { Notification } from '#lib/types.js';

  /** The notifications about issues on orders (US-CT-27) and late orders (US-CT-29), in the order the API returns them: newest first. */
  let {
    notifications,
    onopen
  }: {
    notifications: Notification[];
    /** Called when the employee opens the order of a notification, also in a new tab */
    onopen: (notification: Notification) => void;
  } = $props();
</script>

{#if notifications.length > 0}
  <ul class="border-2 border-ink bg-white">
    {#each notifications as notification (notification.notification_id)}
      <li class="border-b border-gray-300 last:border-b-0">
        <!-- The whole row is the link, so it is easy to click. A middle click opens a new tab without a click event -->
        <a
          class="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 hover:bg-page"
          href={resolve('/orders/[orderId]', { orderId: notification.order_id })}
          onclick={() => onopen(notification)}
          onauxclick={(event) => event.button === 1 && onopen(notification)}
        >
          <!-- Which order, what goes wrong and who has to solve it (AC2, AC3, AC4) -->
          <span class={['underline', !notification.is_read && 'font-semibold']}>{notification.order_number}</span>
          <ExceptionBadge exception={notification} />
          {#if !notification.is_read}<Badge label="New" icon="notifications" tone="warning" />{/if}
          <time class="ml-auto text-sm opacity-70" datetime={notification.sent_at}>{formatDateTime(notification.sent_at)}</time>
          <!-- On its own line. break-words: free text of the partner, so a long word must not widen the page -->
          <span class="w-full text-sm break-words">{notification.message}</span>
        </a>
      </li>
    {/each}
  </ul>
{:else}
  <p class="border-2 border-ink bg-white p-2">No notifications</p>
{/if}
