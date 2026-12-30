import test from 'node:test';
import assert from 'node:assert/strict';
import { newsBodyFirstLine, newsPlainDescription } from '../src/lib/news-body.js';

test('Markdown plain fallback uses shared profile before taking first line; explicit excerpts stay Mark', () => {
  const body = '\n## **Stage** directions\n\n- Detail\n';
  assert.equal(newsBodyFirstLine({ body, body_format: 'markdown' }), 'Stage directions');
  assert.equal(newsPlainDescription({ body, body_format: 'markdown' }), 'Stage directions');
  assert.equal(newsPlainDescription({ body }), '## **Stage** directions');
  assert.equal(newsPlainDescription({ body, body_format: 'markdown', excerpt: '{strong}Explicit{/strong}' }), 'Explicit');
});
