<script lang="ts">
  /** Name of a Material Icon, for example "star". */
  let { name }: { name: string } = $props();
</script>

<!-- Decorative: the text next to it carries the meaning -->
<span class="material-icons" aria-hidden="true">{name}</span>
