import { error, fail, isRedirect, redirect } from '@sveltejs/kit';
import { guardStudio } from '$lib/server/studio-guard.js';
import {
  assertContentId,
  assertItemRecordRevision,
  deleteItemRecord,
  itemRecordExists,
  getItemRelationAuthoringData,
  listItemSummaries,
  listItemMetaSuggestions,
  optionalField,
  parseItemMetaFromForm,
  readItemRecord,
  readItemRecordSnapshot,
  readSignalCloudRecords,
  requiredField,
  runStructuralValidation,
  validateImageUpload,
  validationMessage,
  writeItemRecord
} from '$lib/server/studio-io.js';
import { AuthoringRevisionConflictError } from '$lib/server/authoring-repository.js';
import {
  LocalDocumentRevisionRequiredError,
  formString,
  submittedRows,
  submittedLocalDocumentRevision,
  readLocalDocumentRevision,
  prepareLocalItemUploads
} from '$lib/server/local-item-authoring.js';
import { flattenMetaForEdit } from '$lib/item-meta.js';
import {
  getStudioItemCoverFields,
  getStudioItemGalleryRows,
  parseStudioItemGalleryFromForm
} from '$lib/studio-item-gallery.js';
import { getOperatorLocale, getOperatorTranslator } from '$lib/i18n/server.js';
import { assertValidMarkedText } from '$lib/marked-text.js';
import { getItemExternalCtaIssues } from '$lib/item-external-cta.js';
import { getStudioItemRelationRows, parseAndValidateStudioItemRelations, withStudioItemRelations } from '$lib/studio-item-relations.js';
import { parseAndValidateStudioItemSignalClouds, withStudioItemSignalClouds } from '$lib/studio-item-signal-clouds.js';

/**
 * @param {Record<string, unknown>} record
 * @param {string} key
 * @param {string} [fallback]
 */
function readString(record, key, fallback = '') {
  const value = record[key];
  return typeof value === 'string' ? value : fallback;
}

/**
 * @param {Record<string, unknown>} item
 * @returns {import('$lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState}
 */
function signalCloudStateFromItem(item) {
  if (!Object.hasOwn(item, 'signal_clouds')) {
    return { submitted: true, modeValues: ['inherit'], ids: [] };
  }
  const value = item.signal_clouds;
  if (!Array.isArray(value)) {
    // An invalid persisted container requires an explicit mode choice to repair.
    return { submitted: true, modeValues: [], ids: [typeof value === 'string' ? value : JSON.stringify(value) ?? null] };
  }
  return {
    submitted: true,
    modeValues: [value.length === 0 ? 'none' : 'custom'],
    ids: value.map((/** @type {unknown} */ id) => typeof id === 'string' ? id : null)
  };
}

/** @param {string} id */
function loadItemForm(id) {
  const { document, revision } = readItemRecordSnapshot(id);
  return { ...itemFormFromRecord(id, document), authoring_revision: revision };
}

/** @param {string} id @param {Record<string, unknown>} item */
function itemFormFromRecord(id, item) {
  const meta = Array.isArray(item.meta) ? item.meta : [];
  const coverFields = getStudioItemCoverFields(item);
  const externalCta =
    item.external_cta &&
    typeof item.external_cta === 'object' &&
    !Array.isArray(item.external_cta)
      ? /** @type {Record<string, unknown>} */ (item.external_cta)
      : {};

  return {
    signalCloudState: signalCloudStateFromItem(item),
    id: readString(item, 'id', id),
    title: readString(item, 'title'),
    subtitle: readString(item, 'subtitle'),
    status: readString(item, 'status'),
    price_mode: readString(item, 'price_mode', 'hidden'),
    external_cta_label: readString(externalCta, 'label'),
    external_cta_href: readString(externalCta, 'href'),
    gallery_upload_alt: '',
    gallery_upload_role: '',
    image_file: coverFields.image_file,
    image_alt: coverFields.image_alt,
    galleryRows: getStudioItemGalleryRows(item),
    description: readString(item, 'description'),
    notice: readString(item, 'notice'),
    metaRows: flattenMetaForEdit(meta),
    relationRows: getStudioItemRelationRows(item.relations)
  };
}

/** Capture editable strings before validation, without issuing a new revision.
 * @param {string} id @param {FormData} data @param {Record<string, unknown>} original
 */
function submittedItemForm(id, data, original) {
  const fallback = itemFormFromRecord(id, original);
  return {
    ...fallback,
    authoring_revision: submittedLocalDocumentRevision(data),
    title: formString(data, 'title', fallback.title),
    subtitle: formString(data, 'subtitle', fallback.subtitle),
    status: formString(data, 'status', fallback.status),
    price_mode: formString(data, 'price_mode', fallback.price_mode),
    description: formString(data, 'description', fallback.description),
    notice: formString(data, 'notice', fallback.notice),
    external_cta_href: formString(data, 'external_cta_href', fallback.external_cta_href),
    external_cta_label: formString(data, 'external_cta_label', fallback.external_cta_label),
    gallery_upload_alt: formString(data, 'gallery_upload_alt'),
    gallery_upload_role: formString(data, 'gallery_upload_role'),
    galleryRows: submittedRows(data, ['gallery_files', 'gallery_alts', 'gallery_roles'])
      .map(([file, alt, role]) => ({ file, alt, role })),
    metaRows: submittedRows(data, ['meta_labels', 'meta_values']).map(([label, value]) => ({ label, value })),
    relationRows: submittedRows(data, ['relation_types', 'relation_targets', 'relation_labels'])
      .map(([type, target, label]) => ({ type, target, label })),
    signalCloudState: parseAndValidateStudioItemSignalClouds(data, []).state
  };
}

/** @type {import('./$types').PageServerLoad} */
export function load({ params }) {
  guardStudio();
  const locale = getOperatorLocale();
  const t = getOperatorTranslator();

  try {
    assertContentId(params.id, t('fields.itemId'), locale);
  } catch (loadError) {
    if (isRedirect(loadError)) {
      throw loadError;
    }

    error(404, t('server.itemNotFound'));
  }

  if (!itemRecordExists(params.id)) {
    redirect(303, `/studio/items?missing=${encodeURIComponent(params.id)}`);
  }

  try {
    /** @type {Array<{ id: string, question: string, enabled?: boolean }>} */
    const signalCloudRegistry = readSignalCloudRecords(locale);
    return {
      signalCloudRegistry,
      itemForm: loadItemForm(params.id),
      metaSuggestions: listItemMetaSuggestions(),
      relationAuthoring: getItemRelationAuthoringData()
    };
  } catch (loadError) {
    if (isRedirect(loadError)) {
      throw loadError;
    }

    error(404, t('server.itemNotFound'));
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  saveItem: async ({ params, request }) => {
    guardStudio();

    const locale = getOperatorLocale();
    const t = getOperatorTranslator();
    /** @type {ReturnType<typeof submittedItemForm> | null} */
    let submitted = null;

    try {
      assertContentId(params.id, t('fields.itemId'), locale);
      const formData = await request.formData();
      // Even if the Item was deleted, retain all submitted controls for reconciliation.
      submitted = submittedItemForm(params.id, formData, {});
      const expectedRevision = readLocalDocumentRevision(formData, locale);
      // Check bytes before parsing the current document: a stale form remains a
      // conflict even when a later version cannot be parsed for editing.
      assertItemRecordRevision(params.id, expectedRevision, locale);
      const original = readItemRecordSnapshot(params.id).document;
      submitted = submittedItemForm(params.id, formData, original);
      const clouds = parseAndValidateStudioItemSignalClouds(formData, readSignalCloudRecords(locale));
      if (!clouds.ok) {
        throw new Error(clouds.diagnostics.map((diagnostic) => diagnostic.message).join(' '));
      }

      const externalCtaHrefSubmitted = formData.has('external_cta_href');
      const externalCtaLabelSubmitted = formData.has('external_cta_label');
      const externalCtaFieldsSubmitted =
        externalCtaHrefSubmitted || externalCtaLabelSubmitted;

      const externalCtaHref = optionalField(formData.get('external_cta_href'));
      const externalCtaLabel = optionalField(formData.get('external_cta_label'));

      const externalCtaRemoval =
        externalCtaHrefSubmitted &&
        externalCtaLabelSubmitted &&
        externalCtaHref === '' &&
        externalCtaLabel === '';

      const externalCta =
        externalCtaFieldsSubmitted && !externalCtaRemoval
          ? {
              href: externalCtaHref,
              label: externalCtaLabel
            }
          : undefined;

      if (externalCtaFieldsSubmitted && !externalCtaRemoval) {
        for (const issue of getItemExternalCtaIssues(externalCta)) {
          const source = `items.${params.id}.external_cta`;

          if (issue === 'href') {
            throw new Error(
              t('validate.itemExternalCtaHrefInvalid', { source })
            );
          }

          if (issue === 'label') {
            throw new Error(
              t('validate.itemExternalCtaLabelRequired', { source })
            );
          }

          throw new Error(
            t('validate.itemExternalCtaMustBeObject', { source })
          );
        }
      }

      const relations = parseAndValidateStudioItemRelations(formData, params.id, listItemSummaries(), locale);
      assertValidMarkedText([
        { path: `items.${params.id}.title`, value: String(formData.get('title') ?? '') },
        { path: `items.${params.id}.subtitle`, value: String(formData.get('subtitle') ?? '') },
        { path: `items.${params.id}.description`, value: String(formData.get('description') ?? ''), mode: 'multiline' },
        { path: `items.${params.id}.notice`, value: String(formData.get('notice') ?? ''), mode: 'multiline' }
      ]);
      const title = requiredField(formData.get('title'), t('fields.itemTitle'), locale);
      const description = requiredField(formData.get('description'), t('fields.description'), locale);
      const meta = parseItemMetaFromForm(formData, locale);
      const galleryImages = parseStudioItemGalleryFromForm(formData, locale);
      const coverFields = getStudioItemCoverFields({ images: galleryImages });
      // No persistent writes occur while either file is validated/read.
      const uploads = await prepareLocalItemUploads(formData, validateImageUpload, locale);

      const item = withStudioItemSignalClouds(withStudioItemRelations({
        ...original,
        id: readString(original, 'id', params.id),
        title,
        subtitle: optionalField(formData.get('subtitle')),
        status: optionalField(formData.get('status')),
        price_mode: optionalField(formData.get('price_mode'), 'hidden'),
        image_file: coverFields.image_file,
        image_alt: coverFields.image_alt,
        images: galleryImages,
        description,
        notice: optionalField(formData.get('notice')),
        meta
      }, relations), clouds);

      if (externalCtaFieldsSubmitted) {
        if (externalCta) {
          item.external_cta = externalCta;
        } else {
          delete item.external_cta;
        }
      }

      writeItemRecord(params.id, item, expectedRevision, uploads, locale);

      const validation = runStructuralValidation();

      return {
        itemStatus: validation.ok ? 'success' : 'warning',
        itemMessage: validationMessage(validation, locale),
        itemForm: loadItemForm(params.id),
        metaSuggestions: listItemMetaSuggestions(),
        relationAuthoring: getItemRelationAuthoringData()
      };
    } catch (saveError) {
      const conflict = saveError instanceof AuthoringRevisionConflictError;
      const message = conflict ? t('server.authoringRevisionConflict')
        : saveError instanceof Error ? saveError.message : t('server.saveItemError');
      return fail(conflict ? 409 : 400, {
        itemStatus: 'error',
        itemMessage: message,
        requiresReload: conflict || saveError instanceof LocalDocumentRevisionRequiredError,
        ...(submitted ? { itemForm: submitted, signalCloudState: submitted.signalCloudState } : {})
      });
    }
  },

  deleteItem: async ({ params, request }) => {
    guardStudio();

    const locale = getOperatorLocale();
    const t = getOperatorTranslator();

    let submittedRevision = '';
    try {
      assertContentId(params.id, t('fields.itemId'), locale);
      const formData = await request.formData();
      submittedRevision = submittedLocalDocumentRevision(formData);
      const expectedRevision = readLocalDocumentRevision(formData, locale);
      assertItemRecordRevision(params.id, expectedRevision, locale);
      const item = readItemRecord(params.id);
      const title = typeof item.title === 'string' ? item.title : params.id;

      deleteItemRecord(params.id, locale, expectedRevision);
      runStructuralValidation();

      redirect(303, `/studio/items?deleted=${encodeURIComponent(title)}`);
    } catch (deleteError) {
      if (isRedirect(deleteError)) {
        throw deleteError;
      }

      const conflict = deleteError instanceof AuthoringRevisionConflictError;
      return fail(conflict ? 409 : 400, {
        itemStatus: 'error',
        itemMessage: conflict ? t('server.authoringRevisionConflict')
          : deleteError instanceof Error ? deleteError.message : t('server.deleteItemError'),
        authoring_revision: submittedRevision,
        requiresReload: conflict || deleteError instanceof LocalDocumentRevisionRequiredError
      });
    }
  }
};
