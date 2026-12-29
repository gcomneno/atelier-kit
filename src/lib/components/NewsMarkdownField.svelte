<script>
  import { untrack } from 'svelte';
  import NewsMarkdown from './NewsMarkdown.svelte';
  import StudioFieldLabel from './StudioFieldLabel.svelte';
  import { useI18n } from '$lib/i18n/context.js';
  const t = useI18n();
  /** @type {{ value: string, label: string, rows?: number, onvaluechange?: (name: string, value: string) => void }} */
  let { value, label, rows = 10, onvaluechange } = $props();
  let draft = $state(untrack(() => value));
  $effect(() => { draft = value; });
  $effect(() => { onvaluechange?.('body', draft); });
</script>

<label>
  <StudioFieldLabel {label} required hint={t('studio.newsEdit.markdownHint')} />
  <textarea name="body" {rows} required bind:value={draft}></textarea>
</label>
<details class="markdown-preview">
  <summary>{t('studio.newsEdit.markdownPreview')}</summary>
  <NewsMarkdown source={draft} />
</details>

<style>
  .markdown-preview { min-width: 0; border: 1px solid var(--studio-border); padding: 1rem; border-radius: .5rem; }
  summary { cursor: pointer; }
</style>
