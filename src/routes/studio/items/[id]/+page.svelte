<script>
  import { Button, FormActions, PageIntro, Panel } from 'giadaware-ui-components/studio';
  import MarkedTextField from '$lib/components/MarkedTextField.svelte';
  import { enhance } from '$app/forms';
  import StudioFieldLabel from '$lib/components/StudioFieldLabel.svelte';
  import StudioFormLegend from '$lib/components/StudioFormLegend.svelte';
  import StudioFormStatus from '$lib/components/AtelierFormStatus.svelte';
  import StudioItemGalleryFields from '$lib/components/StudioItemGalleryFields.svelte';
  import StudioItemMetaFields from '$lib/components/StudioItemMetaFields.svelte';
  import StudioItemSignalCloudFields from '$lib/components/StudioItemSignalCloudFields.svelte';
  import StudioItemRelationFields from '$lib/components/StudioItemRelationFields.svelte';
  import { useI18n } from '$lib/i18n/context.js';
  import { studioFormDirty, studioFormEnhanceDirty } from '$lib/studio-form-dirty.js';

  /** @typedef {{ label: string, value: string }} MetaEditRow */
  /** @typedef {{ file: string, alt: string, role: string }} GalleryEditRow */

  const t = useI18n();

  /** @type {import('./$types').PageProps} */
  let { data, form } = $props();

  const itemForm = $derived(form?.itemForm ?? data.itemForm);
  const metaSuggestions = $derived(form?.metaSuggestions ?? data.metaSuggestions);

  /** @type {GalleryEditRow[]} */
  let galleryRows = $state([]);
  /** @type {MetaEditRow[]} */
  let metaRows = $state([]);
  /** @type {Array<{ type: string, target: string, label: string }>} */
  let relationRows = $state([]);
  /** @type {import('$lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState} */
  let signalCloudState = $derived(form?.signalCloudState ?? itemForm.signalCloudState);
  let isDirty = $state(false);
  /** @type {import('$lib/studio-form-dirty.js').StudioFormDirtyControl} */
  const dirtyControl = {};

  const previewImage = $derived(getPreviewImage(galleryRows, itemForm.title));

  $effect(() => {
    galleryRows = itemForm.galleryRows.map((/** @type {GalleryEditRow} */ row) => ({ ...row }));
    metaRows = itemForm.metaRows.map((/** @type {MetaEditRow} */ row) => ({ ...row }));
    relationRows = itemForm.relationRows.map((row) => ({ ...row }));
    dirtyControl.resetBaseline?.();
  });

  /**
   * @param {GalleryEditRow[]} rows
   * @param {string} fallbackAlt
   */
  function getPreviewImage(rows, fallbackAlt) {
    const cover = rows.find((row) => row.role.trim() === 'cover' && row.file.trim() !== '');
    const first = rows.find((row) => row.file.trim() !== '');
    const image = cover ?? first;

    return {
      file: image?.file.trim() || '/images/items/placeholder.svg',
      alt: image?.alt.trim() || fallbackAlt
    };
  }

  function confirmDelete() {
    return confirm(
      t('studio.itemsEdit.deleteConfirm', { title: itemForm.title, id: itemForm.id })
    );
  }
</script>

<svelte:head>
  <title>Studio · {itemForm.title}</title>
</svelte:head>

<PageIntro>
  {t('studio.itemsEdit.intro')}
  <a href={`/items/${itemForm.id}`} target="_blank" rel="noreferrer">{t('studio.itemsEdit.preview')}</a>
</PageIntro>

<Panel title={itemForm.title} id="item-editor" class="atelier-studio-panel">

  <div class="panel-summary">
    <p>{t('studio.itemsEdit.itemId', { id: itemForm.id })}</p>
  </div>

  <form
    method="POST"
    action="?/saveItem"
    enctype="multipart/form-data"
    use:studioFormDirty={{ setDirty: (value) => (isDirty = value), dirtyControl }}
    use:enhance={() => studioFormEnhanceDirty(dirtyControl)}
    class="studio-form"
  >
    <input type="hidden" name="authoring_revision" value={form?.authoring_revision ?? itemForm.authoring_revision} />
    <StudioFormLegend />

    <div class="image-preview">
      <img src={previewImage.file} alt={previewImage.alt} />
    </div>

    <label>
      <StudioFieldLabel
        label={t('studio.itemsEdit.uploadPhoto')}
        optional
        hint={t('studio.itemsEdit.uploadHint', { id: itemForm.id })}
      />
      <input type="file" name="image_upload" accept="image/jpeg,image/png,image/webp" />
    </label>

    <StudioItemGalleryFields bind:rows={galleryRows} {dirtyControl} />

    <div class="gallery-upload">
      <label>
        <StudioFieldLabel
          label={t('studio.itemsEdit.galleryUpload')}
          optional
          hint={t('studio.itemsEdit.galleryUploadHint')}
        />
        <input type="file" name="gallery_upload" accept="image/jpeg,image/png,image/webp" />
      </label>

      <div class="gallery-upload-meta">
        <label>
          <StudioFieldLabel label={t('studio.itemsEdit.galleryAlt')} optional />
          <input name="gallery_upload_alt" value={itemForm.gallery_upload_alt ?? ''} />
        </label>

        <label>
          <StudioFieldLabel label={t('studio.itemsEdit.galleryRole')} optional />
          <input name="gallery_upload_role" value={itemForm.gallery_upload_role ?? ''} />
        </label>
      </div>
    </div>

    <label>
      <StudioFieldLabel label={t('studio.itemsEdit.titleField')} required />
      <MarkedTextField name="title" value={itemForm.title} />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.itemsEdit.subtitle')} optional />
      <MarkedTextField name="subtitle" value={itemForm.subtitle} />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.itemsEdit.status')} optional />
      <input name="status" value={itemForm.status} />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.itemsEdit.priceMode')} optional />
      <input name="price_mode" value={itemForm.price_mode} />
    </label>

    <label>
      <StudioFieldLabel
        label={t('studio.itemsEdit.externalCtaLabel')}
        optional
        hint={t('studio.itemsEdit.externalCtaLabelHint')}
      />
      <input
        name="external_cta_label"
        value={itemForm.external_cta_label}
      />
    </label>

    <label>
      <StudioFieldLabel
        label={t('studio.itemsEdit.externalCtaHref')}
        optional
        hint={t('studio.itemsEdit.externalCtaHrefHint')}
      />
      <input
        type="url"
        name="external_cta_href"
        value={itemForm.external_cta_href}
        placeholder="https://example.com/item"
      />
    </label>

    <label>
      <StudioFieldLabel label={t('studio.itemsEdit.description')} required />
      <MarkedTextField name="description" value={itemForm.description} multiline rows={5} />
    </label>

    <label>
      <StudioFieldLabel
        label={t('studio.itemsEdit.notice')}
        optional
        hint={t('studio.itemsEdit.noticeHint')}
      />
      <MarkedTextField name="notice" value={itemForm.notice} multiline rows={2} />
    </label>

    <StudioItemMetaFields
      bind:rows={metaRows}
      labels={metaSuggestions.labels}
      values={metaSuggestions.values}
      {dirtyControl}
    />

    <StudioItemSignalCloudFields registry={data.signalCloudRegistry} bind:state={signalCloudState} {dirtyControl} />

    <StudioItemRelationFields
      bind:rows={relationRows}
      targets={data.relationAuthoring.targets}
      typeSuggestions={data.relationAuthoring.typeSuggestions}
      currentId={itemForm.id}
      {dirtyControl}
    />

    <FormActions>
      <Button type="submit" disabled={!isDirty || form?.requiresReload}>{t('studio.itemsEdit.save')}</Button>
      <a class="secondary-link" href="/studio/items">{t('studio.itemsEdit.back')}</a>
    </FormActions>

    {#if form?.requiresReload}
      <a href={`/studio/items/${itemForm.id}`} data-sveltekit-reload>{t('server.authoringReload')}</a>
    {/if}
    <StudioFormStatus message={form?.itemMessage} status={form?.itemStatus} />
  </form>

  <form method="POST" action="?/deleteItem" class="danger-zone" use:enhance>
    <input type="hidden" name="authoring_revision" value={form?.authoring_revision ?? itemForm.authoring_revision} />
    <Button variant="danger"
      type="submit"
      class="remove-button"
      disabled={form?.requiresReload}
      onclick={(event) => {
        if (!confirmDelete()) {
          event.preventDefault();
        }
      }}
    >
      {t('studio.itemsEdit.delete')}
    </Button>
  </form>
</Panel>

<style>
  .image-preview {
    overflow: hidden;
    border-radius: 0.85rem;
    border: 1px solid var(--studio-border);
    background: #fff;
  }

  .image-preview img {
    display: block;
    width: 100%;
    max-height: 280px;
    object-fit: cover;
  }

  .gallery-upload,
  .gallery-upload-meta {
    display: grid;
    gap: 0.85rem;
  }


  .secondary-link {
    color: var(--studio-accent);
    font-weight: 600;
    text-decoration: none;
  }

  .secondary-link:hover {
    text-decoration: underline;
  }

  .danger-zone {
    margin-top: 1.25rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--studio-border);
  }

</style>
