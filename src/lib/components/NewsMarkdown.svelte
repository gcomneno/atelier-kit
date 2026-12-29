<script>
  import { Markdown } from 'giadaware-ui-components';

  /** @type {{ source: string }} */
  let { source } = $props();
</script>

<div class="news-markdown"><Markdown {source} /></div>

<style>
  .news-markdown { min-width: 0; overflow-wrap: anywhere; }
  .news-markdown :global(.giu-markdown > * + *) { margin-top: 1.1rem; }
  .news-markdown :global(pre) { max-width: 100%; overflow-x: auto; white-space: pre; }
  .news-markdown :global(p) { white-space: normal; }
</style>
