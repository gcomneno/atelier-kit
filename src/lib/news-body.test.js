import test from 'node:test';
import assert from 'node:assert/strict';
import { newNewsBodyFormat, resolveNewsBodyFormat } from './news-body-format.js';

test('News format discriminator is explicit and permanently preserves legacy/BookReading', () => {
  assert.equal(resolveNewsBodyFormat({}), 'atelier-mark');
  assert.equal(resolveNewsBodyFormat({ body_format: 'atelier-mark' }), 'atelier-mark');
  assert.equal(resolveNewsBodyFormat({ body_format: 'markdown' }), 'markdown');
  for (const body_format of [null, '', 'Markdown', 'html', 1, undefined]) {
    assert.throws(() => resolveNewsBodyFormat({ body_format }), /Invalid body_format/);
  }
  assert.equal(newNewsBodyFormat('new-entry'), 'markdown');
  assert.equal(newNewsBodyFormat('book-estratto'), 'atelier-mark');
  assert.throws(() => resolveNewsBodyFormat({ id: 'book-anteprima', body_format: 'markdown' }), /BookReading/);
  assert.throws(() => resolveNewsBodyFormat({ reading_format: 'book', body_format: 'markdown' }), /BookReading/);
});
