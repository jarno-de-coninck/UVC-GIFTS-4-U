<script lang="ts">
  import { onDestroy } from 'svelte';
  import { getAssetSrc } from '#lib/api/webshopApi.js';
  import { MAX_UPLOAD_MB } from '#lib/types/personalisation.js';

  interface Props {
    /** For example "Your photo". */
    label: string;
    /** The `asset_url` of the uploaded image; empty until the upload is done. */
    assetUrl?: string;
    /** Uploads the file and returns its `asset_url`. */
    upload: (file: File) => Promise<string>;
  }

  let { label, assetUrl = $bindable(''), upload }: Props = $props();

  const TYPES = ['image/png', 'image/jpeg'];

  let uploading = $state(false);
  let error = $state('');
  /** Counts the chosen files, so the answer to an earlier one is ignored. */
  let latest = 0;

  async function choose(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    const current = ++latest;
    assetUrl = '';
    error = '';
    uploading = false;
    if (!file) return;

    // Tells it right away, without sending the file. The webshop-service checks it again, by its content
    if (!TYPES.includes(file.type)) {
      error = 'This file is not an image we can print. Upload a PNG or JPG.';
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      error = `This file is too large. The maximum is ${MAX_UPLOAD_MB} MB.`;
      return;
    }

    uploading = true;
    try {
      const uploaded = await upload(file);
      if (current === latest) assetUrl = uploaded;
    } catch (err) {
      if (current === latest) error = err instanceof Error ? err.message : 'Could not upload the file.';
    } finally {
      if (current === latest) uploading = false;
    }
  }

  onDestroy(() => {
    latest++;
  });
</script>

<div class="mt-4">
  <label class="block">
    <span class="mb-1.5 block font-semibold">{label}</span>
    <input
      type="file"
      accept={TYPES.join(',')}
      onchange={choose}
      aria-invalid={error !== ''}
      aria-describedby="upload-hint{error ? ' upload-error' : ''}"
      class="w-full border-2 border-dashed border-ink bg-white p-4 file:mr-3 file:border-2 file:border-solid file:border-ink file:bg-yellow file:px-3 file:py-1 file:font-semibold"
    />
  </label>
  <p id="upload-hint" class="mt-1 text-sm text-muted">PNG or JPG, at most {MAX_UPLOAD_MB} MB</p>

  {#if uploading}
    <p class="mt-2 font-semibold" role="status">Uploading...</p>
  {:else if error}
    <p id="upload-error" class="mt-2 border-2 border-ink bg-out-bg px-3 py-2 font-semibold" role="alert">{error}</p>
  {:else if assetUrl}
    <img src={getAssetSrc(assetUrl)} alt="{label}, uploaded" class="mt-2 h-32 max-w-full border-2 border-ink object-contain" />
  {/if}
</div>
