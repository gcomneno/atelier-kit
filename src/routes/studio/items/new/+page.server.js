import { fail, isRedirect, redirect } from '@sveltejs/kit';
import { guardStudio } from '$lib/server/studio-guard.js';
import {
  assertContentId,
  readSignalCloudRecords,
  requiredField,
  getItemRelationAuthoringData,
  listItemSummaries,
  runStructuralValidation,
  validateImageUpload,
  validationMessage,
  writeItemRecord
} from '$lib/server/studio-io.js';
import { AuthoringRevisionConflictError } from '$lib/server/authoring-repository.js';
import { formString, submittedRows, prepareLocalItemUploads } from '$lib/server/local-item-authoring.js';
import { parseAndValidateStudioItemRelations, withStudioItemRelations } from '$lib/studio-item-relations.js';
import { localizedItemPresets } from '$lib/i18n/index.js';
import { getOperatorLocale, getOperatorTranslator } from '$lib/i18n/server.js';
import { buildNewItemRecord, titleFromItemId } from '$lib/item-presets.js';
import { assertValidMarkedText } from '$lib/marked-text.js';
import { parseAndValidateStudioItemSignalClouds, withStudioItemSignalClouds } from '$lib/studio-item-signal-clouds.js';

/** @type {import('./$types').PageServerLoad} */
export function load() {
  guardStudio();
  const locale = getOperatorLocale();
  /** @type {Array<{ id: string, question: string, enabled?: boolean }>} */
  const signalCloudRegistry = readSignalCloudRecords(locale);
  /** @type {import('$lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState} */
  const signalCloudState = { submitted: true, modeValues: ['inherit'], ids: [] };

  return {
    signalCloudRegistry,
    signalCloudState,
    presets: localizedItemPresets(locale),
    defaultPreset: 'default',
    relationAuthoring: getItemRelationAuthoringData()
  };
}

/** @type {import('./$types').Actions} */
export const actions = {
  createItem: async ({ request }) => {
    guardStudio();

    const locale = getOperatorLocale();
    const t = getOperatorTranslator();
    const formData = await request.formData();
    const submittedId = formString(formData, 'id');
    const id = submittedId.trim();
    const titleInput = formString(formData, 'title');
    const title = titleInput.trim() || titleFromItemId(id);
    const preset = formString(formData, 'preset', 'default');
    const description = formString(formData, 'description');
    const relationRows = submittedRows(formData, ['relation_types', 'relation_targets', 'relation_labels'])
      .map(([type, target, label]) => ({ type, target, label }));
    // Capture transport state even if loading the registry subsequently fails.
    const signalCloudState = parseAndValidateStudioItemSignalClouds(formData, []).state;
    const form = { id: submittedId, title: titleInput, preset, description, relationRows, signalCloudState };

    try {
      const clouds = parseAndValidateStudioItemSignalClouds(formData, readSignalCloudRecords(locale));
      if (!clouds.ok) {
        throw new Error(clouds.diagnostics.map((diagnostic) => diagnostic.message).join(' '));
      }
      const relations = parseAndValidateStudioItemRelations(formData, id, listItemSummaries(), locale);
      assertContentId(id, t('fields.itemId'), locale);
      requiredField(title, t('fields.itemTitle'), locale);

      const draft = buildNewItemRecord(id, title, preset, {
        description: description.trim() || undefined
      });
      assertValidMarkedText([
        { path: `items.${id}.title`, value: draft.title },
        { path: `items.${id}.subtitle`, value: draft.subtitle },
        { path: `items.${id}.description`, value: draft.description, mode: 'multiline' },
        { path: `items.${id}.notice`, value: draft.notice, mode: 'multiline' }
      ]);

      const item = withStudioItemSignalClouds(withStudioItemRelations(draft, relations), clouds);
      const uploads = await prepareLocalItemUploads(formData, validateImageUpload, locale);
      writeItemRecord(id, item, null, uploads, locale);
      const validation = runStructuralValidation();

      if (!validation.ok) {
        return fail(400, {
          createStatus: 'warning',
          createMessage: validationMessage(validation, locale),
          form
        });
      }

      redirect(303, `/studio/items/${id}`);
    } catch (error) {
      if (isRedirect(error)) {
        throw error;
      }

      const conflict = error instanceof AuthoringRevisionConflictError;
      return fail(conflict ? 409 : 400, {
        createStatus: 'error',
        createMessage: conflict ? t('server.authoringCreationConflict')
          : error instanceof Error ? error.message : t('server.createItemError'),
        form
      });
    }
  }
};
