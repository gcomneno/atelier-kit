// @ts-nocheck

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { assertValidMarkedText } from '$lib/marked-text.js';
import { newNewsBodyFormat, resolveNewsBodyFormat } from '$lib/news-body-format.js';
import { LocalFilesystemAuthoringRepository } from './authoring-repository.js';
import {
  ITEM_PRESET_OPTIONS,
  buildNewItemRecord,
  normalizeItemPreset,
  titleFromItemId
} from '$lib/item-presets.js';
import { assertLocalDocumentRevision, readLocalYamlSnapshot, persistLocalItem } from './local-item-authoring.js';
export { applySignalCloudsFromForm } from '$lib/studio-signal-clouds.js';
import {
  collectMetaSuggestions,
  flattenMetaForEdit,
  metaRowsToYaml,
  parseMetaRowsFromForm
} from '$lib/item-meta.js';
import { translate } from '$lib/i18n/index.js';
import { getOperatorLocale } from '$lib/i18n/server.js';
import { identifyRemovedSignalClouds, inspectSignalCloudDeletionReferences } from '$lib/signal-cloud-referential-integrity.js';
import { MAX_CATALOG_HOME_LIMIT } from '$lib/layout-presets.js';
import { collectItemRelationTypeSuggestions, withStudioItemRelations } from '$lib/studio-item-relations.js';
import { buildAboutData, loadAboutFormData } from '$lib/about-config.js';
import {
  mergeCollectionsEditorialConfig,
  normalizeCollectionsEditorialConfig
} from '$lib/collections-editorial.js';
export { checkboxEnabled } from './studio-form-values.js';

const ROOT = process.cwd();
const LOCAL_AUTHORING_REPOSITORY = new LocalFilesystemAuthoringRepository(ROOT);
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * @param {string} relativePath
 * @returns {Record<string, unknown>}
 */
export function readProjectYaml(relativePath) {
  const { content } = LOCAL_AUTHORING_REPOSITORY.readText(relativePath);
  const data = parse(content);

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${relativePath} must contain a YAML object.`);
  }

  return data;
}

/**
 * @param {string} relativePath
 * @param {Record<string, unknown>} data
 */
export function writeProjectYaml(relativePath, data) {
  LOCAL_AUTHORING_REPOSITORY.writeText(
    relativePath,
    `${stringify(data).trim()}\n`
  );
}

/**
 * @returns {{ ok: boolean, output: string }}
 */
export function runStructuralValidation() {
  const result = spawnSync(process.execPath, ['scripts/validate-content.js'], {
    cwd: ROOT,
    encoding: 'utf8'
  });

  return {
    ok: result.status === 0,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim()
  };
}

/**
 * @param {FormDataEntryValue | null} value
 * @param {string} label
 * @param {string} [locale]
 */
export function requiredField(value, label, locale = 'en') {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(translate('errors.required', locale, { label }));
  }

  return value.trim();
}

/**
 * @param {FormDataEntryValue | null} value
 * @param {string} [fallback]
 */
export function optionalField(value, fallback = '') {
  if (typeof value !== 'string') {
    return fallback;
  }

  return value.trim();
}

/** @param {{ ok: boolean, output: string }} validation @param {string} [locale] */
export function validationMessage(validation, locale = 'en') {
  if (validation.ok) {
    return translate('server.saveSuccess', locale);
  }

  return translate('server.saveValidationProblem', locale, { output: validation.output });
}

/**
 * @param {string} id
 * @param {string} [label]
 * @param {string} [locale]
 */
export function assertContentId(id, label = 'Id', locale = 'en') {
  if (!ID_PATTERN.test(id)) {
    throw new Error(translate('errors.idFormat', locale, { label }));
  }
}

/**
 * @param {string} id
 * @param {string} folder
 */
function recordPath(folder, id) {
  assertContentId(id);
  return `${folder}/${id}.yaml`;
}

export function listItemSummaries() {
  const dir = path.join(ROOT, 'content/items');

  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => {
      const fallbackId = file.replace(/\.yaml$/, '');
      const item = readProjectYaml(`content/items/${file}`);
      const sortOrder =
        typeof item.sort_order === 'number' && Number.isInteger(item.sort_order) ? item.sort_order : null;

      return {
        id: typeof item.id === 'string' ? item.id : fallbackId,
        title: typeof item.title === 'string' ? item.title : fallbackId,
        status: typeof item.status === 'string' ? item.status : '',
        sort_order: sortOrder
      };
    })
    .sort((left, right) => {
      const leftOrder = left.sort_order ?? Number.POSITIVE_INFINITY;
      const rightOrder = right.sort_order ?? Number.POSITIVE_INFINITY;

      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }

      return left.title.localeCompare(right.title);
    });
}

export function getItemRelationAuthoringData() {
  const targets = listItemSummaries().map(({ id, title }) => ({ id, title }));
  const items = targets.map(({ id }) => readItemRecord(id));
  return { targets, typeSuggestions: collectItemRelationTypeSuggestions(items) };
}

/**
 * @param {string[]} orderedIds
 * @param {string} [locale]
 */
export function writeItemSortOrders(orderedIds, locale = 'en') {
  const normalized = orderedIds.map((id) => String(id).trim()).filter(Boolean);

  if (normalized.length === 0) {
    throw new Error(translate('errors.itemOrderEmpty', locale));
  }

  const unique = new Set(normalized);

  if (unique.size !== normalized.length) {
    throw new Error(translate('errors.itemOrderDuplicate', locale));
  }

  const dir = path.join(ROOT, 'content/items');
  const allIds = existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith('.yaml'))
        .map((file) => file.replace(/\.yaml$/, ''))
    : [];

  if (normalized.length !== allIds.length) {
    throw new Error(translate('errors.itemOrderIncomplete', locale));
  }

  for (const id of normalized) {
    if (!itemRecordExists(id)) {
      throw new Error(translate('errors.itemNotFound', locale, { id }));
    }
  }

  // Sorting patches fresh synchronous snapshots, retaining current associations
  // and changing the byte revisions held by already-open edit/delete forms.
  normalized.forEach((id, index) => {
    const { document: item, revision } = readItemRecordSnapshot(id);
    writeItemRecord(id, {
      ...item,
      sort_order: (index + 1) * 10
    }, revision, null, locale);
  });
}

/** @param {string} id @returns {{ document: Record<string, unknown>, revision: string }} */
export function readItemRecordSnapshot(id) {
  return readLocalYamlSnapshot(LOCAL_AUTHORING_REPOSITORY, recordPath('content/items', id));
}

/** @param {string} id @param {string} expectedRevision @param {string} [locale] */
export function assertItemRecordRevision(id, expectedRevision, locale = 'en') {
  assertLocalDocumentRevision(expectedRevision, locale);
  LOCAL_AUTHORING_REPOSITORY.assertExpectedRevision(recordPath('content/items', id), expectedRevision);
}

export function readItemRecord(id) {
  return readProjectYaml(recordPath('content/items', id));
}

/**
 * @param {string} id
 */
export function itemRecordExists(id) {
  assertContentId(id, 'Item id');
  return existsSync(path.join(ROOT, recordPath('content/items', id)));
}

/**
 * @param {{ id: string, title: string, preset?: string, description?: string, notice?: string, relations?: Array<{ type: string, target: string, label?: string }> }} input
 * @param {string} [locale]
 */
export function createItemRecord(input, locale = 'en') {
  const id = requiredField(String(input.id ?? ''), translate('fields.itemId', locale), locale);
  const title = requiredField(String(input.title ?? ''), translate('fields.itemTitle', locale), locale).trim() || titleFromItemId(id);
  const preset = normalizeItemPreset(String(input.preset ?? 'default'));

  LOCAL_AUTHORING_REPOSITORY.assertExpectedRevision(recordPath('content/items', id), null);

  let item = buildNewItemRecord(id, title, preset, {
    description:
      typeof input.description === 'string' && input.description.trim() !== ''
        ? input.description.trim()
        : undefined,
    notice: typeof input.notice === 'string' ? input.notice.trim() : undefined
  });

  item = withStudioItemRelations(item, Array.isArray(input.relations) ? input.relations : []);

  writeItemRecord(id, item, null, null, locale);

  return item;
}

export function listItemPresetOptions() {
  return ITEM_PRESET_OPTIONS;
}

/**
 * Final synchronous Local write. Null revision explicitly enforces creation absence.
 * @param {string} id
 * @param {Record<string, unknown>} item
 * @param {string | null} expectedRevision
 * @param {import('./local-item-authoring.js').PreparedItemUploads | null} [uploads]
 * @param {string} [locale]
 * @returns {Record<string, unknown>}
 */
export function writeItemRecord(id, item, expectedRevision, uploads = null, locale = 'en') {
  assertContentId(id, translate('fields.itemId', locale), locale);
  return persistLocalItem(LOCAL_AUTHORING_REPOSITORY, id, item, expectedRevision, uploads, locale);
}

/**
 * @param {string} itemId
 * @returns {Array<{ id: string, title: string }>}
 */
export function listCollectionsReferencingItem(itemId) {
  const dir = path.join(ROOT, 'content/collections');

  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .flatMap((file) => {
      const fallbackId = file.replace(/\.yaml$/, '');
      const collection = readProjectYaml(`content/collections/${file}`);
      const items = Array.isArray(collection.items) ? collection.items : [];

      if (!items.includes(itemId)) {
        return [];
      }

      return [
        {
          id: typeof collection.id === 'string' ? collection.id : fallbackId,
          title: typeof collection.title === 'string' ? collection.title : fallbackId
        }
      ];
    })
    .sort((left, right) => left.title.localeCompare(right.title));
}

/**
 * @param {string} id
 * @param {string} locale
 * @param {string} expectedRevision
 */
export function deleteItemRecord(id, locale = 'en', expectedRevision) {
  assertContentId(id, translate('fields.itemId', locale), locale);
  assertLocalDocumentRevision(expectedRevision, locale);
  const relativePath = recordPath('content/items', id);
  LOCAL_AUTHORING_REPOSITORY.assertExpectedRevision(relativePath, expectedRevision);

  if (!itemRecordExists(id)) {
    throw new Error(translate('errors.itemNotFound', locale));
  }

  const collections = listCollectionsReferencingItem(id);

  if (collections.length > 0) {
    throw new Error(
      translate('errors.itemInCollections', locale, {
        collections: collections.map((collection) => collection.title).join(', ')
      })
    );
  }

  /** @type {import('./local-item-authoring.js').LocalChange[]} */
  const changes = [{ type: 'delete', path: relativePath }];
  for (const extension of new Set([...IMAGE_EXTENSIONS].map((value) => value === 'jpeg' ? 'jpg' : value))) {
    const imagePath = `static/images/items/${id}.${extension}`;
    if (LOCAL_AUTHORING_REPOSITORY.revision(imagePath) !== null) {
      changes.push({ type: 'delete', path: imagePath });
    }
  }
  LOCAL_AUTHORING_REPOSITORY.applyChanges(changes, {
    expectedRevision: LOCAL_AUTHORING_REPOSITORY.revisionForPaths(changes.map((change) => change.path))
  });
}

export function listCollectionSummaries() {
  const dir = path.join(ROOT, 'content/collections');

  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => {
      const fallbackId = file.replace(/\.yaml$/, '');
      const collection = readProjectYaml(`content/collections/${file}`);
      const sortOrder =
        typeof collection.sort_order === 'number' && Number.isInteger(collection.sort_order)
          ? collection.sort_order
          : null;

      return {
        id: typeof collection.id === 'string' ? collection.id : fallbackId,
        title: typeof collection.title === 'string' ? collection.title : fallbackId,
        itemCount: Array.isArray(collection.items) ? collection.items.length : 0,
        sort_order: sortOrder
      };
    })
    .sort((left, right) => {
      const leftOrder = left.sort_order ?? Number.POSITIVE_INFINITY;
      const rightOrder = right.sort_order ?? Number.POSITIVE_INFINITY;

      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }

      return left.title.localeCompare(right.title);
    });
}

/**
 * @param {string[]} orderedIds
 * @param {string} [locale]
 */
export function writeCollectionSortOrders(orderedIds, locale = 'en') {
  const normalized = orderedIds.map((id) => String(id).trim()).filter(Boolean);

  if (normalized.length === 0) {
    throw new Error(translate('errors.collectionOrderEmpty', locale));
  }

  const unique = new Set(normalized);

  if (unique.size !== normalized.length) {
    throw new Error(translate('errors.collectionOrderDuplicate', locale));
  }

  const dir = path.join(ROOT, 'content/collections');
  const allIds = existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith('.yaml'))
        .map((file) => file.replace(/\.yaml$/, ''))
    : [];

  if (normalized.length !== allIds.length) {
    throw new Error(translate('errors.collectionOrderIncomplete', locale));
  }

  for (const id of normalized) {
    if (!collectionRecordExists(id)) {
      throw new Error(translate('errors.collectionNotFound', locale));
    }
  }

  normalized.forEach((id, index) => {
    const collection = readCollectionRecord(id);
    writeCollectionRecord(id, {
      ...collection,
      sort_order: (index + 1) * 10
    });
  });
}

export function readCollectionRecord(id) {
  return readProjectYaml(recordPath('content/collections', id));
}

/**
 * @param {string} id
 */
export function collectionRecordExists(id) {
  assertContentId(id, 'Collection id');
  return existsSync(path.join(ROOT, recordPath('content/collections', id)));
}

/**
 * @param {{ id: string, title: string, description: string, items?: string[] }} input
 * @param {string} [locale]
 */
export function createCollectionRecord(input, locale = 'en') {
  const id = requiredField(String(input.id ?? ''), translate('fields.collectionId', locale), locale);
  assertContentId(id, translate('fields.collectionId', locale), locale);

  const titleInput = String(input.title ?? '').trim();
  const title = titleInput || titleFromItemId(id);
  const description = requiredField(
    String(input.description ?? ''),
    translate('fields.collectionDescription', locale),
    locale
  );
  const items = Array.isArray(input.items)
    ? input.items.map((itemId) => String(itemId).trim()).filter(Boolean)
    : [];

  if (collectionRecordExists(id)) {
    throw new Error(translate('errors.collectionExists', locale, { id }));
  }

  if (items.length === 0) {
    throw new Error(translate('errors.collectionNeedsItems', locale));
  }

  mkdirSync(path.join(ROOT, 'content/collections'), { recursive: true });

  const collection = {
    id,
    title,
    description,
    items
  };

  writeCollectionRecord(id, collection);

  return collection;
}

/**
 * @param {string} id
 * @param {Record<string, unknown>} collection
 */
export function writeCollectionRecord(id, collection) {
  assertValidMarkedText([
    { path: `collections.${id}.title`, value: collection.title },
    { path: `collections.${id}.description`, value: collection.description, mode: 'multiline' }
  ]);
  writeProjectYaml(recordPath('content/collections', id), collection);
}

/**
 * @param {string} id
 * @param {string} [locale]
 */
export function deleteCollectionRecord(id, locale = 'en') {
  assertContentId(id, translate('fields.collectionId', locale), locale);

  if (!collectionRecordExists(id)) {
    throw new Error(translate('errors.collectionNotFound', locale));
  }

  const collectionPath = path.join(ROOT, recordPath('content/collections', id));
  unlinkSync(collectionPath);
}

/**
 * @param {FormData} formData
 * @param {string} [locale]
 */
export function parseItemMetaFromForm(formData, locale = 'en') {
  const rows = parseMetaRowsFromForm(formData);

  for (const row of rows) {
    if (row.label.trim() === '') {
      throw new Error(translate('errors.metaLabelRequired', locale));
    }
  }

  return metaRowsToYaml(rows);
}

export function listItemMetaSuggestions() {
  const dir = path.join(ROOT, 'content/items');

  if (!existsSync(dir)) {
    return collectMetaSuggestions([]);
  }

  const items = readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => readProjectYaml(`content/items/${file}`));

  return collectMetaSuggestions(items);
}

/** @returns {{ ok: boolean, output: string }} */
export function runContentDoctorReport() {
  const result = spawnSync(process.execPath, ['scripts/content-doctor.js'], {
    cwd: ROOT,
    encoding: 'utf8'
  });

  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();

  return {
    ok: output.includes('found nothing obvious') || output.includes('nulla di evidente'),
    output
  };
}

/** @returns {{ ok: boolean, output: string }} */
export function runPublishPrepReport() {
  const result = spawnSync(process.execPath, ['scripts/publish.js'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
    timeout: 600_000
  });

  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();

  return {
    ok: result.status === 0,
    output: output || (result.status === 0 ? 'OK' : 'Publish prep failed.')
  };
}

/**
 * @param {string} filename
 * @param {string} [locale]
 */
function imageExtensionFromName(filename, locale = 'en') {
  const match = filename.toLowerCase().match(/\.([a-z0-9]+)$/);

  if (!match || !IMAGE_EXTENSIONS.has(match[1])) {
    throw new Error(translate('errors.imageType', locale));
  }

  return match[1] === 'jpeg' ? 'jpg' : match[1];
}

/**
 * Validate an image upload without writing to the filesystem.
 * @param {File} file
 * @param {string} [locale]
 * @returns {string} normalized filename extension
 */
export function validateImageUpload(file, locale = 'en') {
  if (!(file instanceof File) || file.size === 0) {
    throw new Error(translate('errors.imageRequired', locale));
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(translate('errors.imageSize', locale));
  }

  return imageExtensionFromName(file.name, locale);
}

/**
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveAboutPortraitUpload(file, locale = 'en') {
  if (!(file instanceof File) || file.size === 0) {
    throw new Error(translate('errors.imageRequired', locale));
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(translate('errors.imageSize', locale));
  }

  const extension = imageExtensionFromName(file.name, locale);
  const aboutImagesDir = path.join(ROOT, 'static/images/about');
  mkdirSync(aboutImagesDir, { recursive: true });

  const filename = `portrait.${extension}`;
  const absolutePath = path.join(aboutImagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/about/${filename}`;
}

/**
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveHeroBannerUpload(file, locale = 'en') {
  const extension = validateImageUpload(file, locale);
  const siteImagesDir = path.join(ROOT, 'static/images/site');
  mkdirSync(siteImagesDir, { recursive: true });

  const filename = `hero-banner.${extension}`;
  const absolutePath = path.join(siteImagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/site/${filename}`;
}

/**
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveSiteBackgroundUpload(file, locale = 'en') {
  const extension = validateImageUpload(file, locale);
  const siteImagesDir = path.join(ROOT, 'static/images/site');
  mkdirSync(siteImagesDir, { recursive: true });

  const filename = `background.${extension}`;
  const absolutePath = path.join(siteImagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/site/${filename}`;
}

/**
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveHeaderLogoUpload(file, locale = 'en') {
  const extension = validateImageUpload(file, locale);
  const siteImagesDir = path.join(ROOT, 'static/images/site');
  mkdirSync(siteImagesDir, { recursive: true });

  const filename = `header-logo.${extension}`;
  const absolutePath = path.join(siteImagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/site/${filename}`;
}


/**
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveSiteFaviconUpload(file, locale = 'en') {
  const extension = validateImageUpload(file, locale);
  const siteImagesDir = path.join(ROOT, 'static/images/site');
  mkdirSync(siteImagesDir, { recursive: true });

  const filename = `favicon.${extension}`;
  const absolutePath = path.join(siteImagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/site/${filename}`;
}

export function defaultItemImagePath(id) {
  assertContentId(id, 'Item id');
  return `/images/items/${id}.jpg`;
}

export function listNewsSummaries() {
  const dir = path.join(ROOT, 'content/news');

  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => {
      const fallbackId = file.replace(/\.yaml$/, '');
      const post = readProjectYaml(`content/news/${file}`);
      const sortOrder =
        typeof post.sort_order === 'number' && Number.isInteger(post.sort_order)
          ? post.sort_order
          : null;

      return {
        id: typeof post.id === 'string' ? post.id : fallbackId,
        title: typeof post.title === 'string' ? post.title : fallbackId,
        date: typeof post.date === 'string' ? post.date : '',
        sort_order: sortOrder
      };
    })
    .sort((left, right) => {
      const leftOrder = left.sort_order ?? Number.POSITIVE_INFINITY;
      const rightOrder = right.sort_order ?? Number.POSITIVE_INFINITY;

      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }

      const dateCompare = right.date.localeCompare(left.date);

      if (dateCompare !== 0) {
        return dateCompare;
      }

      return left.title.localeCompare(right.title);
    });
}

/**
 * @param {string[]} orderedIds
 * @param {string} [locale]
 */
export function writeNewsSortOrders(orderedIds, locale = 'en') {
  const normalized = orderedIds.map((id) => String(id).trim()).filter(Boolean);

  if (normalized.length === 0) {
    throw new Error(translate('errors.newsOrderEmpty', locale));
  }

  const unique = new Set(normalized);

  if (unique.size !== normalized.length) {
    throw new Error(translate('errors.newsOrderDuplicate', locale));
  }

  const dir = path.join(ROOT, 'content/news');
  const allIds = existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith('.yaml'))
        .map((file) => file.replace(/\.yaml$/, ''))
    : [];

  if (normalized.length !== allIds.length) {
    throw new Error(translate('errors.newsOrderIncomplete', locale));
  }

  for (const id of normalized) {
    if (!newsRecordExists(id)) {
      throw new Error(translate('errors.newsNotFound', locale, { id }));
    }
  }

  normalized.forEach((id, index) => {
    const post = readNewsRecord(id);
    writeNewsRecord(id, {
      ...post,
      sort_order: (index + 1) * 10
    });
  });
}

function deleteNewsImageFiles(id) {
  const imagesDir = path.join(ROOT, 'static/images/news');

  for (const extension of IMAGE_EXTENSIONS) {
    const normalized = extension === 'jpeg' ? 'jpg' : extension;
    const absolutePath = path.join(imagesDir, `${id}.${normalized}`);

    if (existsSync(absolutePath)) {
      unlinkSync(absolutePath);
    }
  }
}

/**
 * @param {string} id
 * @param {string} [locale]
 */
export function deleteNewsRecord(id, locale = 'en') {
  assertContentId(id, translate('fields.newsId', locale), locale);

  if (!newsRecordExists(id)) {
    throw new Error(translate('errors.newsNotFound', locale, { id }));
  }

  const postPath = path.join(ROOT, recordPath('content/news', id));
  unlinkSync(postPath);
  deleteNewsImageFiles(id);
}

export function readNewsRecord(id) {
  return readProjectYaml(recordPath('content/news', id));
}

/**
 * @param {string} id
 */
export function newsRecordExists(id) {
  assertContentId(id, 'News id');
  return existsSync(path.join(ROOT, recordPath('content/news', id)));
}

/**
 * @param {{ id: string, title?: string, date: string, body: string, excerpt?: string }} input
 * @param {string} [locale]
 */
export function createNewsRecord(input, locale = 'en') {
  const id = requiredField(String(input.id ?? ''), translate('fields.newsId', locale), locale);
  assertContentId(id, translate('fields.newsId', locale), locale);

  const titleInput = String(input.title ?? '').trim();
  const title = titleInput || titleFromItemId(id);
  const date = requiredField(String(input.date ?? ''), translate('fields.newsDate', locale), locale);
  const bodyFormat = newNewsBodyFormat(id);
  const rawBody = String(input.body ?? '');
  const checkedBody = requiredField(rawBody, translate('fields.newsBody', locale), locale);
  const body = bodyFormat === 'markdown' ? rawBody : checkedBody;
  const excerpt =
    typeof input.excerpt === 'string' && input.excerpt.trim() !== '' ? input.excerpt.trim() : '';

  if (newsRecordExists(id)) {
    throw new Error(translate('errors.newsExists', locale, { id }));
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(translate('errors.newsDateInvalid', locale));
  }

  mkdirSync(path.join(ROOT, 'content/news'), { recursive: true });

  /** @type {Record<string, unknown>} */
  const post = {
    id,
    title,
    date,
    body,
    ...(bodyFormat === 'markdown' ? { body_format: bodyFormat } : {})
  };

  if (excerpt !== '') {
    post.excerpt = excerpt;
  }

  writeNewsRecord(id, post);

  return post;
}

/**
 * @param {string} id
 * @param {Record<string, unknown>} post
 */
export function writeNewsRecord(id, post) {
  const bodyFormat = resolveNewsBodyFormat(post);
  assertValidMarkedText([
    { path: `news.${id}.title`, value: post.title },
    { path: `news.${id}.excerpt`, value: post.excerpt, mode: 'multiline' },
    ...(bodyFormat === 'atelier-mark' ? [{ path: `news.${id}.body`, value: post.body, mode: 'multiline' }] : [])
  ]);
  if (bodyFormat === 'markdown') {
    // Do not trim the serialized YAML: a final literal scalar may use |+.
    LOCAL_AUTHORING_REPOSITORY.writeText(recordPath('content/news', id), stringify(post));
  } else {
    writeProjectYaml(recordPath('content/news', id), post);
  }
}

/**
 * @param {string} id
 * @param {File} file
 * @param {string} [locale]
 */
export async function saveNewsImageUpload(id, file, locale = 'en') {
  assertContentId(id, translate('fields.newsId', locale), locale);

  if (!(file instanceof File) || file.size === 0) {
    throw new Error(translate('errors.imageRequired', locale));
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(translate('errors.imageSize', locale));
  }

  const extension = imageExtensionFromName(file.name, locale);
  const imagesDir = path.join(ROOT, 'static/images/news');
  mkdirSync(imagesDir, { recursive: true });

  const filename = `${id}.${extension}`;
  const absolutePath = path.join(imagesDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  writeFileSync(absolutePath, buffer);

  return `/images/news/${filename}`;
}

/**
 * @param {string} [locale]
 */
export function loadCollectionsEditorialForm(locale = 'en') {
  const relativePath = 'config/collections.yaml';
  const absolutePath = path.join(ROOT, relativePath);

  if (!existsSync(absolutePath)) {
    return normalizeCollectionsEditorialConfig(null);
  }

  const data = readProjectYaml(relativePath);
  const collections = data.collections;

  if (
    !collections ||
    typeof collections !== 'object' ||
    Array.isArray(collections)
  ) {
    throw new Error(
      translate('errors.missingCollectionsEditorial', locale)
    );
  }

  return normalizeCollectionsEditorialConfig(collections);
}

/**
 * @param {Record<string, unknown>} form
 * @param {string} [locale]
 */
export function writeCollectionsEditorialForm(form, locale = 'en') {
  const relativePath = 'config/collections.yaml';
  const absolutePath = path.join(ROOT, relativePath);

  const existing = existsSync(absolutePath)
    ? readProjectYaml(relativePath)
    : {};

  const current = existing.collections;

  if (
    current !== undefined &&
    (
      !current ||
      typeof current !== 'object' ||
      Array.isArray(current)
    )
  ) {
    throw new Error(
      translate('errors.missingCollectionsEditorial', locale)
    );
  }

  const collections = mergeCollectionsEditorialConfig(
    current,
    form
  );

  writeProjectYaml(relativePath, {
    ...existing,
    collections
  });
}

/**
 * @returns {ReturnType<typeof loadCatalogForm>}
 */
export function getCatalogConfig(locale = 'en') {
  return loadCatalogForm(locale);
}

export function loadCatalogForm(locale = 'en') {
  const data = readProjectYaml('config/catalog.yaml');
  const catalog = data.catalog;

  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    throw new Error(translate('errors.missingCatalog', locale));
  }

  return {
    item_name_singular: typeof catalog.item_name_singular === 'string' ? catalog.item_name_singular : 'creation',
    item_name_plural: typeof catalog.item_name_plural === 'string' ? catalog.item_name_plural : 'creations',
    eyebrow: typeof catalog.eyebrow === 'string' ? catalog.eyebrow : '',
    title: typeof catalog.title === 'string' ? catalog.title : '',
    intro: typeof catalog.intro === 'string' ? catalog.intro : '',
    sort:
      catalog.sort === 'title_asc' || catalog.sort === 'title_desc' ? catalog.sort : 'manual',
    home_limit:
      typeof catalog.home_limit === 'number' &&
      Number.isInteger(catalog.home_limit) &&
      catalog.home_limit > 0
        ? Math.min(catalog.home_limit, MAX_CATALOG_HOME_LIMIT)
        : 0
  };
}

/**
 * @param {Record<string, unknown>} catalogForm
 * @param {string} [locale]
 */
export function writeCatalogForm(catalogForm, locale = 'en') {
  const singular = String(catalogForm.item_name_singular ?? '').trim();
  const plural = String(catalogForm.item_name_plural ?? '').trim();
  const eyebrow = optionalField(String(catalogForm.eyebrow ?? ''));
  const title = optionalField(String(catalogForm.title ?? ''));
  const intro = optionalField(String(catalogForm.intro ?? ''));
  const sortRaw = String(catalogForm.sort ?? 'manual').trim();
  const sort = sortRaw === 'title_asc' || sortRaw === 'title_desc' ? sortRaw : 'manual';
  const homeLimitInput = String(catalogForm.home_limit ?? '0').trim();
  const homeLimitRaw = Number.parseInt(homeLimitInput, 10);
  const homeLimit = Number.isInteger(homeLimitRaw) && homeLimitRaw > 0 ? homeLimitRaw : 0;

  assertValidMarkedText([
    { path: 'catalog.eyebrow', value: eyebrow },
    { path: 'catalog.title', value: title },
    { path: 'catalog.intro', value: intro, mode: 'multiline' }
  ]);

  if (singular === '') {
    throw new Error(translate('errors.required', locale, { label: translate('fields.itemNameSingular', locale) }));
  }

  if (plural === '') {
    throw new Error(translate('errors.required', locale, { label: translate('fields.itemNamePlural', locale) }));
  }

  if (homeLimitInput !== '' && (!Number.isInteger(homeLimitRaw) || homeLimitRaw < 0)) {
    throw new Error(
      translate('errors.catalogHomeLimitInvalid', locale, { max: MAX_CATALOG_HOME_LIMIT })
    );
  }

  if (homeLimit > MAX_CATALOG_HOME_LIMIT) {
    throw new Error(
      translate('errors.catalogHomeLimitMax', locale, { max: MAX_CATALOG_HOME_LIMIT })
    );
  }

  /** @type {Record<string, unknown>} */
  const catalog = {
    item_name_singular: singular,
    item_name_plural: plural,
    sort
  };

  if (eyebrow !== '') {
    catalog.eyebrow = eyebrow;
  }

  if (title !== '') {
    catalog.title = title;
  }

  if (intro !== '') {
    catalog.intro = intro;
  }

  if (homeLimit > 0) {
    catalog.home_limit = homeLimit;
  }

  writeProjectYaml('config/catalog.yaml', { catalog });
}

export function loadAboutForm(locale = 'en') {
  const aboutPath = path.join(ROOT, 'config/about.yaml');

  if (!existsSync(aboutPath)) {
    return {
      title: '',
      intro: '',
      section_heading: '',
      section_body: '',
      show_portrait: false,
      portrait_image_file: '',
      portrait_image_alt: '',
      portrait_caption: ''
    };
  }

  const data = readProjectYaml('config/about.yaml');
  const about = data.about;

  if (!about || typeof about !== 'object' || Array.isArray(about)) {
    throw new Error(translate('errors.missingAbout', locale));
  }

  return loadAboutFormData(data);
}

/**
 * @param {Record<string, unknown>} aboutForm
 * @param {string} [locale]
 */
export function writeAboutForm(aboutForm, locale = 'en') {
  const existing = readProjectYaml('config/about.yaml');
  const title = optionalField(String(aboutForm.title ?? ''));
  const intro = optionalField(String(aboutForm.intro ?? ''));
  const sectionHeading = optionalField(String(aboutForm.section_heading ?? ''));
  const sectionBody = optionalField(String(aboutForm.section_body ?? ''));

  assertValidMarkedText([
    { path: 'about.title', value: title },
    { path: 'about.intro', value: intro, mode: 'multiline' },
    { path: 'about.sections.0.heading', value: sectionHeading },
    { path: 'about.sections.0.body', value: sectionBody, mode: 'multiline' }
  ]);

  if (title === '') {
    throw new Error(translate('errors.aboutTitleRequired', locale));
  }
  writeProjectYaml('config/about.yaml', buildAboutData(existing, aboutForm));
}

/** @param {string} [locale] @returns {{ clouds: unknown[], revision: string }} */
export function readSignalCloudSnapshot(locale = 'en') {
  const { document, revision } = readLocalYamlSnapshot(LOCAL_AUTHORING_REPOSITORY, 'config/signal-clouds.yaml');
  if (!Array.isArray(document.signal_clouds)) throw new Error(translate('errors.missingSignalClouds', locale));
  return { clouds: document.signal_clouds, revision };
}

/** @param {string} expectedRevision @param {string} [locale] */
export function assertSignalCloudRevision(expectedRevision, locale = 'en') {
  assertLocalDocumentRevision(expectedRevision, locale);
  LOCAL_AUTHORING_REPOSITORY.assertExpectedRevision('config/signal-clouds.yaml', expectedRevision);
}

export function readSignalCloudRecords(locale = 'en') {
  const data = readProjectYaml('config/signal-clouds.yaml');
  const clouds = data.signal_clouds;

  if (!Array.isArray(clouds)) {
    throw new Error(translate('errors.missingSignalClouds', locale));
  }

  return clouds;
}

/**
 * @param {unknown[]} clouds
 * @param {string | undefined} locale Defaults to the configured operator locale on errors.
 * @param {string} expectedRevision
 */
export function writeSignalCloudRecords(clouds, locale, expectedRevision) {
  assertSignalCloudRevision(expectedRevision, locale ?? getOperatorLocale());
  const reject = (key, params = {}) => {
    throw new Error(translate(key, locale ?? getOperatorLocale(), params));
  };
  let current;
  try {
    current = readSignalCloudRecords(locale);
  } catch {
    reject('server.cloudDeletionRegistryUnreadable');
  }
  const deletion = identifyRemovedSignalClouds(current, clouds);
  if (deletion.diagnostics.length > 0) {
    reject('server.cloudDeletionRegistryInvalid', {
      ids: [...new Set([...deletion.removedIds, ...deletion.diagnostics.flatMap(
        (diagnostic) => diagnostic.cloudId ? [diagnostic.cloudId] : []
      )])].join(', ') || 'config/signal-clouds.yaml'
    });
  }
  if (deletion.removedIds.length > 0) {
    let filenames;
    try {
      // Canonical discovery: direct children, .yaml only, deterministic order.
      // Missing/inaccessible directories cannot establish deletion safety.
      filenames = readdirSync(path.join(ROOT, 'content/items'))
        .filter((filename) => filename.endsWith('.yaml')).sort();
    } catch {
      reject('server.cloudDeletionSourceUnreadable', { source: 'content/items' });
    }
    const sources = [];
    for (const filename of filenames) {
      const source = `content/items/${filename}`;
      try {
        sources.push({ source, item: readProjectYaml(source) });
      } catch {
        reject('server.cloudDeletionSourceUnreadable', { source });
      }
    }
    const inspection = inspectSignalCloudDeletionReferences(deletion.removedIds, current, sources);
    const problems = [
      ...inspection.references.map(({ cloudId, source }) =>
        translate('server.cloudDeletionReferenced', locale ?? getOperatorLocale(), { cloudId, source })),
      ...inspection.diagnostics.map(({ source, issues }) =>
        translate('server.cloudDeletionAssociationInvalid', locale ?? getOperatorLocale(), {
          source,
          indexes: issues.map((issue) => issue.index === undefined ? 'signal_clouds' : `signal_clouds[${issue.index}]`).join(', ')
        }))
    ];
    if (problems.length > 0) {
      reject('server.cloudDeletionBlocked', { ids: deletion.removedIds.join(', '), details: problems.join('\n') });
    }
  }
  assertValidMarkedText(clouds.flatMap((cloud, index) => [
    { path: `signal_clouds.${index}.question`, value: cloud?.question },
    { path: `signal_clouds.${index}.hint`, value: cloud?.hint },
    ...(Array.isArray(cloud?.options) ? cloud.options.map((option, optionIndex) => ({
      path: `signal_clouds.${index}.options.${optionIndex}.label`, value: option?.label
    })) : []),
    { path: `signal_clouds.${index}.faq.answer`, value: cloud?.faq?.answer, mode: 'multiline' },
    { path: `signal_clouds.${index}.faq.group`, value: cloud?.faq?.group }
  ]));
  const changes = [{ type: 'text', path: 'config/signal-clouds.yaml', content: `${stringify({ signal_clouds: clouds }).trim()}\n` }];
  LOCAL_AUTHORING_REPOSITORY.applyChanges(changes, {
    expectedRevision: LOCAL_AUTHORING_REPOSITORY.revisionForPaths(['config/signal-clouds.yaml'])
  });
}
