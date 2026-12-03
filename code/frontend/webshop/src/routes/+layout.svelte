<script lang="ts">
  import '../app.css';

  let { children } = $props();
</script>

<svelte:head>
  <title>GIFTS-4-U | Product catalogue</title>
  <meta
    name="description"
    content="Browse the six gifts available from GIFTS-4-U."
  />
</svelte:head>

{@render children()}
