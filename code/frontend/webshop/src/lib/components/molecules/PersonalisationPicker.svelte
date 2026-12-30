<script lang="ts">
  import ImageUpload from './ImageUpload.svelte';
  import { uploadImage } from '#lib/api/webshopApi.js';
  import { MAX_TEXT_LENGTH, type PersonalisationChoice } from '#lib/types/personalisation.js';

  interface Props {
    /** Used in the heading, for example "Personalise your photo mug". */
    productName: string;
    choice?: PersonalisationChoice;
    text?: string;
    /** The uploaded photo or logo; empty until the upload is done. */
    assetUrl?: string;
    upload?: (file: File) => Promise<string>;
  }

  let {
    productName,
    choice = $bindable('NONE'),
    text = $bindable(''),
    assetUrl = $bindable(''),
    upload = uploadImage
  }: Props = $props();

  const options: { value: PersonalisationChoice; label: string; icon: string }[] = [
    { value: 'NONE', label: 'None', icon: 'block' },
    { value: 'TEXT', label: 'Text', icon: 'title' },
    { value: 'PHOTO', label: 'Photo', icon: 'add_photo_alternate' },
    { value: 'LOGO', label: 'Logo', icon: 'image' }
  ];
</script>

<fieldset class="border-2 border-ink bg-white p-4">
  <legend class="px-1 font-display text-lg">Personalise your {productName.toLowerCase()}</legend>

  <div class="flex flex-wrap gap-2">
    {#each options as option (option.value)}
      <label
        class="cursor-pointer border-2 border-ink px-3.5 py-1.5 font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 {choice ===
        option.value
          ? 'bg-yellow shadow-[3px_3px_0_var(--color-ink)]'
          : 'bg-white'}"
      >
        <input
          type="radio"
          name="personalisation"
          value={option.value}
          bind:group={choice}
          onchange={() => (assetUrl = '')}
          class="sr-only"
        />
        <span class="material-icons" aria-hidden="true">{option.icon}</span>
        {option.label}
      </label>
    {/each}
  </div>

  {#if choice === 'TEXT'}
    <label class="mt-4 block">
      <span class="mb-1.5 block font-semibold">Your text</span>
      <input
        type="text"
        bind:value={text}
        maxlength={MAX_TEXT_LENGTH}
        placeholder="Happy birthday!"
        aria-describedby="personalisation-text-count"
        class="w-full border-2 border-ink bg-white px-3 py-2"
      />
    </label>
    <p id="personalisation-text-count" class="mt-1 text-sm text-muted">{text.length}/{MAX_TEXT_LENGTH} characters</p>
  {:else if choice === 'PHOTO' || choice === 'LOGO'}
    <!-- A photo and a logo are separate uploads: choosing the other one starts again -->
    {#key choice}
      <ImageUpload label={choice === 'PHOTO' ? 'Your photo' : 'Your logo'} bind:assetUrl {upload} />
    {/key}
  {/if}
</fieldset>
