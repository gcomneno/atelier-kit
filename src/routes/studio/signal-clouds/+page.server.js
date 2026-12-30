import { fail } from '@sveltejs/kit';
import { guardStudio } from '$lib/server/studio-guard.js';
import {
  applySignalCloudsFromForm,
  assertSignalCloudRevision,
  optionalField,
  readSignalCloudSnapshot,
  runStructuralValidation,
  validationMessage,
  writeSignalCloudRecords
} from '$lib/server/studio-io.js';
import { AuthoringRevisionConflictError } from '$lib/server/authoring-repository.js';
import {
  LocalDocumentRevisionRequiredError,
  submittedLocalDocumentRevision,
  readLocalDocumentRevision
} from '$lib/server/local-item-authoring.js';
import { submittedSignalCloudRows } from '$lib/server/local-signal-cloud-form.js';
import { getOperatorLocale, getOperatorTranslator } from '$lib/i18n/server.js';
import { getStudioSignalCloudRows } from '$lib/studio-signal-clouds.js';
import { getSignalCloudFaqIssues } from '$lib/signal-cloud-faq-validation.js';

/** @param {string} locale */
function loadSignalCloudForm(locale) {
  const { clouds, revision } = readSignalCloudSnapshot(locale);
  return { clouds: getStudioSignalCloudRows(clouds), authoring_revision: revision };
}

/** @type {import('./$types').PageServerLoad} */
export function load() {
  guardStudio();
  return loadSignalCloudForm(getOperatorLocale());
}

/** @param {Request} request @param {boolean} remove */
async function mutateClouds(request, remove) {
  guardStudio();
  const locale = getOperatorLocale();
  const t = getOperatorTranslator();
  /** @type {FormData | null} */
  let submitted = null;
  /** @type {unknown[]} */
  let original = [];
  try {
    submitted = await request.formData();
    const expectedRevision = readLocalDocumentRevision(submitted, locale);
    // The snapshot, final revision/reference checks and write are synchronous.
    assertSignalCloudRevision(expectedRevision, locale);
    const snapshot = readSignalCloudSnapshot(locale);
    original = snapshot.clouds;
    let clouds;
    if (remove) {
      const cloudId = optionalField(submitted.get('cloud_id'));
      if (!cloudId) throw new Error(t('server.removeCloudError'));
      clouds = original.filter((cloud) =>
        !cloud || typeof cloud !== 'object' || !('id' in cloud) || cloud.id !== cloudId);
    } else {
      clouds = applySignalCloudsFromForm(original, submitted);
      const faqIssue = getSignalCloudFaqIssues(clouds)[0];
      if (faqIssue) {
        throw new Error(t(`validate.${faqIssue.key}`, {
          source: 'config/signal-clouds.yaml', cloudId: faqIssue.cloudId
        }));
      }
    }
    writeSignalCloudRecords(clouds, locale, expectedRevision);
    const validation = runStructuralValidation();
    return {
      cloudStatus: validation.ok ? 'success' : 'warning',
      cloudMessage: remove ? t('server.cloudRemoved') : validationMessage(validation, locale),
      ...loadSignalCloudForm(locale)
    };
  } catch (error) {
    const conflict = error instanceof AuthoringRevisionConflictError;
    return fail(conflict ? 409 : 400, {
      cloudStatus: 'error',
      cloudMessage: conflict ? t('server.authoringRevisionConflict')
        : error instanceof Error ? error.message : t(remove ? 'server.removeCloudError' : 'server.saveCloudsError'),
      // Never pair rejected editorial controls with a newly read revision.
      authoring_revision: submitted ? submittedLocalDocumentRevision(submitted) : '',
      requiresReload: conflict || error instanceof LocalDocumentRevisionRequiredError,
      clouds: submitted ? submittedSignalCloudRows(submitted, original) : []
    });
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  saveSignalClouds: ({ request }) => mutateClouds(request, false),
  removeCloud: ({ request }) => mutateClouds(request, true)
};
