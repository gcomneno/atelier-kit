import { isBookReadingFormat } from './book-content.js';

/** @typedef {'atelier-mark' | 'markdown'} NewsBodyFormat */

/** Resolve persisted formats; absence is permanently the legacy contract.
 * @param {{ id?: unknown, reading_format?: unknown, body_format?: unknown }} post
 * @returns {NewsBodyFormat}
 */
export function resolveNewsBodyFormat(post) {
  if (!Object.hasOwn(post, 'body_format')) return 'atelier-mark';
  if (post.body_format !== 'atelier-mark' && post.body_format !== 'markdown') {
    throw new Error('Invalid body_format: use atelier-mark or markdown.');
  }
  if (post.body_format === 'markdown' && isBookReadingFormat(typeof post.reading_format === 'string' ? post.reading_format : undefined, String(post.id ?? ''))) {
    throw new Error('Markdown body_format is not supported for BookReading.');
  }
  return post.body_format;
}

/** @param {string} id @returns {NewsBodyFormat} */
export function newNewsBodyFormat(id) {
  return isBookReadingFormat(undefined, id) ? 'atelier-mark' : 'markdown';
}
