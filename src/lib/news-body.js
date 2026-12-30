import { markdownToPlainText } from 'giadaware-ui-components/markdown';
import { markedTextToPlainText } from './marked-text.js';
import { resolveNewsBodyFormat } from './news-body-format.js';

/** @param {{ body: string, excerpt?: string, id?: unknown, reading_format?: unknown, body_format?: unknown }} post */
export function newsBodyFirstLine(post) {
  const body = resolveNewsBodyFormat(post) === 'markdown' ? markdownToPlainText(post.body) : post.body;
  return body.split('\n').find((line) => line.trim() !== '')?.trim() ?? '';
}

/** @param {{ body: string, excerpt?: string, id?: unknown, reading_format?: unknown, body_format?: unknown }} post */
export function newsPlainDescription(post) {
  if (post.excerpt) return markedTextToPlainText(post.excerpt);
  const line = newsBodyFirstLine(post);
  return resolveNewsBodyFormat(post) === 'markdown' ? line : markedTextToPlainText(line);
}
