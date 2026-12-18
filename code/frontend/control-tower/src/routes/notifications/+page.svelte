<script lang="ts">
  import { onMount } from 'svelte';
  import NotificationList from '#lib/components/organisms/NotificationList.svelte';
  import Pagination, { PAGE_SIZES, type PageSize } from '#lib/components/molecules/Pagination.svelte';
  import { fetchNotifications, markNotificationRead, subscribeToOrders } from '#lib/api.js';
  import type { Notification, Page } from '#lib/types.js';
  import type { Snapshot } from './$types';

  /** The page of notifications shown; undefined until the first one is loaded, so it never says "No notifications" too early */
  let list: Page<Notification> | undefined = $state();

  /** The page and page size asked for last, so a live update during Previous or Next doesn't undo the click. */
  let requestedPage = 1;
  let requestedSize: PageSize = PAGE_SIZES[0];

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the page asked for last. When that fails, the last list stays and the next live update loads it again. */
  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchNotifications(requestedPage, requestedSize);
      // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad === latestLoad) list = loaded;
    } catch {
      // Keeps the last list
    }
  }

  /** Shows another page, or another number of notifications per page. */
  function showPage(page: number, pageSize = requestedSize) {
    requestedPage = page;
    requestedSize = pageSize;
    load();
  }

  /** SvelteKit remembers the page and page size in this tab, so Back from an order shows the same part of the list. */
  export const snapshot: Snapshot<{ page: number; pageSize: PageSize }> = {
    capture: () => ({ page: requestedPage, pageSize: requestedSize }),
    restore: ({ page, pageSize }) => showPage(page, pageSize)
  };

  /** Marks a notification as read when its order is opened (US-CT-27 AC6). The link itself opens the order. */
  async function markRead({ notification_id, is_read }: Notification) {
    if (is_read) return;
    try {
      await markNotificationRead(notification_id);
    } catch {
      // The order still opens; the notification stays new, so the employee can click it again
    }
  }

  onMount(() => {
    load();
    // The API sends a message after every event and every read notification, so the list updates without a page reload (AC1)
    return subscribeToOrders(load);
  });
</script>

<h1>Notifications</h1>
{#if list}
  <NotificationList notifications={list.data} onopen={markRead} />
  <Pagination
    items="Notifications"
    page={list.page}
    pageSize={list.page_size}
    total={list.total}
    onpagechange={(page) => showPage(page)}
    onpagesizechange={(pageSize) => showPage(1, pageSize)}
  />
{/if}
