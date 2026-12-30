import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { translate } from '../i18n/index.js';
import { assertValidMarkedText } from '../marked-text.js';
import { resolveItemSignalClouds } from '../item-signal-clouds.js';
import {
  appendItemGalleryImage,
  buildItemGalleryImageFilename,
  getStudioItemCoverFields,
  syncItemGalleryCover
} from '../studio-item-gallery.js';

/** @typedef {import('./authoring-repository.js').LocalFilesystemAuthoringRepository} LocalRepository */
/** @typedef {ReturnType<import('./authoring-repository-boundary.js').normalizeAuthoringChanges>[number]} LocalChange */
/** @typedef {{ extension: string, content: Buffer }} PreparedImage */
/** @typedef {{ cover: PreparedImage | null, gallery: PreparedImage | null, galleryAlt: string, galleryRole: string }} PreparedItemUploads */

export class LocalDocumentRevisionRequiredError extends Error {
  /** @param {string} locale */
  constructor(locale) {
    super(translate('server.authoringRevisionRequired', locale));
    this.name = 'LocalDocumentRevisionRequiredError';
  }
}

/** @param {unknown} value @param {string} [locale] @returns {asserts value is string} */
export function assertLocalDocumentRevision(value, locale = 'en') {
  if (typeof value !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(value)) {
    throw new LocalDocumentRevisionRequiredError(locale);
  }
}

/** Display only a single string token; never repair a repeated control on retry.
 * @param {FormData} formData @returns {string}
 */
export function submittedLocalDocumentRevision(formData) {
  const values = formData.getAll('authoring_revision');
  return values.length === 1 && typeof values[0] === 'string' ? values[0] : '';
}

/** Reject omitted, repeated, file-valued and malformed revision controls.
 * @param {FormData} formData @param {string} [locale] @returns {string}
 */
export function readLocalDocumentRevision(formData, locale = 'en') {
  const values = formData.getAll('authoring_revision');
  const value = values.length === 1 ? values[0] : null;
  assertLocalDocumentRevision(value, locale);
  return value;
}

/** One read supplies both editable data and its byte revision.
 * @param {LocalRepository} repository @param {string} relativePath
 * @returns {{ document: Record<string, unknown>, revision: string }}
 */
export function readLocalYamlSnapshot(repository, relativePath) {
  const { content, revision } = repository.readText(relativePath);
  const document = /** @type {unknown} */ (parse(content));
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error(`${relativePath} must contain a YAML object.`);
  }
  return { document: /** @type {Record<string, unknown>} */ (document), revision };
}

/** Validate both controls before reading either buffer. Preparation never writes.
 * @param {FormData} formData
 * @param {(file: File, locale: string) => string} validate
 * @param {string} [locale]
 * @returns {Promise<PreparedItemUploads>}
 */
export async function prepareLocalItemUploads(formData, validate, locale = 'en') {
  const cover = formData.get('image_upload');
  const gallery = formData.get('gallery_upload');
  const coverFile = cover instanceof File && cover.size > 0 ? cover : null;
  const galleryFile = gallery instanceof File && gallery.size > 0 ? gallery : null;
  const coverExtension = coverFile ? validate(coverFile, locale) : '';
  const galleryExtension = galleryFile ? validate(galleryFile, locale) : '';
  return {
    cover: coverFile ? { extension: coverExtension, content: Buffer.from(await coverFile.arrayBuffer()) } : null,
    gallery: galleryFile ? { extension: galleryExtension, content: Buffer.from(await galleryFile.arrayBuffer()) } : null,
    galleryAlt: formString(formData, 'gallery_upload_alt').trim(),
    galleryRole: formString(formData, 'gallery_upload_role').trim()
  };
}

/**
 * Narrow persisted marked-text values without coercion.
 * @param {unknown} value
 * @param {string} fieldPath
 * @returns {string | null | undefined}
 */
function localMarkedTextValue(value, fieldPath) {
  if (value === undefined || value === null || typeof value === 'string') {
    return value;
  }
  throw new TypeError(`${fieldPath} must contain text, null or undefined.`);
}

/** Final Local Item phase: no await or callbacks to asynchronous work. Callers
 * must finish all FormData/buffer preparation first. This serializes checks and
 * writes within this application's JS execution, not across processes/writers.
 * @param {LocalRepository} repository
 * @param {string} id Already validated by the bounded Studio IO entry point.
 * @param {Record<string, unknown>} item
 * @param {string | null} expectedRevision Null explicitly means creation.
 * @param {PreparedItemUploads | null} [uploads]
 * @param {string} [locale]
 * @returns {Record<string, unknown>}
 */
export function persistLocalItem(repository, id, item, expectedRevision, uploads = null, locale = 'en') {
  if (expectedRevision !== null) assertLocalDocumentRevision(expectedRevision, locale);
  const itemPath = `content/items/${id}.yaml`;
  repository.assertExpectedRevision(itemPath, expectedRevision);
  const { document } = readLocalYamlSnapshot(repository, 'config/signal-clouds.yaml');
  if (!Array.isArray(document.signal_clouds)) {
    throw new Error(translate('errors.missingSignalClouds', locale));
  }
  const associations = resolveItemSignalClouds(item, document.signal_clouds);
  if (associations.diagnostics.length > 0) {
    throw new Error(associations.diagnostics.map(({ message }) => `${itemPath}: ${message}`).join('\n'));
  }
  let next = { ...item };
  /** @type {LocalChange[]} */
  const changes = [];
  if (uploads?.cover) {
    const file = `/images/items/${id}.${uploads.cover.extension}`;
    const cover = getStudioItemCoverFields(next);
    next = { ...next, image_file: file, ...syncItemGalleryCover(next, file, cover.image_alt) };
    changes.push({ type: 'binary', path: `static${file}`, content: uploads.cover.content });
  }
  if (uploads?.gallery) {
    // Allocate only now, against current filesystem membership and this change set.
    const filename = buildItemGalleryImageFilename(id, uploads.gallery.extension, (candidate) => {
      const relativePath = `static/images/items/${candidate}`;
      return changes.some((change) => change.path === relativePath) || repository.revision(relativePath) !== null;
    });
    const file = `/images/items/${filename}`;
    next = { ...next, ...appendItemGalleryImage(next, file, uploads.galleryAlt, uploads.galleryRole) };
    changes.push({ type: 'binary', path: `static${file}`, content: uploads.gallery.content });
  }
  if (Array.isArray(next.images)) next = { ...next, ...getStudioItemCoverFields(next) };
  assertValidMarkedText([
    { path: `items.${id}.title`, value: localMarkedTextValue(next.title, `items.${id}.title`) },
    { path: `items.${id}.subtitle`, value: localMarkedTextValue(next.subtitle, `items.${id}.subtitle`) },
    { path: `items.${id}.description`, value: localMarkedTextValue(next.description, `items.${id}.description`), mode: 'multiline' },
    { path: `items.${id}.notice`, value: localMarkedTextValue(next.notice, `items.${id}.notice`), mode: 'multiline' }
  ]);
  changes.push({ type: 'text', path: itemPath, content: `${stringify(next).trim()}\n` });
  const revision = repository.revisionForPaths(changes.map((change) => change.path));
  // Directory creation follows every validation; no image bytes exist before applyChanges.
  mkdirSync(path.join(repository.projectRoot, 'content/items'), { recursive: true });
  if (changes.some((change) => change.type === 'binary')) {
    mkdirSync(path.join(repository.projectRoot, 'static/images/items'), { recursive: true });
  }
  repository.applyChanges(changes, { expectedRevision: revision });
  return next;
}

/** @param {FormData} formData @param {string} name @param {string} [fallback] */
export function formString(formData, name, fallback = '') {
  const value = formData.get(name);
  return typeof value === 'string' ? value : fallback;
}

/** Lossless string rows for rejected forms, including incomplete rows.
 * @param {FormData} formData @param {string[]} names @returns {string[][]}
 */
export function submittedRows(formData, names) {
  const columns = names.map((name) => formData.getAll(name));
  return Array.from({ length: Math.max(0, ...columns.map((column) => column.length)) }, (_, index) =>
    columns.map((column) => typeof column[index] === 'string' ? /** @type {string} */ (column[index]) : ''));
}
