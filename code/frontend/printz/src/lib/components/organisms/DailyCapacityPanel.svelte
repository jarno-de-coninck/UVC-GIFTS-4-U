<script lang="ts">
  import { formatDate } from '#lib/format.js';
  import type { DailyCapacity } from '#lib/types.js';

  /**
   * The daily print capacity (US-PZ-06): a table with how many jobs fit on each day and how many are planned on it, and a
   * form to set the capacity of a day (AC1). A new print job is planned on the first day that still has room (AC2), so a
   * full day shows as full. The page loads the days and sends the form; this panel only shows them.
   */
  let {
    days,
    send
  }: {
    /** The days from today on, as the API gives them; null while loading, or when they could not be loaded */
    days: DailyCapacity[] | null;
    /** Saves the capacity of one day; throws when the API cannot be reached or refuses it */
    send: (capacityDate: string, maxJobsPerDay: number) => Promise<void>;
  } = $props();

  /** Unique per panel, so the section is named by its own heading */
  const titleId = $props.id();

  let capacityDate = $state('');
  // A number input gives a number, or null when it is empty
  let maxJobs: number | null = $state(null);
  /** Why the last save was refused, and the confirmation of the last save */
  let error = $state('');
  let saved = $state('');
  /** True while the request is on its way, so a double click doesn't save it twice */
  let sending = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saved = '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(capacityDate)) {
      error = 'Choose a day.';
      return;
    }
    // The API only takes whole numbers, at least 0
    if (maxJobs === null || !Number.isInteger(maxJobs) || maxJobs < 0) {
      error = 'Enter a capacity of 0 or more whole print jobs.';
      return;
    }
    error = '';
    sending = true;
    try {
      await send(capacityDate, maxJobs);
      saved = `Capacity of ${formatDate(capacityDate)} set to ${maxJobs} ${maxJobs === 1 ? 'print job' : 'print jobs'}.`;
    } catch {
      error = 'The daily capacity could not be saved. Check that the PRINTZ API is running and try again.';
    } finally {
      sending = false;
    }
  }
</script>

<section aria-labelledby={titleId} class="mt-8">
  <h2 id={titleId} class="mb-1 font-display text-[19px] leading-tight">Daily capacity</h2>
  <p class="mb-3 text-muted">
    How many print jobs fit on a day. A new print job is planned on the first day from today that still has room. A lower
    capacity doesn't move jobs that are already planned.
  </p>

  <form
    novalidate
    aria-label="Set the daily capacity"
    class="mb-4 flex max-w-[640px] flex-wrap items-end gap-3 border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]"
    onsubmit={submit}
  >
    <label class="block font-semibold">
      Day
      <input type="date" required class="mt-1 block border-2 border-ink p-2 font-normal" bind:value={capacityDate} />
    </label>
    <label class="block font-semibold">
      Print jobs per day
      <input
        type="number"
        min="0"
        step="1"
        required
        class="mt-1 block w-32 border-2 border-ink p-2 font-normal"
        bind:value={maxJobs}
      />
    </label>
    <button
      type="submit"
      class="border-2 border-ink bg-yellow px-3 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
      disabled={sending}
    >
      {sending ? 'Saving...' : 'Set capacity'}
    </button>
    {#if error}
      <p role="alert" class="w-full font-semibold">{error}</p>
    {/if}
    {#if saved}
      <p role="status" class="w-full font-semibold">{saved}</p>
    {/if}
  </form>

  {#if days === null}
    <p class="text-muted">The daily capacity is not loaded yet.</p>
  {:else if days.length === 0}
    <p class="text-muted">No day has a capacity yet. A day gets the default capacity as soon as a print job is planned on it.</p>
  {:else}
    <div class="relative overflow-x-auto">
      <table class="w-full max-w-[640px] border-collapse border-2 border-ink bg-white">
        <thead>
          <tr>
            <th class="border-b-2 border-ink p-2 text-left">Day</th>
            <th class="border-b-2 border-ink p-2 text-right">Planned</th>
            <th class="border-b-2 border-ink p-2 text-right">Capacity</th>
            <th class="border-b-2 border-ink p-2 text-left">Room</th>
          </tr>
        </thead>
        <tbody>
          {#each days as day (day.capacity_date)}
            {@const room = day.max_jobs_per_day - day.planned_jobs}
            <tr>
              <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDate(day.capacity_date)}</td>
              <td class="border-b border-gray-300 p-2 text-right">{day.planned_jobs}</td>
              <td class="border-b border-gray-300 p-2 text-right">{day.max_jobs_per_day}</td>
              <td class="border-b border-gray-300 p-2">
                {#if room > 0}
                  {room} free
                {:else}
                  <span class="border-2 border-ink bg-yellow px-2 font-semibold">Full</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
