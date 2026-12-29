<script>
  import { Button, FormActions, PageIntro, Panel } from 'giadaware-ui-components';
  import { untrack } from 'svelte';
  import NewsMarkdownField from '$lib/components/NewsMarkdownField.svelte';
  import { newNewsBodyFormat } from '$lib/news-body-format.js';
  import MarkedTextField from '$lib/components/MarkedTextField.svelte';
  import { enhance } from '$app/forms';
  import StudioFieldLabel from '$lib/components/StudioFieldLabel.svelte';
  import StudioFormLegend from '$lib/components/StudioFormLegend.svelte';
  import StudioFormStatus from '$lib/components/AtelierFormStatus.svelte';
  import { useI18n } from '$lib/i18n/context.js';

  const t = useI18n();

  let { data, form } = $props();

  const newsForm = $derived(
    form?.form ?? {
      id: '',
      title: '',
      date: data.defaultDate,
      body: '',
      excerpt: '',
      image_alt: ''
    }
  );
  let newsId = $state(untrack(() => newsForm.id));
  let bodyDraft = $state(untrack(() => newsForm.body));
  $effect(() => { newsId = newsForm.id; bodyDraft = newsForm.body; });
  function updateBody(/** @type {string} */ _name, /** @type {string} */ text) { bodyDraft = text; }
</script>

<svelte:head>
  <title>{t('studio.newsNew.pageTitle')}</title>
</svelte:head>

<PageIntro>
  {t('studio.newsNew.intro')}
</PageIntro>

<Panel title={t('studio.newsNew.title')} id="news-create" class="atelier-studio-panel">

  <div class="panel-summary">
    <p>{t('studio.newsNew.introPanel')}</p>
  </div>

  <form method="POST" action="?/createNews" enctype="multipart/form-data" use:enhance class="studio-form">
    <StudioFormLegend />

    <label>
      <StudioFieldLabel label={t('studio.newsNew.id')} required hint={t('studio.newsNew.idHint')} />
      <input
        name="id"
        bind:value={newsId}
        required
        pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
        title={t('studio.newsNew.idPattern')}
      />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.newsNew.titleField')} optional />
      <MarkedTextField name="title" value={newsForm.title} />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.newsNew.date')} required hint={t('studio.newsNew.dateHint')} />
      <input name="date" type="date" value={newsForm.date} required />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.newsNew.excerpt')} optional hint={t('studio.newsNew.excerptHint')} />
      <MarkedTextField name="excerpt" value={newsForm.excerpt} multiline rows={2} />
    </label>

    {#if newNewsBodyFormat(newsId) === 'markdown'}
      <NewsMarkdownField label={t('studio.newsNew.body')} value={bodyDraft} rows={8} onvaluechange={updateBody} />
    {:else}
      <label>
        <StudioFieldLabel label={t('studio.newsNew.body')} required />
        <MarkedTextField name="body" value={bodyDraft} multiline rows={8} onvaluechange={updateBody} />
      </label>
    {/if}

    <label>
      <StudioFieldLabel
        label={t('studio.newsNew.photo')}
        optional
        hint={t('studio.newsNew.photoHint', { id: newsForm.id || 'post-id' })}
      />
      <input type="file" name="image_upload" accept="image/jpeg,image/png,image/webp" />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.newsNew.imageAlt')} optional />
      <input name="image_alt" value={newsForm.image_alt ?? ''} />
    </label>

    <FormActions>
      <Button type="submit">{t('studio.newsNew.create')}</Button>
      <a class="secondary-link" href="/studio/news">{t('studio.newsNew.cancel')}</a>
    </FormActions>

    <StudioFormStatus message={form?.createMessage} status={form?.createStatus} />
  </form>
</Panel>

<style>

  .secondary-link {
    color: var(--studio-accent);
    font-weight: 600;
    text-decoration: none;
  }

  .secondary-link:hover {
    text-decoration: underline;
  }
</style>
